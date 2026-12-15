import { getStore } from "@netlify/blobs";

// Small fixed-window limiter backed by Netlify Blobs. Best-effort: a race between
// simultaneous requests can let a few extra through, which is fine for abuse control.
const store = () => getStore({ name: "ratelimit", consistency: "strong" });

export const clientIp = (req) =>
  req.headers.get("x-nf-client-connection-ip") ||
  (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
  "unknown";

const keyFor = (bucket, ip, windowMs) =>
  `${bucket}:${ip.replace(/[^0-9a-fA-F:.]/g, "_")}:${Math.floor(Date.now() / windowMs)}`;

// True when this caller is already at or over `max` for the current window.
export async function isLimited(bucket, req, max, windowMs) {
  try {
    const rec = await store().get(keyFor(bucket, clientIp(req), windowMs), { type: "json" });
    return (rec?.n || 0) >= max;
  } catch {
    return false; // never block real users because the limiter itself failed
  }
}

// Record one hit (a failed login, a submitted order, ...).
export async function hit(bucket, req, windowMs) {
  try {
    const k = keyFor(bucket, clientIp(req), windowMs);
    const rec = await store().get(k, { type: "json" });
    await store().setJSON(k, { n: (rec?.n || 0) + 1 });
  } catch {}
}
