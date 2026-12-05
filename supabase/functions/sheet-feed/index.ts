// sheet-feed — live data for Google Sheets.
// In Google Sheets:  =IMPORTDATA("https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/sheet-feed?k=<key>&d=orders")
// Google refreshes it by itself (about every hour).
//
//   k     secret key made by the owner in the Rudra Management app (only its SHA-256 hash is stored;
//         the owner can switch a link off at any time)
//   d     orders | payments | cashbook | attendance | wages | workers | enquiries | customers | products | reviews | bills
//   p     optional period: month (this month) | lastmonth | year (this year); default = everything
//
// The data itself comes from the database function export_dataset(), the same one the
// app uses for downloads, so the columns are identical everywhere.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const DATASETS = new Set(["orders", "payments", "cashbook", "attendance", "wages", "workers", "enquiries", "customers", "products", "reviews", "bills"]);

const csvCell = (v: unknown) => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: Record<string, unknown>[], empty: string) => {
  if (!rows.length) return empty + "\n";
  const head = Object.keys(rows[0]);
  return [head.map(csvCell).join(","), ...rows.map((r) => head.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n";
};
const reply = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function period(p: string | null): [string | null, string | null] {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000); // India time
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (p === "month") return [iso(new Date(Date.UTC(y, m, 1))), null];
  if (p === "lastmonth") return [iso(new Date(Date.UTC(y, m - 1, 1))), iso(new Date(Date.UTC(y, m, 0)))];
  if (p === "year") return [iso(new Date(Date.UTC(y, 0, 1))), null];
  return [null, null];
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return reply("GET only", 405);
  const url = new URL(req.url);
  const key = (url.searchParams.get("k") || "").trim();
  const d = (url.searchParams.get("d") || "orders").trim().toLowerCase();
  if (!/^[0-9a-f]{48}$/.test(key)) return reply("लिंक ग़लत है / Invalid link", 403);
  if (!DATASETS.has(d)) return reply("यह जानकारी उपलब्ध नहीं / Unknown data: " + d.slice(0, 30), 400);

  const { data: link } = await db.from("sheet_links").select("id,last_used_at").eq("key_hash", await sha256(key)).is("revoked_at", null).maybeSingle();
  if (!link) return reply("यह लिंक बंद है या ग़लत है — ऐप में नया लिंक बनाएँ / This link is off or wrong — make a new one in the app", 403);

  const [from, to] = period(url.searchParams.get("p"));
  const { data, error } = await db.rpc("export_dataset", { p_name: d, p_from: from, p_to: to });
  if (error) return reply("अभी डेटा नहीं मिला, बाद में कोशिश करें / Could not load data right now", 500);

  if (!link.last_used_at || Date.now() - new Date(link.last_used_at).getTime() > 10 * 60 * 1000) {
    await db.from("sheet_links").update({ last_used_at: new Date().toISOString() }).eq("id", link.id);
  }
  return reply(csv((data || []) as Record<string, unknown>[], "कोई जानकारी नहीं / No data yet"));
});
