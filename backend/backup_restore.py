"""Save and restore a full copy of the store's data.

A backup is one JSON file holding every row of every table in the database.
Restore replaces ALL current data with the backup's contents, in a single
transaction, so it either fully succeeds or changes nothing.
"""

import json
import os
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from connection import create_connection

BACKUP_FORMAT = "selfcheckout-pos-backup"
# Bump this if the file layout ever changes, so restore can refuse files it doesn't understand.
BACKUP_FORMAT_VERSION = 1

# Before every restore, the current data is saved here first, so a mistaken restore can be undone.
SAFETY_BACKUP_DIR = Path(__file__).parent / "backups"

INSERT_BATCH_SIZE = 500


class BackupError(Exception):
    """A backup file that can't be restored, or a restore that couldn't finish."""


def _json_value(value):
    # MySQL hands back Decimal and date/datetime objects, which JSON can't hold directly.
    # Strings are safe: MySQL converts them back to the right type on insert.
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S.%f")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, (bytes, bytearray)):
        raise BackupError("Binary columns are not supported by this backup format")
    return value


def _quote(identifier):
    # Table and column names can't be sent as query parameters, so they are quoted by hand.
    # They only ever come from the database's own catalog, never straight from a user.
    return "`" + identifier.replace("`", "``") + "`"


def _list_tables(cursor):
    """Every real table in the current database, mapped to its column names in order."""
    cursor.execute(
        """
        SELECT c.TABLE_NAME, c.COLUMN_NAME
        FROM information_schema.COLUMNS AS c
        JOIN information_schema.TABLES AS t
          ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
        WHERE c.TABLE_SCHEMA = DATABASE()
          AND t.TABLE_TYPE = 'BASE TABLE'
          AND c.EXTRA NOT LIKE '%%GENERATED%%'
        ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
        """
    )
    tables = {}
    for table_name, column_name in cursor.fetchall():
        tables.setdefault(table_name, []).append(column_name)
    return tables


def _snapshot(connection, created_by):
    """Read every table at one consistent moment and return the backup as a dict."""
    cursor = connection.cursor()
    try:
        # UTC on both backup and restore, so TIMESTAMP values never shift between time zones
        cursor.execute("SET time_zone = '+00:00'")
        # One snapshot for every table: an order can't appear without its items
        cursor.execute("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY")

        tables = {}
        for table_name, columns in _list_tables(cursor).items():
            column_list = ", ".join(_quote(c) for c in columns)
            cursor.execute(f"SELECT {column_list} FROM {_quote(table_name)}")
            tables[table_name] = {
                "columns": columns,
                "rows": [[_json_value(v) for v in row] for row in cursor.fetchall()],
            }

        connection.commit()
    finally:
        cursor.close()

    return {
        "format": BACKUP_FORMAT,
        "format_version": BACKUP_FORMAT_VERSION,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": created_by,
        "tables": tables,
    }


def create_backup(created_by):
    """Return a full copy of the data as a dict ready to be written as JSON."""
    connection = create_connection()
    if not connection:
        raise BackupError("Unable to connect to the database.")
    try:
        return _snapshot(connection, created_by)
    finally:
        connection.close()


def parse_backup(raw_bytes):
    """Read a backup file and check its shape. Raises BackupError; changes nothing."""
    try:
        backup = json.loads(raw_bytes)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise BackupError("The file is not a valid backup (it is not JSON).")

    if not isinstance(backup, dict) or backup.get("format") != BACKUP_FORMAT:
        raise BackupError("The file is not a self-checkout backup.")
    if backup.get("format_version") != BACKUP_FORMAT_VERSION:
        raise BackupError(
            f"Unsupported backup version {backup.get('format_version')!r}."
        )

    tables = backup.get("tables")
    if not isinstance(tables, dict) or not tables:
        raise BackupError("The backup contains no tables.")

    for table_name, table in tables.items():
        if (
            not isinstance(table, dict)
            or not isinstance(table.get("columns"), list)
            or not isinstance(table.get("rows"), list)
        ):
            raise BackupError(f"Table {table_name!r} in the backup is malformed.")
        width = len(table["columns"])
        for row in table["rows"]:
            if not isinstance(row, list) or len(row) != width:
                raise BackupError(f"A row in table {table_name!r} has the wrong number of values.")
            if any(isinstance(v, (dict, list)) for v in row):
                raise BackupError(f"A row in table {table_name!r} holds an unsupported value.")

    return backup


def _check_matches_schema(backup_tables, current_tables):
    """The backup must fit the database as it is now: same tables, known columns."""
    unknown_tables = sorted(set(backup_tables) - set(current_tables))
    if unknown_tables:
        raise BackupError(
            "The backup has tables this database doesn't: "
            + ", ".join(unknown_tables)
            + ". Run the database migrations first."
        )
    for table_name, table in backup_tables.items():
        unknown_columns = sorted(set(table["columns"]) - set(current_tables[table_name]))
        if unknown_columns:
            raise BackupError(
                f"Table {table_name!r} in the backup has columns this database doesn't: "
                + ", ".join(unknown_columns)
                + ". Run the database migrations first."
            )


def _save_safety_backup(snapshot):
    SAFETY_BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    path = SAFETY_BACKUP_DIR / f"pre-restore-{stamp}.json"
    path.write_text(json.dumps(snapshot), encoding="utf-8")
    os.chmod(path, 0o600)  # it holds account passwords; only the server's user may read it
    return path


def restore_backup(backup, restored_by):
    """Replace ALL data with the backup's contents. Returns a summary dict."""
    connection = create_connection()
    if not connection:
        raise BackupError("Unable to connect to the database.")

    cursor = None
    try:
        # 1. Make sure the backup fits this database before touching anything
        cursor = connection.cursor()
        current_tables = _list_tables(cursor)
        _check_matches_schema(backup["tables"], current_tables)
        connection.commit()  # close the read so the restore starts a clean transaction

        # 2. Save what's there now, so this restore can itself be undone
        safety_path = _save_safety_backup(_snapshot(connection, restored_by))

        cursor.execute("SET time_zone = '+00:00'")
        # Rows are reloaded table by table, so a child row may arrive before its parent.
        # Turn foreign key checks off for this connection only; the backup came from a
        # database where they were already satisfied.
        cursor.execute("SET FOREIGN_KEY_CHECKS = 0")

        # 3. Swap everything in one transaction. DELETE (not TRUNCATE) because
        #    TRUNCATE commits on its own and could not be rolled back.
        connection.start_transaction()
        for table_name in current_tables:
            cursor.execute(f"DELETE FROM {_quote(table_name)}")

        row_counts = {}
        for table_name, table in backup["tables"].items():
            rows = table["rows"]
            row_counts[table_name] = len(rows)
            if not rows:
                continue
            column_list = ", ".join(_quote(c) for c in table["columns"])
            placeholders = ", ".join(["%s"] * len(table["columns"]))
            statement = (
                f"INSERT INTO {_quote(table_name)} ({column_list}) VALUES ({placeholders})"
            )
            for start in range(0, len(rows), INSERT_BATCH_SIZE):
                cursor.executemany(statement, rows[start:start + INSERT_BATCH_SIZE])

        connection.commit()

    except BackupError:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise BackupError(f"Restore failed and no data was changed: {error}") from error
    finally:
        if cursor is not None:
            try:
                cursor.execute("SET FOREIGN_KEY_CHECKS = 1")
            except Exception:
                pass
            cursor.close()
        connection.close()

    # Tables that exist now but weren't in the backup (added by a later migration) are left empty
    emptied = sorted(set(current_tables) - set(backup["tables"]))

    return {
        "message": "Data restored successfully",
        "backup_created_at": backup.get("created_at"),
        "backup_created_by": backup.get("created_by"),
        "tables_restored": len(row_counts),
        "rows_restored": sum(row_counts.values()),
        "row_counts": row_counts,
        "tables_emptied": emptied,
        "safety_backup": safety_path.name,
    }
