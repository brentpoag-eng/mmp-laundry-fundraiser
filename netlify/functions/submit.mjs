import { buildOrder } from "./lib/orders.mjs";
import { ordersStore } from "./lib/store.mjs";
import { json } from "./lib/auth.mjs";
import { isLimited, hit } from "./lib/ratelimit.mjs";

const HOUR = 60 * 60 * 1000;

export default async (req) => {
  if (req.method !== "POST") return json({ error: "POST only." }, 405);

  // Real orders are tiny; reject anything large before parsing it.
  if (Number(req.headers.get("content-length") || 0) > 4096) return json({ error: "Invalid request." }, 413);
  if (await isLimited("submit", req, 15, HOUR))
    return json({ error: "Too many orders from this connection. Please try again later." }, 429);

  let body;
  try {
    const text = await req.text();
    if (text.length > 4096) return json({ error: "Invalid request." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  // Honeypot: real people never fill this hidden field. Pretend success to bots.
  if (body?.website) return json({ ok: true });

  const { order, error } = buildOrder(body);
  if (error) return json({ error }, 400);

  await ordersStore().setJSON(order.id, order);
  await hit("submit", req, HOUR);
  return json({ ok: true, id: order.id, units: order.units, total: order.total });
};

export const config = { path: "/api/submit" };
