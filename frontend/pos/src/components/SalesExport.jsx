import { useState } from "react";

const API = "http://127.0.0.1:8000";

function getLocalDate() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${today.getFullYear()}-${month}-${day}`;
}

function SalesExport({ currentUser }) {
  const [startDate, setStartDate] = useState(getLocalDate);
  const [endDate, setEndDate] = useState(getLocalDate);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleExport(event) {
    event.preventDefault();

    if (endDate < startDate) {
      setError("The end date must be on or after the start date.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/manager/sales-export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          user_name: currentUser.username ?? currentUser.user_name,
          password,
          start_date: startDate,
          end_date: endDate,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "Unable to export sales data."
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sales_${startDate}_to_${endDate}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setPassword("");
      setLoading(false);
    }
  }

  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black text-slate-900">
          Export Sales Data
        </h2>
        <p className="text-sm text-slate-500">
          Download every item sold in a date range as a CSV file.
        </p>
      </div>

      <form
        onSubmit={handleExport}
        className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      >
        <label className="text-sm font-semibold text-slate-700">
          Start date
          <input
            required
            type="date"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value);
              setError("");
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>

        <label className="text-sm font-semibold text-slate-700">
          End date
          <input
            required
            type="date"
            value={endDate}
            onChange={(event) => {
              setEndDate(event.target.value);
              setError("");
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>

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
          type="submit"
          disabled={loading}
          className="rounded-lg bg-blue-950 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Exporting..." : "Download CSV"}
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}
    </section>
  );
}

export default SalesExport;
