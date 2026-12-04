import { useState } from "react";

const API = "http://127.0.0.1:8000";
const CONFIRM_WORD = "RESTORE";

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  return typeof data.detail === "string" ? data.detail : fallback;
}

// Lets employees and managers download a full copy of the store's data,
// and restore the system from one of those copies.
function DataBackupRestore({ currentUser }) {
  const userName = currentUser?.username ?? currentUser?.user_name;

  const [backupPassword, setBackupPassword] = useState("");
  const [backingUp, setBackingUp] = useState(false);
  const [backupError, setBackupError] = useState("");
  const [backupSuccess, setBackupSuccess] = useState("");

  const [restoreFile, setRestoreFile] = useState(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState("");
  const [restoreResult, setRestoreResult] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);

  async function handleBackup(event) {
    event.preventDefault();
    setBackingUp(true);
    setBackupError("");
    setBackupSuccess("");

    try {
      const response = await fetch(`${API}/admin/backup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_name: userName, password: backupPassword }),
      });

      if (!response.ok) {
        throw new Error(await readError(response, "Unable to create the backup."));
      }

      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : "selfcheckout_backup.json";

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setBackupSuccess(`Saved ${filename}. Store it somewhere safe: it contains account passwords.`);
    } catch (err) {
      setBackupError(err.message || "Unable to connect to the server.");
    } finally {
      setBackupPassword("");
      setBackingUp(false);
    }
  }

  async function handleRestore(event) {
    event.preventDefault();

    if (!restoreFile) {
      setRestoreError("Choose a backup file to restore.");
      return;
    }
    if (confirmText !== CONFIRM_WORD) {
      setRestoreError(`Type ${CONFIRM_WORD} to confirm.`);
      return;
    }

    setRestoring(true);
    setRestoreError("");
    setRestoreResult(null);

    try {
      const form = new FormData();
      form.append("user_name", userName);
      form.append("password", restorePassword);
      form.append("confirm", confirmText);
      form.append("file", restoreFile);

      const response = await fetch(`${API}/admin/restore`, {
        method: "POST",
        body: form,
      });

      if (!response.ok) {
        throw new Error(await readError(response, "Unable to restore the backup."));
      }

      setRestoreResult(await response.json());
      setRestoreFile(null);
      setConfirmText("");
      setFileInputKey((key) => key + 1);
    } catch (err) {
      setRestoreError(err.message || "Unable to connect to the server.");
    } finally {
      setRestorePassword("");
      setRestoring(false);
    }
  }

  const roleLabel = currentUser?.role === "manager" ? "manager" : "employee";

  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black text-slate-900">Data Backup &amp; Restore</h2>
        <p className="text-sm text-slate-500">
          Save a full copy of the system&apos;s data, or put the system back to a saved copy.
        </p>
      </div>

      {/* Save a copy */}
      <form
        onSubmit={handleBackup}
        className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"
      >
        <label className="text-sm font-semibold text-slate-700">
          Confirm {roleLabel} password
          <input
            required
            type="password"
            autoComplete="current-password"
            value={backupPassword}
            onChange={(event) => setBackupPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>

        <button
          type="submit"
          disabled={backingUp}
          className="rounded-lg bg-blue-950 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {backingUp ? "Saving..." : "Download Backup"}
        </button>
      </form>

      {backupError && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {backupError}
        </p>
      )}
      {backupSuccess && (
        <p className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
          {backupSuccess}
        </p>
      )}

      {/* Restore from a copy */}
      <form
        onSubmit={handleRestore}
        className="mt-8 rounded-lg border border-red-200 bg-red-50/40 p-4"
      >
        <h3 className="font-black text-red-900">Restore from a backup</h3>
        <p className="mt-1 text-sm text-red-800">
          This replaces <strong>all</strong> current data (products, orders, accounts and
          everything else) with the backup&apos;s contents. The current data is saved on the
          server first, so a mistaken restore can be undone.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-3 sm:items-end">
          <label className="text-sm font-semibold text-slate-700">
            Backup file
            <input
              key={fileInputKey}
              required
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                setRestoreFile(event.target.files?.[0] ?? null);
                setRestoreError("");
                setRestoreResult(null);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="text-sm font-semibold text-slate-700">
            Type {CONFIRM_WORD} to confirm
            <input
              required
              type="text"
              autoComplete="off"
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="text-sm font-semibold text-slate-700">
            Confirm {roleLabel} password
            <input
              required
              type="password"
              autoComplete="current-password"
              value={restorePassword}
              onChange={(event) => setRestorePassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={restoring || confirmText !== CONFIRM_WORD || !restoreFile}
          className="mt-4 rounded-lg bg-red-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {restoring ? "Restoring..." : "Restore Data"}
        </button>
      </form>

      {restoreError && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {restoreError}
        </p>
      )}
      {restoreResult && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          <p className="font-bold">
            Restored {restoreResult.rows_restored} rows across {restoreResult.tables_restored} tables
            from the backup taken {restoreResult.backup_created_at}
            {restoreResult.backup_created_by ? ` by ${restoreResult.backup_created_by}` : ""}.
          </p>
          <p className="mt-1">
            The data from before the restore was saved on the server as{" "}
            <code>{restoreResult.safety_backup}</code>.
          </p>
          {restoreResult.tables_emptied?.length > 0 && (
            <p className="mt-1">
              These tables are newer than the backup and are now empty:{" "}
              {restoreResult.tables_emptied.join(", ")}.
            </p>
          )}
          <p className="mt-1">Reload the page to see the restored data.</p>
        </div>
      )}
    </section>
  );
}

export default DataBackupRestore;
