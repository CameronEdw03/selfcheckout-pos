import { useEffect, useState } from "react";
import { setStoreSettings } from "../storeSettings";

const API = "http://127.0.0.1:8000";

function toForm(fields) {
  return Object.fromEntries(fields.map((field) => [field.key, String(field.value)]));
}

// Lets a manager change store-wide settings (store name, student discount,
// return window, low-stock rules) without editing code.
function StoreSettings({ currentUser }) {
  const [fields, setFields] = useState([]);
  const [form, setForm] = useState({});
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;

    fetch(`${API}/settings/details`)
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load store settings.");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setFields(data);
        setForm(toForm(data));
      })
      .catch((err) => active && setError(err.message || "Unable to connect to the server."))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, []);

  const changed = fields.filter((field) => form[field.key] !== String(field.value));

  async function handleSave(event) {
    event.preventDefault();
    if (changed.length === 0) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API}/manager/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_name: currentUser.username ?? currentUser.user_name,
          password,
          settings: Object.fromEntries(changed.map((field) => [field.key, form[field.key]])),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string" ? data.detail : "Unable to save settings."
        );
      }

      setFields(data.settings);
      setForm(toForm(data.settings));
      setStoreSettings(
        Object.fromEntries(data.settings.map((field) => [field.key, field.value]))
      );
      setSuccess(`${data.message}. Changes apply to the next checkout or return.`);
    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setPassword("");
      setSaving(false);
    }
  }

  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black text-slate-900">Store Settings</h2>
        <p className="text-sm text-slate-500">
          Change how the store works. Every change is recorded in Staff Activity.
        </p>
      </div>

      {loading ? (
        <p className="mt-5 text-sm text-slate-500">Loading settings...</p>
      ) : (
        <form onSubmit={handleSave} className="mt-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const isText = field.kind === "text" || field.kind === "list";
              const isChanged = form[field.key] !== String(field.value);

              return (
                <label key={field.key} className="text-sm font-semibold text-slate-700">
                  {field.label}
                  {isChanged && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">
                      changed
                    </span>
                  )}
                  <input
                    required
                    type={isText ? "text" : "number"}
                    maxLength={isText ? field.max_length : undefined}
                    min={isText ? undefined : field.minimum}
                    max={isText ? undefined : field.maximum}
                    step={field.kind === "percent" ? "0.01" : field.kind === "integer" ? "1" : undefined}
                    value={form[field.key] ?? ""}
                    onChange={(event) => {
                      setForm((current) => ({ ...current, [field.key]: event.target.value }));
                      setError("");
                      setSuccess("");
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500">
                    {field.description} Default: {field.default}
                    {isText ? "" : ` (allowed ${field.minimum}–${field.maximum})`}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <label className="text-sm font-semibold text-slate-700">
              Confirm manager password
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>

            <button
              type="button"
              disabled={saving || changed.length === 0}
              onClick={() => {
                setForm(toForm(fields));
                setError("");
              }}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Undo changes
            </button>

            <button
              type="submit"
              disabled={saving || changed.length === 0}
              className="rounded-lg bg-blue-950 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : changed.length > 0
                  ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}`
                  : "No changes"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      {success && (
        <p className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
          {success}
        </p>
      )}
    </section>
  );
}

export default StoreSettings;
