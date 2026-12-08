"use client";

import { useCallback, useEffect, useState } from "react";
import { addDays, dateStr, fmt, prettyDate, shortDay, sumEntries } from "../../lib/nutrients";
import DaySummary from "./DaySummary";
import MealList from "./MealList";

const PAGE_DAYS = 30;

export default function HistoryView({ store, goals, onUpdate, onDelete, refreshKey }) {
  const [days, setDays] = useState(PAGE_DAYS);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);

  const today = dateStr();
  const from = addDays(today, -(days - 1));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setEntries(await store.listEntries(from, today));
    } catch (e) {
      setError(e.message || "Couldn't load history.");
    } finally {
      setLoading(false);
    }
  }, [store, from, today]);

  useEffect(() => { load(); }, [load, refreshKey]);

  // group by date
  const byDate = {};
  for (const e of entries) (byDate[e.date] ||= []).push(e);

  // last 7 days chart
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const weekTotals = week.map((d) => sumEntries(byDate[d]).calories);
  const maxVal = Math.max(goals.calories, ...weekTotals, 1);
  const loggedDays = weekTotals.filter((v) => v > 0);
  const avg = loggedDays.length ? loggedDays.reduce((a, b) => a + b, 0) / loggedDays.length : 0;
  const goalLine = (goals.calories / maxVal) * 100;

  // ----- single day detail -----
  if (selected) {
    const dayEntries = byDate[selected] || [];
    const handleUpdate = async (e, patch) => { await onUpdate(e, patch); await load(); };
    const handleDelete = async (e) => { await onDelete(e); await load(); };
    return (
      <>
        <button className="link-btn" style={{ marginBottom: 10 }} onClick={() => setSelected(null)}>← Back to history</button>
        <DaySummary title={prettyDate(selected)} totals={sumEntries(dayEntries)} goals={goals} />
        <MealList entries={dayEntries} onUpdate={handleUpdate} onDelete={handleDelete} emptyText="No meals logged on this day." />
      </>
    );
  }

  // ----- overview -----
  const datesWithData = Object.keys(byDate).sort().reverse();

  return (
    <>
      <div className="card">
        <div className="dish-head">
          <span className="dish-name">Last 7 days</span>
          <span className="muted">avg {fmt(avg)} kcal</span>
        </div>
        <div className="chart">
          <div className="goal-line" style={{ bottom: `calc(24px + (100% - 38px) * ${goalLine / 100})` }}><span>goal</span></div>
          {week.map((d, i) => {
            const v = weekTotals[i];
            const h = (v / maxVal) * 100;
            return (
              <button key={d} className="chart-col" onClick={() => setSelected(d)} title={`${prettyDate(d)}: ${fmt(v)} kcal`}>
                <div className="chart-val">{v > 0 ? fmt(v) : ""}</div>
                <div className="chart-track">
                  <div className={`chart-bar ${v > goals.calories ? "over" : ""} ${d === today ? "today" : ""}`} style={{ height: `${h}%` }} />
                </div>
                <div className="chart-day">{shortDay(d)}</div>
              </button>
            );
          })}
        </div>
      </div>

      {error && <div className="card"><p className="error" style={{ margin: 0 }}>{error}</p><button className="link-btn" onClick={load}>Retry</button></div>}
      {loading && !entries.length && <p className="note">Loading…</p>}

      {!loading && !error && datesWithData.length === 0 && (
        <div className="card"><p className="note" style={{ margin: 0 }}>No meals in the last {days} days. Log a meal from the Today tab.</p></div>
      )}

      {datesWithData.length > 0 && (
        <div className="card">
          <div className="section-title">Days</div>
          {datesWithData.map((d) => {
            const t = sumEntries(byDate[d]);
            const pct = goals.calories > 0 ? Math.min(100, (t.calories / goals.calories) * 100) : 0;
            return (
              <button key={d} className="day-row" onClick={() => setSelected(d)}>
                <div style={{ flex: 1, textAlign: "left" }}>
                  <div className="entry-name">{prettyDate(d)}</div>
                  <div className="muted">{byDate[d].length} item{byDate[d].length > 1 ? "s" : ""} · P {fmt(t.protein_g)}g · C {fmt(t.carbs_g)}g · F {fmt(t.fat_g)}g</div>
                  <div className="bar thin"><div className={`bar-fill ${t.calories > goals.calories ? "over" : ""}`} style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="entry-kcal">{fmt(t.calories)}<small className="muted"> kcal</small></div>
                <span className="muted">›</span>
              </button>
            );
          })}
        </div>
      )}

      <button className="btn secondary" disabled={loading} onClick={() => setDays((n) => n + PAGE_DAYS)}>
        {loading ? "Loading…" : `Load older (showing ${days} days)`}
      </button>
      <div style={{ height: 16 }} />
    </>
  );
}
