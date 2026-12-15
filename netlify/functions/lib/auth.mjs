import { timingSafeEqual } from "node:crypto";
import { isLimited, hit } from "./ratelimit.mjs";

const same = (given, expected) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

// Admin access = request header x-admin-key must equal one of the admin keys set in the environment:
//   ADMIN_KEY          -> signs in as "Admin"
//   ADMIN_KEY_LAURA    -> signs in as "Laura"  (any ADMIN_KEY_<NAME> works)
// Returns the signed-in name, or null. Remove a variable and redeploy to revoke that person.
export function adminUser(req) {
  const given = req.headers.get("x-admin-key") || "";
  if (!given) return null;
  let found = null;
  for (const [k, v] of Object.entries(process.env)) {
    const m = /^ADMIN_KEY(?:_(.+))?$/.exec(k);
    if (!m || !v) continue;
    if (same(given, v)) {
      const name = m[1] ? m[1].charAt(0) + m[1].slice(1).toLowerCase() : "Admin";
      found = found || name; // keep scanning so timing doesn't reveal which key matched
    }
  }
  return found;
}

// Async wrapper used by every admin endpoint: blocks an IP after 10 wrong keys in 15 minutes.
// Returns { user } on success, or { response } (401/429) that the caller should return as-is.
export async function requireAdmin(req) {
  const WINDOW = 15 * 60 * 1000;
  if (await isLimited("login-fail", req, 10, WINDOW))
    return { response: json({ error: "Too many attempts. Try again in 15 minutes." }, 429) };
  const user = adminUser(req);
  if (!user) {
    // An empty key is just the login screen loading; only count real guesses.
    if (req.headers.get("x-admin-key")) await hit("login-fail", req, WINDOW);
    return { response: json({ error: "Unauthorized." }, 401) };
  }
  return { user };
}

export const isAdmin = (req) => adminUser(req) !== null;

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
