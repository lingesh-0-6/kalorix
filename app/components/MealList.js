"use client";

import { useState } from "react";
import { MEAL_TYPES, fmt, sumEntries } from "../../lib/nutrients";

// Shows a day's entries grouped by meal type, with edit (grams / meal type) and delete.
export default function MealList({ entries, onUpdate, onDelete, emptyText = "Nothing logged yet." }) {
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ grams: 0, meal_type: "snack" });
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  if (!entries.length) {
    return <div className="card"><p className="note" style={{ margin: 0 }}>{emptyText}</p></div>;
  }

  const startEdit = (e) => {
    setError("");
    setEditingId(e.id);
    setDraft({ grams: e.grams, meal_type: e.meal_type });
  };

  async function save(e) {
    const grams = Math.round(Number(draft.grams));
    if (!Number.isFinite(grams) || grams < 1 || grams > 5000) {
      setError("Enter grams between 1 and 5000.");
      return;
    }
    setBusyId(e.id);
    setError("");
    try {
      await onUpdate(e, { grams, meal_type: draft.meal_type });
      setEditingId(null);
    } catch (err) {
      setError(err.message || "Couldn't update.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(e) {
    if (!confirm(`Delete "${e.name}"?`)) return;
    setBusyId(e.id);
    setError("");
    try {
      await onDelete(e);
    } catch (err) {
      setError(err.message || "Couldn't delete.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      {MEAL_TYPES.map(([type, label, icon]) => {
        const items = entries.filter((e) => e.meal_type === type);
        if (!items.length) return null;
        const t = sumEntries(items);
        return (
          <div className="card" key={type}>
            <div className="dish-head">
              <span className="section-title" style={{ margin: 0 }}>{icon} {label}</span>
              <span className="muted">{fmt(t.calories)} kcal</span>
            </div>
            {items.map((e) =>
              editingId === e.id ? (
                <div className="entry editing" key={e.id}>
                  <div className="entry-name">{e.name}</div>
                  <div className="row" style={{ marginTop: 6 }}>
                    <label className="field">
                      <span>Grams</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={draft.grams}
                        onChange={(ev) => setDraft((d) => ({ ...d, grams: ev.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span>Meal</span>
                      <select
                        value={draft.meal_type}
                        onChange={(ev) => setDraft((d) => ({ ...d, meal_type: ev.target.value }))}
                      >
                        {MEAL_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn small" disabled={busyId === e.id} onClick={() => save(e)}>
                      {busyId === e.id ? "Saving…" : "Save"}
                    </button>
                    <button className="btn small secondary" onClick={() => setEditingId(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="entry" key={e.id}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="entry-name">{e.name}</div>
                    <div className="muted">
                      {e.grams} g · P {fmt(e.protein_g)} · C {fmt(e.carbs_g)} · F {fmt(e.fat_g)}
                    </div>
                  </div>
                  <div className="entry-kcal">{fmt(e.calories)}</div>
                  <button className="icon-btn" title="Edit" disabled={busyId === e.id} onClick={() => startEdit(e)}>✏️</button>
                  <button className="icon-btn" title="Delete" disabled={busyId === e.id} onClick={() => remove(e)}>🗑️</button>
                </div>
              )
            )}
          </div>
        );
      })}
    </>
  );
}
