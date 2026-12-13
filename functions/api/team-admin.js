// Cloudflare Pages Function: /api/team-admin
// Proxies authenticated owner requests to the Supabase team-admin Edge Function.
// Authentication & admin role verification are strictly enforced by Supabase using the caller's Bearer JWT.

const SUPABASE_URL = 'https://txueuktoagvcidwdxjxe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || '';
  const allowed =
    /^https:\/\/(www\.)?rudrafurnituremart\.com$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.(pages\.dev|run\.app)$/i.test(origin) ||
    /^http:\/\/localhost(:\d+)?$/i.test(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://rudrafurnituremart.com',
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export async function onRequestOptions({ request }) {
  return new Response('ok', { status: 200, headers: corsHeaders(request) });
}

export async function onRequestPost({ request }) {
  const headers = { ...corsHeaders(request), 'Content-Type': 'application/json; charset=utf-8' };
  const auth = String(request.headers.get('Authorization') || '').trim();
  if (!/^Bearer\s+\S+/i.test(auth)) {
    return new Response(JSON.stringify({ ok: false, message: 'लॉग इन करें · Login required' }), {
      status: 401,
      headers,
    });
  }

  let rawBody = '{}';
  try {
    rawBody = await request.text();
  } catch {
    rawBody = '{}';
  }

  try {
    const upstream = await fetch(`${SUPABASE_URL}/functions/v1/team-admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth,
        apikey: SUPABASE_KEY,
        Origin: 'https://rudrafurnituremart.com',
      },
      body: rawBody || '{}',
    });
    const text = await upstream.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { ok: false, message: `Server returned HTTP ${upstream.status}` };
    }
    return new Response(JSON.stringify(payload), {
      status: upstream.status,
      headers,
    });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, message: 'सर्वर से संपर्क नहीं हो पाया · Could not reach team service' }),
      { status: 502, headers }
    );
  }
}
