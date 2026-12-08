"use client";

import { useEffect, useState } from "react";
import { GOAL_FIELDS } from "../../lib/nutrients";
import { supabase, cloudEnabled } from "../../lib/supabase";

function GoalsCard({ goals, onSave }) {
  const [draft, setDraft] = useState(goals);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => setDraft(goals), [goals]);

  async function save() {
    setSaving(true);
    setMsg("");
    try {
      await onSave(draft);
      setMsg("✓ Goals saved");
    } catch (e) {
      setMsg(e.message || "Couldn't save goals.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <div className="section-title">Daily goals</div>
      {GOAL_FIELDS.map(([k, label, unit]) => (
        <label className="field inline" key={k}>
          <span>{label}</span>
          <span className="input-unit">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={draft[k] ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
            />
            <small className="muted">{unit}</small>
          </span>
        </label>
      ))}
      <p className="note">Typical adult: 1,800–2,500 kcal and 50–70 g protein. Ask a doctor or dietitian for personal targets.</p>
      <button className="btn" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save goals"}</button>
      {msg && <p className={msg.startsWith("✓") ? "success" : "error"}>{msg}</p>}
    </div>
  );
}

function AccountCard({ user }) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  if (!cloudEnabled) {
    return (
      <div className="card">
        <div className="section-title">Account</div>
        <p className="note" style={{ margin: 0 }}>
          📱 Your meals are saved on this device only. Set up Supabase (see README) to enable login and sync across devices.
        </p>
      </div>
    );
  }

  if (user) {
    return (
      <div className="card">
        <div className="section-title">Account</div>
        <p style={{ margin: "0 0 4px" }}>Signed in as <b>{user.email}</b></p>
        <p className="note" style={{ marginTop: 0 }}>☁️ Your meals are synced to your account.</p>
        <button
          className="btn secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await supabase.auth.signOut().catch(() => {});
            setBusy(false);
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg("Enter a valid email.");
    if (password.length < 6) return setMsg("Password must be at least 6 characters.");
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) setMsg("✓ Account created. Check your email to confirm, then sign in.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      const m = err?.message || "";
      setMsg(
        /invalid login/i.test(m) ? "Wrong email or password."
        : /already registered/i.test(m) ? "This email already has an account. Sign in instead."
        : /email not confirmed/i.test(m) ? "Please confirm your email first (check your inbox)."
        : /rate limit/i.test(m) ? "Too many attempts. Wait a minute and try again."
        : /fetch|network/i.test(m) ? "No connection. Check your internet."
        : m || "Something went wrong."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="section-title">{mode === "signin" ? "Sign in to sync" : "Create account"}</div>
      <p className="note" style={{ marginTop: 0 }}>
        Right now your meals are saved on this device. Sign in to back them up and use Kalorix on any device. Your existing meals will be moved to your account.
      </p>
      <form onSubmit={submit} noValidate>
        <input className="text-input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
        <input className="text-input" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="Password (min 6 characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>
      {msg && <p className={msg.startsWith("✓") ? "success" : "error"}>{msg}</p>}
      <button className="link-btn" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMsg(""); }}>
        {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </div>
  );
}

export default function ProfileView({ user, goals, onSaveGoals }) {
  return (
    <>
      <AccountCard user={user} />
      <GoalsCard goals={goals} onSave={onSaveGoals} />
    </>
  );
}
