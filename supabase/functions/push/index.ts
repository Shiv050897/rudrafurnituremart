// push — phone notifications for Rudra Management.
//   POST {"key":true}   -> the public key the app needs to subscribe (keys are made here on first use
//                          and kept in public.push_keys, which only this function can read)
//   POST {"run":true}   -> called every minute by the database (pg_cron): sends due reminders and
//                          newly assigned work to the right people's phones
//   POST {"test":true}  -> signed-in user: send a test notification to their own devices
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGINS = ["https://rudrafurnituremart.com", "https://www.rudrafurnituremart.com"];
const cors = (req: Request) => { const o = req.headers.get("Origin") || ""; return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" }; };

let keys: { public_key: string; private_key: string } | null = null;
async function getKeys() {
  if (keys) return keys;
  const { data } = await db.from("push_keys").select("public_key,private_key").eq("id", 1).maybeSingle();
  if (data) { keys = data; return keys; }
  const k = webpush.generateVAPIDKeys();
  const { error } = await db.from("push_keys").insert({ id: 1, public_key: k.publicKey, private_key: k.privateKey });
  if (error) { const { data: again } = await db.from("push_keys").select("public_key,private_key").eq("id", 1).single(); keys = again; return keys!; }
  keys = { public_key: k.publicKey, private_key: k.privateKey };
  return keys;
}

async function sendTo(userId: string, payload: Record<string, unknown>) {
  const k = await getKeys();
  webpush.setVapidDetails("mailto:rudrafurnituremartsupport@gmail.com", k.public_key, k.private_key);
  const { data: subs } = await db.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", userId);
  let ok = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: "high" });
      ok++; await db.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      const code = (e as any)?.statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id); // phone unsubscribed
    }
  }
  return ok;
}

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function run() {
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 3600e3).toISOString();
  // very old reminders are not pushed (avoid a flood on first start); mark them as handled
  const { data: due } = await db.from("reminders").select("id,title,note,remind_at,for_user,pushed_at,orders(order_number,customer_name)")
    .is("done_at", null).lte("remind_at", now.toISOString()).order("remind_at").limit(200);
  let sent = 0;
  for (const r of due || []) {
    if (r.pushed_at && r.pushed_at >= r.remind_at) continue;
    if (r.remind_at >= dayAgo) {
      const o: any = (r as any).orders;
      sent += await sendTo(r.for_user, { title: `⏰ ${r.title}`, body: [o ? `#${o.order_number} ${o.customer_name}` : "", r.note || "", fmt(r.remind_at)].filter(Boolean).join(" · "), tag: `rem-${r.id}`, url: "./#remind" });
    }
    await db.from("reminders").update({ pushed_at: now.toISOString() }).eq("id", r.id);
  }
  // newly assigned work -> the worker's linked login
  const { data: tasks } = await db.from("work_assignments").select("id,title,due_date,shop_workers(user_id,name),orders(order_number)").is("pushed_at", null).eq("status", "new").limit(100);
  for (const t of tasks || []) {
    const w: any = (t as any).shop_workers; const o: any = (t as any).orders;
    if (w?.user_id) sent += await sendTo(w.user_id, { title: `📋 नया काम · New work`, body: [t.title, o ? `#${o.order_number}` : "", t.due_date ? `कब तक / due ${t.due_date}` : ""].filter(Boolean).join(" · "), tag: `task-${t.id}`, url: "./#mytasks" });
    await db.from("work_assignments").update({ pushed_at: now.toISOString() }).eq("id", t.id);
  }
  return sent;
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  const out = (b: unknown, s = 200) => Response.json(b, { status: s, headers: H });
  if (req.method !== "POST") return out({ ok: false }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  try {
    if (b.key) return out({ ok: true, key: (await getKeys()).public_key });
    if (b.run) return out({ ok: true, sent: await run() });
    if (b.test) {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = token ? await db.auth.getUser(token) : { data: null as any };
      if (!u?.user) return out({ ok: false, message: "login required" }, 401);
      const n = await sendTo(u.user.id, { title: "✅ रिमाइंडर चालू · Reminders are on", body: "अब ऐप बंद होने पर भी रिमाइंडर इस फ़ोन पर बजेंगे। Reminders will now ring on this phone even when the app is closed.", tag: "test", url: "./#remind" });
      return out({ ok: true, sent: n });
    }
    return out({ ok: false, message: "unknown" }, 400);
  } catch (e) {
    return out({ ok: false, message: String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
