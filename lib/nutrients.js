// Shared nutrition helpers used across the app.

export const MACROS = [
  ["protein_g", "Protein", "g"],
  ["carbs_g", "Carbs", "g"],
  ["fat_g", "Fat", "g"],
  ["fiber_g", "Fiber", "g"],
];

export const MICROS = [
  ["iron_mg", "Iron", "mg"],
  ["calcium_mg", "Calcium", "mg"],
  ["vitamin_c_mg", "Vit C", "mg"],
  ["vitamin_a_mcg", "Vit A", "mcg"],
  ["vitamin_b12_mcg", "B12", "mcg"],
  ["sodium_mg", "Sodium", "mg"],
  ["potassium_mg", "Potassium", "mg"],
];

export const NUTRIENT_KEYS = ["calories", ...MACROS.map((m) => m[0]), ...MICROS.map((m) => m[0])];

export const MEAL_TYPES = [
  ["breakfast", "Breakfast", "🌅"],
  ["lunch", "Lunch", "☀️"],
  ["snack", "Snacks", "☕"],
  ["dinner", "Dinner", "🌙"],
];

export const GOAL_FIELDS = [
  ["calories", "Calories", "kcal"],
  ["protein_g", "Protein", "g"],
  ["carbs_g", "Carbs", "g"],
  ["fat_g", "Fat", "g"],
  ["fiber_g", "Fiber", "g"],
];

export const DEFAULT_GOALS = {
  calories: 2000,
  protein_g: 60,
  carbs_g: 250,
  fat_g: 65,
  fiber_g: 30,
};

export const num = (v) => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export const fmt = (n) => {
  n = Number(n);
  if (!Number.isFinite(n)) return 0;
  return n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
};

// Local calendar date as YYYY-MM-DD (not UTC, so "today" flips at local midnight)
export const dateStr = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const addDays = (str, delta) => {
  const [y, m, d] = str.split("-").map(Number);
  return dateStr(new Date(y, m - 1, d + delta));
};

export const prettyDate = (str) => {
  const today = dateStr();
  if (str === today) return "Today";
  if (str === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short",
  });
};

export const shortDay = (str) => {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short" }).slice(0, 2);
};

export const guessMealType = (d = new Date()) => {
  const h = d.getHours();
  if (h >= 4 && h < 11) return "breakfast";
  if (h >= 11 && h < 16) return "lunch";
  if (h >= 16 && h < 19) return "snack";
  return "dinner";
};

// Sum nutrients across a list of entries
export const sumEntries = (entries) => {
  const t = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0]));
  for (const e of entries || []) for (const k of NUTRIENT_KEYS) t[k] += num(e[k]);
  return t;
};

// Rescale a dish/entry's nutrients from oldGrams to newGrams
export const rescale = (item, oldGrams, newGrams) => {
  const ratio = num(oldGrams) > 0 ? num(newGrams) / num(oldGrams) : 1;
  const out = {};
  for (const k of NUTRIENT_KEYS) out[k] = Math.round(num(item[k]) * ratio * 100) / 100;
  return out;
};

export const newId = () => {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  // RFC4122-ish fallback
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};

// Keep only the columns we store (works for both localStorage and Supabase)
export const cleanEntry = (e) => {
  const out = {
    id: e.id || newId(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : dateStr(),
    meal_type: MEAL_TYPES.some((m) => m[0] === e.meal_type) ? e.meal_type : "snack",
    name: String(e.name || "Food").slice(0, 80),
    grams: Math.round(num(e.grams)),
    created_at: e.created_at || new Date().toISOString(),
  };
  for (const k of NUTRIENT_KEYS) out[k] = Math.round(num(e[k]) * 100) / 100;
  return out;
};

export const cleanGoals = (g) => {
  const out = {};
  for (const [k] of GOAL_FIELDS) {
    const v = num(g?.[k]);
    out[k] = v > 0 ? Math.round(v) : DEFAULT_GOALS[k];
  }
  return out;
};
