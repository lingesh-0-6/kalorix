// Supabase client. If the env vars are missing, the app runs in "local only" mode.
//
// By default the browser talks to Supabase THROUGH our own server (/sb/...),
// so the app keeps working on networks that block *.supabase.co (e.g. some Indian ISPs).
// Set NEXT_PUBLIC_SUPABASE_DIRECT=true to connect directly instead.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const direct = process.env.NEXT_PUBLIC_SUPABASE_DIRECT === "true";

// Keep the same login storage key whether we go direct or through the proxy,
// so switching doesn't log the user out.
function storageKey() {
  try {
    return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  } catch {
    return "sb-kalorix-auth-token";
  }
}

export const supabase =
  url && key && typeof window !== "undefined"
    ? createClient(direct ? url : `${window.location.origin}/sb`, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          storageKey: storageKey(),
        },
      })
    : null;

export const cloudEnabled = Boolean(url && key);
