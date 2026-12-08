"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_GOALS, dateStr, prettyDate, sumEntries } from "../lib/nutrients";
import { localStore, cloudStore, migrateLegacyLocal, moveLocalToCloud, regram } from "../lib/store";
import { supabase } from "../lib/supabase";
import Scanner from "./components/Scanner";
import MealList from "./components/MealList";
import DaySummary from "./components/DaySummary";
import HistoryView from "./components/HistoryView";
import ProfileView from "./components/ProfileView";

const TABS = [
  ["today", "Today", "🍛"],
  ["history", "History", "📅"],
  ["profile", "Goals & Account", "⚙️"],
];

export default function Home() {
  const [tab, setTab] = useState("today");
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [today, setToday] = useState(dateStr());
  const [entries, setEntries] = useState([]);
  const [goals, setGoals] = useState(DEFAULT_GOALS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const toastTimer = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
  }, []);

  // One-time: upgrade data saved by the first version of the app
  useEffect(() => {
    const moved = migrateLegacyLocal();
    if (moved) setRefreshKey((k) => k + 1);
  }, []);

  // Track login state
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (alive) setUser(data?.session?.user ?? null); })
      .catch(() => {})
      .finally(() => { if (alive) setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => { alive = false; sub?.subscription?.unsubscribe(); };
  }, []);

  // "Today" should change at midnight if the app stays open
  useEffect(() => {
    const check = () => setToday(dateStr());
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, []);

  const userId = user?.id;
  const store = useMemo(
    () => (supabase && userId ? cloudStore(supabase, { id: userId }) : localStore()),
    [userId]
  );

  // Load today's meals + goals whenever the backend, day, or data changes
  useEffect(() => {
    if (!authReady) return;
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        if (store.mode === "cloud") {
          const moved = await moveLocalToCloud(store);
          if (moved && alive) showToast(`☁️ Moved ${moved} meal${moved > 1 ? "s" : ""} from this device to your account`);
        }
        const [list, g] = await Promise.all([store.listEntries(today, today), store.getGoals()]);
        if (!alive) return;
        setEntries(list);
        setGoals(g);
      } catch (e) {
        if (alive) setLoadError(e.message || "Couldn't load your data.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [store, today, authReady, refreshKey, showToast]);

  const reloadToday = useCallback(async () => {
    try {
      setEntries(await store.listEntries(today, today));
    } catch (e) {
      setLoadError(e.message);
    }
  }, [store, today]);

  // ----- actions (shared by Today and History) -----

  const addMeals = useCallback(async (items) => {
    const withDate = items.map((it) => ({ ...it, date: dateStr() }));
    await store.addEntries(withDate);
    await reloadToday();
    setRefreshKey((k) => k + 1);
    showToast(`✅ Added ${items.length} item${items.length > 1 ? "s" : ""}`);
  }, [store, reloadToday, showToast]);

  const updateMeal = useCallback(async (entry, patch) => {
    const next = patch.grams !== entry.grams ? regram(entry, patch.grams) : { ...entry };
    next.meal_type = patch.meal_type ?? entry.meal_type;
    await store.updateEntry(entry.id, next);
    if (entry.date === today) await reloadToday();
    showToast("✏️ Updated");
  }, [store, today, reloadToday, showToast]);

  const deleteMeal = useCallback(async (entry) => {
    await store.deleteEntry(entry.id);
    if (entry.date === today) await reloadToday();
    showToast("🗑️ Deleted");
  }, [store, today, reloadToday, showToast]);

  const saveGoals = useCallback(async (g) => {
    setGoals(await store.saveGoals(g));
  }, [store]);

  const totals = sumEntries(entries);

  return (
    <>
      <main>
        <header className="top">
          <div>
            <h1>🍛 Kalorix</h1>
            <p className="sub">Snap your meal and get calories, macros, vitamins and minerals.</p>
          </div>
          <span className="pill" title={store.mode === "cloud" ? "Synced to your account" : "Saved on this device"}>
            {store.mode === "cloud" ? "☁️ Synced" : "📱 Local"}
          </span>
        </header>

        {loadError && (
          <div className="card">
            <p className="error" style={{ margin: 0 }}>{loadError}</p>
            <button className="link-btn" onClick={() => setRefreshKey((k) => k + 1)}>Retry</button>
          </div>
        )}

        {tab === "today" && (
          <>
            <DaySummary title={prettyDate(today)} totals={totals} goals={goals} />
            <Scanner onAdd={addMeals} />
            <div className="section-title" style={{ margin: "18px 4px 8px" }}>Today's meals</div>
            {loading && !entries.length ? (
              <p className="note">Loading…</p>
            ) : (
              <MealList
                entries={entries}
                onUpdate={updateMeal}
                onDelete={deleteMeal}
                emptyText="No meals yet today. Snap your first one above 📷"
              />
            )}
          </>
        )}

        {tab === "history" && (
          <HistoryView
            store={store}
            goals={goals}
            onUpdate={updateMeal}
            onDelete={deleteMeal}
            refreshKey={refreshKey}
          />
        )}

        {tab === "profile" && <ProfileView user={user} goals={goals} onSaveGoals={saveGoals} />}

        <div style={{ height: 80 }} />
      </main>

      {toast && <div className="toast">{toast}</div>}

      <nav className="tabbar">
        {TABS.map(([k, label, icon]) => (
          <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
            <span className="tab-icon">{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
