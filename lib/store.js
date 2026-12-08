// Data layer. Same API for both backends:
//   - local: browser localStorage (no login, this device only)
//   - cloud: Supabase (logged in, synced across devices)
import { cleanEntry, cleanGoals, DEFAULT_GOALS, rescale, num } from "./nutrients";

const ENTRIES_KEY = "kalorix-entries-v1";
const GOALS_KEY = "kalorix-goals-v1";

// ---------- localStorage helpers ----------

function readLocal(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error("Couldn't save on this device (storage full or blocked).");
  }
}

// Move data from the first version of the app (one "log-YYYY-MM-DD" key per day)
export function migrateLegacyLocal() {
  try {
    const legacyKeys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^log-\d{4}-\d{2}-\d{2}$/.test(k)) legacyKeys.push(k);
    }
    if (!legacyKeys.length) return 0;
    const entries = readLocal(ENTRIES_KEY, []);
    let moved = 0;
    for (const k of legacyKeys) {
      const date = k.slice(4);
      const items = readLocal(k, []);
      if (Array.isArray(items)) {
        for (const it of items) {
          entries.push(cleanEntry({
            ...it,
            date,
            meal_type: "snack",
            created_at: it.at ? new Date(it.at).toISOString() : undefined,
          }));
          moved++;
        }
      }
      localStorage.removeItem(k);
    }
    writeLocal(ENTRIES_KEY, entries);
    return moved;
  } catch {
    return 0;
  }
}

const byTime = (a, b) => String(a.created_at).localeCompare(String(b.created_at));

export function localStore() {
  const all = () => {
    const v = readLocal(ENTRIES_KEY, []);
    return Array.isArray(v) ? v : [];
  };
  return {
    mode: "local",
    async listEntries(from, to) {
      return all().filter((e) => e.date >= from && e.date <= to).sort(byTime);
    },
    async addEntries(items) {
      const clean = items.map(cleanEntry);
      writeLocal(ENTRIES_KEY, [...all(), ...clean]);
      return clean;
    },
    async updateEntry(id, patch) {
      const list = all();
      const i = list.findIndex((e) => e.id === id);
      if (i === -1) throw new Error("Entry not found.");
      list[i] = cleanEntry({ ...list[i], ...patch, id });
      writeLocal(ENTRIES_KEY, list);
      return list[i];
    },
    async deleteEntry(id) {
      writeLocal(ENTRIES_KEY, all().filter((e) => e.id !== id));
    },
    async getGoals() {
      return cleanGoals(readLocal(GOALS_KEY, DEFAULT_GOALS));
    },
    async saveGoals(g) {
      const clean = cleanGoals(g);
      writeLocal(GOALS_KEY, clean);
      return clean;
    },
    // used when moving to the cloud
    _allEntries: all,
    _hasGoals: () => readLocal(GOALS_KEY, null) !== null,
    _clear() {
      try {
        localStorage.removeItem(ENTRIES_KEY);
        localStorage.removeItem(GOALS_KEY);
      } catch {}
    },
  };
}

// ---------- Supabase ----------

const friendly = (error, fallback) => {
  if (!error) return null;
  const msg = error.message || "";
  if (/fetch|network/i.test(msg)) return new Error("No connection to the server. Check your internet.");
  if (/JWT|token|auth/i.test(msg)) return new Error("Your login expired. Please sign in again.");
  if (/relation .* does not exist|schema cache/i.test(msg))
    return new Error("Database tables are missing. Run supabase/schema.sql in the Supabase SQL editor.");
  return new Error(`${fallback}: ${msg}`);
};

export function cloudStore(supabase, user) {
  const withUser = (e) => ({ ...cleanEntry(e), user_id: user.id });
  return {
    mode: "cloud",
    async listEntries(from, to) {
      const { data, error } = await supabase
        .from("entries")
        .select("*")
        .gte("date", from)
        .lte("date", to)
        .order("created_at", { ascending: true });
      if (error) throw friendly(error, "Couldn't load meals");
      return (data || []).map(cleanEntry);
    },
    async addEntries(items) {
      const rows = items.map(withUser);
      // upsert on id: safe to retry, never creates duplicates
      const { data, error } = await supabase.from("entries").upsert(rows, { onConflict: "id" }).select();
      if (error) throw friendly(error, "Couldn't save meal");
      return (data || rows).map(cleanEntry);
    },
    async updateEntry(id, patch) {
      const { id: _ignore, user_id: _u, ...rest } = cleanEntry({ ...patch, id });
      const { data, error } = await supabase
        .from("entries")
        .update(rest)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw friendly(error, "Couldn't update meal");
      if (!data) throw new Error("Entry not found.");
      return cleanEntry(data);
    },
    async deleteEntry(id) {
      const { error } = await supabase.from("entries").delete().eq("id", id);
      if (error) throw friendly(error, "Couldn't delete meal");
    },
    async getGoals() {
      const { data, error } = await supabase
        .from("goals")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw friendly(error, "Couldn't load goals");
      return cleanGoals(data || DEFAULT_GOALS);
    },
    async saveGoals(g) {
      const clean = cleanGoals(g);
      const { error } = await supabase
        .from("goals")
        .upsert({ ...clean, user_id: user.id, updated_at: new Date().toISOString() });
      if (error) throw friendly(error, "Couldn't save goals");
      return clean;
    },
  };
}

// After login: copy anything saved on this device into the account, then clear local.
// Guarded so it never runs twice at the same time (React dev mode runs effects twice).
let moving = null;
export function moveLocalToCloud(cloud) {
  if (!moving) {
    moving = (async () => {
      const local = localStore();
      const entries = local._allEntries();
      const hasGoals = local._hasGoals();
      if (!entries.length && !hasGoals) return 0;
      const goals = hasGoals ? await local.getGoals() : null;
      for (let i = 0; i < entries.length; i += 200) {
        await cloud.addEntries(entries.slice(i, i + 200)); // upsert → safe if retried
      }
      if (goals) await cloud.saveGoals(goals);
      local._clear(); // only after everything uploaded
      return entries.length;
    })().finally(() => { moving = null; });
  }
  return moving;
}

// Change an entry's grams and rescale all its nutrients to match
export function regram(entry, newGrams) {
  const g = Math.max(1, Math.round(num(newGrams)));
  return { ...entry, ...rescale(entry, entry.grams, g), grams: g };
}
