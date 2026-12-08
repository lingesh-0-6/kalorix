// Supabase proxy: the browser talks to /sb/... on our own domain, and this server
// forwards the request to Supabase. Works even on networks/ISPs that block *.supabase.co,
// because the user's device never contacts supabase.co directly.

export const dynamic = "force-dynamic";
// Run outside India on Vercel (Singapore), so ISP-level blocks in India don't apply.
export const preferredRegion = "sin1";

const TARGET = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");

// Headers that must not be forwarded as-is
const DROP_REQ = new Set(["host", "connection", "content-length", "accept-encoding", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for", "x-real-ip", "cookie"]);
const DROP_RES = new Set(["content-encoding", "content-length", "transfer-encoding", "connection"]);

async function proxy(req) {
  if (!TARGET) {
    return Response.json({ message: "NEXT_PUBLIC_SUPABASE_URL is not set on the server." }, { status: 500 });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/sb/, "") || "/";
  // Only forward Supabase API paths
  if (!/^\/(auth|rest|storage|functions)\/v1\//.test(path)) {
    return Response.json({ message: "Not found" }, { status: 404 });
  }

  const headers = new Headers();
  req.headers.forEach((v, k) => {
    if (!DROP_REQ.has(k.toLowerCase())) headers.set(k, v);
  });

  const hasBody = !["GET", "HEAD"].includes(req.method);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);

  try {
    const upstream = await fetch(TARGET + path + url.search, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: "manual",
      signal: ctrl.signal,
      cache: "no-store",
    });

    const resHeaders = new Headers();
    upstream.headers.forEach((v, k) => {
      if (!DROP_RES.has(k.toLowerCase())) resHeaders.set(k, v);
    });

    return new Response(req.method === "HEAD" ? null : await upstream.arrayBuffer(), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: resHeaders,
    });
  } catch (e) {
    const timedOut = e?.name === "AbortError";
    console.error("Supabase proxy error:", e?.message || e);
    return Response.json(
      { message: timedOut ? "Database took too long to respond." : "Couldn't reach the database server." },
      { status: timedOut ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const HEAD = proxy;
export const OPTIONS = proxy;
