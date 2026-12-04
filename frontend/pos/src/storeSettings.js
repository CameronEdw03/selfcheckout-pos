import { useEffect, useState } from "react";

const API = "http://127.0.0.1:8000";

// Used until the server answers, and if it can't be reached.
// Keep in step with the defaults in backend/store_settings.py.
export const DEFAULT_STORE_SETTINGS = {
  store_name: "Dallas College Library",
  student_discount_percent: "10.00",
  student_discount_category: "Books",
  return_window_days: 30,
  non_returnable_categories: "Snacks",
  low_stock_threshold: 5,
  low_stock_discount_percent: "5.00",
};

let cached = null;
let pending = null;
const listeners = new Set();

function loadStoreSettings() {
  if (!pending) {
    pending = fetch(`${API}/settings`)
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({}))
      .then((data) => {
        cached = { ...DEFAULT_STORE_SETTINGS, ...data };
        return cached;
      });
  }
  return pending;
}

// Called after a manager saves, so every screen on the page shows the new values.
export function setStoreSettings(values) {
  cached = { ...DEFAULT_STORE_SETTINGS, ...values };
  pending = Promise.resolve(cached);
  listeners.forEach((listener) => listener(cached));
}

// Show a percent without trailing zeros: "10.00" -> "10", "7.50" -> "7.5"
export function formatPercent(value) {
  return `${Number(value)}%`;
}

export function useStoreSettings() {
  const [settings, setSettings] = useState(cached ?? DEFAULT_STORE_SETTINGS);

  useEffect(() => {
    let active = true;
    listeners.add(setSettings);
    loadStoreSettings().then((values) => {
      if (active) setSettings(values);
    });
    return () => {
      active = false;
      listeners.delete(setSettings);
    };
  }, []);

  return settings;
}
