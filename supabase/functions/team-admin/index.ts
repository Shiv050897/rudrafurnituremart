// team-admin — the owner manages team logins from the admin panel / app.
// Only a signed-in owner (admin_users.role = 'admin') can call it.
// Actions (POST JSON):
//   {action:"list"}
//   {action:"create", email, password, role}   role: staff | senior_carpenter | admin
//   {action:"password", email, password}       owner sets a new password
//   {action:"role", email, role}
//   {action:"remove", email}                   login blocked + signed out; history keeps the name
// All website accounts (customers too):
//   {action:"users", q, offset}                search / list every account
//   {action:"create", email, password, role:"customer", full_name, phone}
//   {action:"block"|"unblock", email}          stop / allow login (customer accounts)
//   {action:"profile", email, full_name, phone}
//   {action:"delete", email, confirm}          permanently delete a customer login (orders stay)
// The owner types the password; it goes straight to Supabase Auth and is never stored here.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGINS = ["https://rudrafurnituremart.com", "https://www.rudrafurnituremart.com"];
const ROLES = ["admin", "staff", "senior_carpenter"];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BAN = "876000h"; // ~100 years

function cors(req: Request) {
  const o = req.headers.get("Origin") || "";
  const allowed = ORIGINS.includes(o) || /^https:\/\/[a-z0-9-]+\.(pages\.dev|run\.app)$/i.test(o) || /^http:\/\/localhost(:\d+)?$/i.test(o);
  return { "Access-Control-Allow-Origin": allowed ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const pwProblem = (p: unknown) => typeof p !== "string" || p.length < 8 ? "पासवर्ड कम से कम 8 अक्षर का हो · Password must be at least 8 characters"
  : p.length > 72 ? "पासवर्ड बहुत लंबा है · Password too long" : !/[0-9]/.test(p) || !/[A-Za-z]/.test(p) ? "पासवर्ड में अक्षर और अंक दोनों हों · Use letters and numbers" : "";

async function findUser(email: string) {
  const { data } = await db.rpc("team_user_id", { p_email: email });
  if (!data) return null;
  const { data: u } = await db.auth.admin.getUserById(data as string);
  return u?.user || null;
}

async function list() {
  const { data, error } = await db.rpc("team_admin_list");
  if (error) throw error;
  return data;
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  const out = (body: unknown, status = 200) => Response.json(body, { status, headers: H });
  if (req.method !== "POST") return out({ ok: false, message: "POST only" }, 405);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: me } = token ? await db.auth.getUser(token) : { data: null as any };
  if (!me?.user) return out({ ok: false, message: "लॉग इन करें · Login required" }, 401);
  const { data: myRole } = await db.from("admin_users").select("role").eq("user_id", me.user.id).maybeSingle();
  if (myRole?.role !== "admin") return out({ ok: false, message: "सिर्फ़ एडमिन · Admin only" }, 403);

  let b: Record<string, any> = {};
  try { b = await req.json(); } catch { /* empty */ }
  const email = String(b.email || "").trim().toLowerCase();
  const role = String(b.role || "staff");
  try {
    if (b.action === "list") return out({ ok: true, team: await list() });
    if (b.action === "users") {
      const { data, error } = await db.rpc("team_admin_users", { p_q: String(b.q || "").slice(0, 80) || null, p_limit: 50, p_offset: Number(b.offset) || 0 });
      if (error) throw error;
      return out({ ok: true, ...data });
    }
    if (!EMAIL_RE.test(email)) return out({ ok: false, message: "सही ईमेल लिखें · Enter a valid email" });
    const isMe = email === (me.user.email || "").toLowerCase();

    if (b.action === "create") {
      if (!ROLES.includes(role) && role !== "customer") return out({ ok: false, message: "Bad role" });
      const pe = pwProblem(b.password); if (pe) return out({ ok: false, message: pe });
      let u = await findUser(email);
      if (role === "customer") {
        if (u) return out({ ok: false, message: "यह ईमेल पहले से है — पासवर्ड बदलें · Email already has an account; change its password instead" });
        const { data, error } = await db.auth.admin.createUser({ email, password: b.password, email_confirm: true });
        if (error) return out({ ok: false, message: error.message });
        const { error: pe2 } = await db.rpc("team_admin_profile", { p_user: data.user.id, p_name: String(b.full_name || ""), p_phone: String(b.phone || "") });
        return out({ ok: true, message: "✅ ग्राहक का खाता बन गया · Customer account created" + (pe2 ? " (mobile not saved)" : "") });
      }
      if (u) {
        const { error } = await db.auth.admin.updateUserById(u.id, { password: b.password, ban_duration: "none", email_confirm: true });
        if (error) return out({ ok: false, message: error.message });
      } else {
        const { data, error } = await db.auth.admin.createUser({ email, password: b.password, email_confirm: true });
        if (error) return out({ ok: false, message: /already/i.test(error.message) ? "यह ईमेल पहले से है · Email already registered" : error.message });
        u = data.user;
      }
      const { error: e2 } = await db.rpc("team_admin_set", { p_user: u!.id, p_email: email, p_role: role, p_by: me.user.id });
      if (e2) return out({ ok: false, message: e2.message });
      return out({ ok: true, message: "✅ खाता बन गया · Account ready", team: await list() });
    }

    const u = await findUser(email);
    if (!u) return out({ ok: false, message: "यह खाता नहीं मिला · Account not found" });

    if (b.action === "password") {
      const pe = pwProblem(b.password); if (pe) return out({ ok: false, message: pe });
      const { error } = await db.auth.admin.updateUserById(u.id, { password: b.password });
      if (error) return out({ ok: false, message: error.message });
      if (!isMe) await db.rpc("team_admin_signout", { p_user: u.id });
      return out({ ok: true, message: "🔑 पासवर्ड बदल गया · Password changed" });
    }
    if (b.action === "role") {
      if (!ROLES.includes(role)) return out({ ok: false, message: "Bad role" });
      if (isMe) return out({ ok: false, message: "अपना पद ख़ुद नहीं बदल सकते · You cannot change your own role" });
      const { error } = await db.rpc("team_admin_set", { p_user: u.id, p_email: email, p_role: role, p_by: me.user.id });
      if (error) return out({ ok: false, message: error.message });
      return out({ ok: true, message: "✅ पद बदल गया · Role changed", team: await list() });
    }
    const { data: tr } = await db.from("admin_users").select("role").eq("user_id", u.id).maybeSingle();
    if (b.action === "block" || b.action === "unblock") {
      if (isMe) return out({ ok: false, message: "अपना खाता ख़ुद बंद नहीं कर सकते · Not your own account" });
      if (b.action === "block" && tr) return out({ ok: false, message: "यह टीम का खाता है — टीम में “हटाएँ” दबाएँ · Team login: use Remove in Team" });
      const { error } = await db.auth.admin.updateUserById(u.id, { ban_duration: b.action === "block" ? BAN : "none" });
      if (error) return out({ ok: false, message: error.message });
      if (b.action === "block") await db.rpc("team_admin_signout", { p_user: u.id });
      return out({ ok: true, message: b.action === "block" ? "🚫 खाता बंद — लॉग इन नहीं होगा · Blocked" : "✅ खाता फिर चालू · Unblocked" });
    }
    if (b.action === "profile") {
      const { error } = await db.rpc("team_admin_profile", { p_user: u.id, p_name: String(b.full_name || ""), p_phone: String(b.phone || "") });
      if (error) return out({ ok: false, message: /phone/i.test(error.message) ? "मोबाइल 10 अंकों का हो · Mobile must be 10 digits" : error.message });
      return out({ ok: true, message: "✅ जानकारी सेव · Saved" });
    }
    if (b.action === "delete") {
      if (isMe || tr) return out({ ok: false, message: "टीम का खाता यहाँ से नहीं मिटता — टीम में “हटाएँ” दबाएँ · Remove team logins in Team" });
      if (String(b.confirm || "").trim().toLowerCase() !== email) return out({ ok: false, message: "पक्का करने के लिए पूरा ईमेल लिखें · Type the full email to confirm" });
      await db.rpc("team_admin_signout", { p_user: u.id });
      const { error } = await db.auth.admin.deleteUser(u.id);
      if (error) return out({ ok: false, message: error.message });
      return out({ ok: true, message: "🗑️ खाता हमेशा के लिए मिटा दिया · Account deleted (orders kept)" });
    }
    if (b.action === "remove") {
      if (isMe) return out({ ok: false, message: "अपना खाता ख़ुद नहीं हटा सकते · You cannot remove yourself" });
      const { error } = await db.rpc("team_admin_remove", { p_user: u.id, p_email: email });
      if (error) return out({ ok: false, message: /one owner/i.test(error.message) ? "कम से कम एक एडमिन ज़रूरी है · Keep at least one admin" : error.message });
      await db.auth.admin.updateUserById(u.id, { ban_duration: BAN });
      return out({ ok: true, message: "🚫 खाता बंद कर दिया · Login removed", team: await list() });
    }
    return out({ ok: false, message: "Unknown action" });
  } catch (e) {
    return out({ ok: false, message: String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
