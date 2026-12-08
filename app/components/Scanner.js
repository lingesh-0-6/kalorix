"use client";

import { useRef, useState } from "react";
import { MACROS, MICROS, MEAL_TYPES, fmt, rescale, sumEntries, guessMealType } from "../../lib/nutrients";

// Shrink the photo in the browser so uploads are fast and stay under server limits
function compressImage(file, maxSize = 1024, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      URL.revokeObjectURL(img.src);
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error("This photo format isn't supported here. Please use a JPG or PNG (or take a screenshot of it)."));
    };
    img.src = URL.createObjectURL(file);
  });
}

const scaledDish = (d) => rescale(d, d.estimated_grams, d.grams);

export default function Scanner({ onAdd }) {
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [desc, setDesc] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [dishes, setDishes] = useState([]);
  const [mealType, setMealType] = useState(guessMealType());

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setDishes([]);
    if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) {
      setError("Please choose an image file.");
      return;
    }
    try {
      setPreview(await compressImage(file));
      setMealType(guessMealType());
    } catch (err) {
      setPreview(null);
      setError(err.message || "Couldn't open this photo. Try another one.");
    }
  }

  async function analyze() {
    if (!preview || loading) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setError("You're offline. Connect to the internet and try again.");
      return;
    }
    setLoading(true);
    setError("");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    try {
      let res;
      try {
        res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: preview.split(",")[1], mimeType: "image/jpeg", description: desc }),
          signal: ctrl.signal,
        });
      } catch (err) {
        throw new Error(err.name === "AbortError"
          ? "Taking too long. Please try again."
          : "Couldn't connect to the server. Check your internet and try again.");
      }
      let data = null;
      try { data = await res.json(); } catch {}
      if (!res.ok || !data) {
        throw new Error(data?.error || (res.status === 413
          ? "Photo is too large. Try a smaller one."
          : res.status === 504
          ? "Server timed out. Please try again."
          : `Something went wrong (error ${res.status}). Please try again.`));
      }
      if (!data.is_food || !data.dishes?.length) {
        setError("Couldn't spot any food. Try another photo or add a description.");
        return;
      }
      setDishes(data.dishes.map((d) => ({
        ...d,
        grams: Math.max(1, Math.round(Number(d.estimated_grams) || 100)),
      })));
    } catch (e) {
      setError(e.message || "Something went wrong. Please try again.");
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }

  const setGrams = (i, grams) => setDishes((ds) => ds.map((d, j) => (j === i ? { ...d, grams } : d)));
  const removeDish = (i) => setDishes((ds) => ds.filter((_, j) => j !== i));

  async function add() {
    if (!dishes.length || saving) return;
    setSaving(true);
    setError("");
    try {
      await onAdd(dishes.map((d) => ({
        name: d.name,
        grams: d.grams,
        meal_type: mealType,
        ...scaledDish(d),
      })));
      setDishes([]);
      setPreview(null);
      setDesc("");
    } catch (e) {
      setError(e.message || "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const total = sumEntries(dishes.map(scaledDish));
  const busy = loading || saving;

  return (
    <>
      <div className="card">
        <div className="section-title">Log a meal</div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
        {preview && <img src={preview} alt="meal" className="preview" />}
        <div className="row" style={{ marginTop: preview ? 10 : 0 }}>
          <button className="btn" disabled={busy} onClick={() => cameraRef.current?.click()}>📷 Camera</button>
          <button className="btn secondary" disabled={busy} onClick={() => galleryRef.current?.click()}>🖼️ Gallery</button>
        </div>

        {preview && (
          <>
            <p className="note" style={{ marginTop: 12 }}>Optional: describe the dish for better accuracy</p>
            <textarea
              placeholder="e.g. 2 rotis with paneer butter masala, extra ghee"
              value={desc}
              maxLength={300}
              onChange={(e) => setDesc(e.target.value)}
            />
            <button className="btn" style={{ marginTop: 10 }} disabled={busy} onClick={analyze}>
              {loading ? "Analysing…" : dishes.length ? "Re-analyse" : "Analyse meal"}
            </button>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </div>

      {dishes.length > 0 && (
        <>
          <div className="card">
            <span className="dish-name">This meal</span>
            <div className="kcal">{fmt(total.calories)} kcal</div>
            <div className="grid">
              {MACROS.map(([k, label, u]) => (
                <div className="stat" key={k}><b>{fmt(total[k])}{u}</b><span>{label}</span></div>
              ))}
            </div>
            <div className="grid">
              {MICROS.map(([k, label, u]) => (
                <div className="stat" key={k}><b>{fmt(total[k])}{u}</b><span>{label}</span></div>
              ))}
            </div>
            <p className="note">AI estimate. Real values depend on recipe and oil used.</p>
          </div>

          {dishes.map((d, i) => {
            const s = scaledDish(d);
            const est = Number(d.estimated_grams) || 100;
            return (
              <div className="card" key={i}>
                <div className="dish-head">
                  <span className="dish-name">{d.name}</span>
                  <span>
                    <span className="badge">{d.confidence}</span>{" "}
                    <button className="icon-btn" title="Remove" onClick={() => removeDish(i)}>✕</button>
                  </span>
                </div>
                {d.main_ingredients?.length > 0 && (
                  <p className="note" style={{ marginTop: 4 }}>{d.main_ingredients.join(", ")}</p>
                )}
                <div style={{ fontWeight: 700, margin: "6px 0" }}>{fmt(s.calories)} kcal · {d.grams} g</div>
                <input
                  type="range"
                  min={Math.max(5, Math.round(est * 0.25))}
                  max={Math.max(50, Math.round(est * 3))}
                  value={d.grams}
                  onChange={(e) => setGrams(i, Number(e.target.value))}
                />
                <div className="grid">
                  {MACROS.slice(0, 3).map(([k, label, u]) => (
                    <div className="stat" key={k}><b>{fmt(s[k])}{u}</b><span>{label}</span></div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="card">
            <div className="section-title">Add to</div>
            <div className="chips">
              {MEAL_TYPES.map(([k, label, icon]) => (
                <button key={k} className={`chip ${mealType === k ? "active" : ""}`} onClick={() => setMealType(k)}>
                  {icon} {label}
                </button>
              ))}
            </div>
            <button className="btn" style={{ marginTop: 12 }} disabled={busy} onClick={add}>
              {saving ? "Saving…" : "✅ Add to today"}
            </button>
          </div>
        </>
      )}
    </>
  );
}
