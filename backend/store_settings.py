"""Store settings a manager can change from the dashboard instead of editing code.

Values live in the store_settings table. Every setting has a built-in default, so
the store keeps working (on defaults) if a value is missing, the table hasn't been
created yet, or the database can't be reached.
"""

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from connection import create_connection


@dataclass(frozen=True)
class Setting:
    key: str
    label: str
    description: str
    kind: str  # "text", "list" (comma-separated, may be empty), "integer" or "percent"
    default: object
    minimum: object = None
    maximum: object = None
    max_length: int = 100


SETTINGS = [
    Setting(
        "store_name", "Store name",
        "Shown on the kiosk, receipts and dashboards.",
        "text", "Dallas College Library", max_length=100,
    ),
    Setting(
        "student_discount_percent", "Student discount (%)",
        "Taken off eligible items when a valid student ID is entered at checkout.",
        "percent", Decimal("10"), Decimal("0"), Decimal("100"),
    ),
    Setting(
        "student_discount_category", "Student discount category",
        "Product category the student discount applies to.",
        "text", "Books", max_length=50,
    ),
    Setting(
        "return_window_days", "Return window (days)",
        "How many days after purchase items can be returned.",
        "integer", 30, 0, 365,
    ),
    Setting(
        "non_returnable_categories", "Non-returnable categories",
        "Product categories that are final sale and can't be returned, such as food. "
        "Separate with commas; leave empty to allow returns of everything.",
        "list", "Snacks", max_length=255,
    ),
    Setting(
        "low_stock_threshold", "Low-stock threshold",
        "A product with fewer than this many in stock can get the low-stock discount.",
        "integer", 5, 1, 10000,
    ),
    Setting(
        "low_stock_discount_percent", "Low-stock discount (%)",
        "Discount a manager can apply to a low-stock product.",
        "percent", Decimal("5"), Decimal("0.01"), Decimal("100"),
    ),
]

SETTINGS_BY_KEY = {s.key: s for s in SETTINGS}


class SettingsError(Exception):
    """An invalid setting value, or a save that couldn't finish."""


def _convert(setting, raw):
    """Turn a stored or submitted value into the setting's type, or raise SettingsError."""
    if setting.kind == "list":
        if isinstance(raw, bool) or not isinstance(raw, (str, int, float)):
            raise SettingsError(f"{setting.label} must be text.")
        items, seen = [], set()
        for part in str(raw).split(","):
            part = part.strip()
            if part and part.lower() not in seen:
                seen.add(part.lower())
                items.append(part)
        if any(len(part) > 50 for part in items):
            raise SettingsError(f"Each entry in {setting.label} must be 50 characters or fewer.")
        value = ", ".join(items)
        if len(value) > setting.max_length:
            raise SettingsError(f"{setting.label} must be {setting.max_length} characters or fewer.")
        return value

    if setting.kind == "text":
        value = str(raw).strip()
        if not value:
            raise SettingsError(f"{setting.label} can't be empty.")
        if len(value) > setting.max_length:
            raise SettingsError(f"{setting.label} must be {setting.max_length} characters or fewer.")
        return value

    if isinstance(raw, bool):
        raise SettingsError(f"{setting.label} must be a number.")

    if setting.kind == "integer":
        try:
            value = Decimal(str(raw).strip())
        except InvalidOperation:
            raise SettingsError(f"{setting.label} must be a whole number.")
        if not value.is_finite() or value != value.to_integral_value():
            raise SettingsError(f"{setting.label} must be a whole number.")
        value = int(value)
    else:  # percent
        try:
            value = Decimal(str(raw).strip())
        except InvalidOperation:
            raise SettingsError(f"{setting.label} must be a number.")
        if not value.is_finite() or value != value.quantize(Decimal("0.01")):
            raise SettingsError(f"{setting.label} can have at most 2 decimal places.")
        value = value.quantize(Decimal("0.01"))

    if value < setting.minimum or value > setting.maximum:
        raise SettingsError(
            f"{setting.label} must be between {setting.minimum} and {setting.maximum}."
        )
    return value


def get_settings():
    """Every setting's current value, typed. Falls back to defaults rather than failing."""
    values = {s.key: s.default for s in SETTINGS}

    connection = create_connection()
    if not connection:
        return values

    cursor = None
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT setting_key, setting_value FROM store_settings")
        for key, raw in cursor.fetchall():
            setting = SETTINGS_BY_KEY.get(key)
            if setting is None:
                continue
            try:
                values[key] = _convert(setting, raw)
            except SettingsError:
                # a bad stored value must never break checkout: keep the default
                print(f"Ignoring invalid stored value for setting {key!r}: {raw!r}")
    except Exception as error:
        print(f"Unable to load store settings, using defaults: {error}")
    finally:
        if cursor is not None:
            cursor.close()
        connection.close()

    return values


def get_setting(key):
    return get_settings()[key]


def split_list_setting(value):
    """'Snacks, Exam Supplies' -> {'snacks', 'exam supplies'} for case-insensitive matching."""
    return {part.strip().lower() for part in value.split(",") if part.strip()}


def describe_settings():
    """Current values plus everything the settings screen needs to show and check them."""
    values = get_settings()
    return [
        {
            "key": s.key,
            "label": s.label,
            "description": s.description,
            "kind": s.kind,
            "value": _to_json(values[s.key]),
            "default": _to_json(s.default),
            "minimum": _to_json(s.minimum),
            "maximum": _to_json(s.maximum),
            "max_length": s.max_length if s.kind in ("text", "list") else None,
        }
        for s in SETTINGS
    ]


def public_settings():
    """The values any screen may read, as plain JSON."""
    return {key: _to_json(value) for key, value in get_settings().items()}


def _to_json(value):
    return str(value) if isinstance(value, Decimal) else value


def update_settings(changes, changed_by):
    """Validate and save several settings at once (all or nothing).

    Returns a list of (label, old value, new value) for the settings that actually changed.
    """
    if not changes:
        raise SettingsError("No settings were sent.")

    unknown = sorted(set(changes) - set(SETTINGS_BY_KEY))
    if unknown:
        raise SettingsError("Unknown settings: " + ", ".join(unknown))

    # Check every value before saving any of them
    new_values = {key: _convert(SETTINGS_BY_KEY[key], raw) for key, raw in changes.items()}

    current = get_settings()
    changed = {k: v for k, v in new_values.items() if v != current[k]}
    if not changed:
        return []

    connection = create_connection()
    if not connection:
        raise SettingsError("Unable to connect to the database.")

    cursor = None
    try:
        cursor = connection.cursor()
        for key, value in changed.items():
            cursor.execute(
                """
                INSERT INTO store_settings (setting_key, setting_value, updated_by)
                VALUES (%s, %s, %s) AS new
                ON DUPLICATE KEY UPDATE
                    setting_value = new.setting_value,
                    updated_by = new.updated_by
                """,
                (key, str(value), changed_by),
            )
        connection.commit()
    except Exception as error:
        connection.rollback()
        raise SettingsError(
            "Unable to save settings. Has migration 017_add_store_settings.sql been applied?"
        ) from error
    finally:
        if cursor is not None:
            cursor.close()
        connection.close()

    return [
        (SETTINGS_BY_KEY[key].label, _to_json(current[key]), _to_json(value))
        for key, value in changed.items()
    ]
