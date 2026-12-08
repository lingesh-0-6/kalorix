"use client";

import { useState } from "react";
import { MACROS, MICROS, fmt } from "../../lib/nutrients";

function Bar({ label, value, goal, unit }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  const over = goal > 0 && value > goal;
  return (
    <div className="bar-row">
      <div className="bar-label">
        <span>{label}</span>
        <span className={over ? "over" : "muted"}>{fmt(value)} / {fmt(goal)} {unit}</span>
      </div>
      <div className="bar"><div className={`bar-fill ${over ? "over" : ""}`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

// Calories vs goal, macro progress bars, and a collapsible vitamins/minerals grid.
export default function DaySummary({ title, totals, goals }) {
  const [showMicros, setShowMicros] = useState(false);
  const left = goals.calories - totals.calories;
  const pct = goals.calories > 0 ? Math.min(100, (totals.calories / goals.calories) * 100) : 0;

  return (
    <div className="card">
      <div className="dish-head">
        <span className="dish-name">{title}</span>
        <span className={left < 0 ? "over" : "muted"}>
          {left >= 0 ? `${fmt(left)} kcal left` : `${fmt(-left)} kcal over`}
        </span>
      </div>
      <div className="kcal">
        {fmt(totals.calories)} <small className="muted">/ {fmt(goals.calories)} kcal</small>
      </div>
      <div className="bar big">
        <div className={`bar-fill ${left < 0 ? "over" : ""}`} style={{ width: `${pct}%` }} />
      </div>

      <div style={{ marginTop: 12 }}>
        {MACROS.map(([k, label, u]) => (
          <Bar key={k} label={label} value={totals[k]} goal={goals[k]} unit={u} />
        ))}
      </div>

      <button className="link-btn" onClick={() => setShowMicros((s) => !s)}>
        {showMicros ? "Hide" : "Show"} vitamins & minerals
      </button>
      {showMicros && (
        <div className="grid">
          {MICROS.map(([k, label, u]) => (
            <div className="stat" key={k}><b>{fmt(totals[k])}{u}</b><span>{label}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}
