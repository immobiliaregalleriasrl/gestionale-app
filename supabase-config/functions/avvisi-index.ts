// Galleria OS - Avvisi push giornalieri
// Chiamata ogni mattina da pg_cron; invia notifiche push ai dispositivi iscritti.
// Autenticazione: ?key=<GOS_MCP_TOKEN> oppure Authorization: Bearer.

import webpush from "npm:web-push@3.6.7";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
  try {
    const d = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    for (const v of Object.values(d)) {
      if (typeof v === "string") return v;
      if (v && typeof v === "object" && typeof (v as any).api_key === "string") return (v as any).api_key;
    }
  } catch { /* ignora */ }
  return "";
})();
const TOKEN = Deno.env.get("GOS_MCP_TOKEN") ?? "";
const VAPID_PUB = Deno.env.get("GOS_VAPID_PUBLIC") ?? "";
const VAPID_PRIV = Deno.env.get("GOS_VAPID_PRIVATE") ?? "";

webpush.setVapidDetails("mailto:immobiliare.galleriasrl@gmail.com", VAPID_PUB, VAPID_PRIV);

async function db(path: string): Promise<any[]> {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}` },
  });
  if (!r.ok) throw new Error(`db ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

function giorno(n: number): string {
  return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
}

async function componi(): Promise<{ title: string; body: string } | null> {
  const oggi = giorno(0);
  const [dls, tasks, evs] = await Promise.all([
    db(`deadlines?select=titolo,scadenza,tipo&stato=eq.Aperta&scadenza=lte.${giorno(7)}&order=scadenza.asc&limit=10`),
    db(`tasks?select=titolo,scadenza&stato=neq.Completata&scadenza=not.is.null&scadenza=lte.${giorno(3)}&order=scadenza.asc&limit=10`),
    db(`events?select=titolo,inizio&inizio=gte.${oggi}T00:00:00&inizio=lt.${giorno(1)}T00:00:00&order=inizio.asc&limit=10`),
  ]);
  const righe: string[] = [];
  for (const e of evs) righe.push(`Oggi ${e.inizio.slice(11, 16)}: ${e.titolo}`);
  for (const d of dls) righe.push(`${d.scadenza < oggi ? "SCADUTA" : "Scadenza " + d.scadenza.slice(8, 10) + "/" + d.scadenza.slice(5, 7)}: ${d.titolo}`);
  for (const t of tasks) righe.push(`${t.scadenza < oggi ? "In ritardo" : "Entro " + t.scadenza.slice(8, 10) + "/" + t.scadenza.slice(5, 7)}: ${t.titolo}`);
  if (!righe.length) return null;
  const extra = righe.length > 5 ? `\n...e altre ${righe.length - 5} voci nel gestionale` : "";
  return {
    title: `Galleria OS - ${righe.length} ${righe.length === 1 ? "promemoria" : "promemoria"} oggi`,
    body: righe.slice(0, 5).join("\n") + extra,
  };
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "") || url.searchParams.get("key") || "";
  if (!TOKEN || key !== TOKEN) {
    return new Response(JSON.stringify({ error: "non autorizzato" }), { status: 401, headers: { "content-type": "application/json" } });
  }

  let test = false;
  try { const b = await req.json(); test = !!b?.test; } catch { /* corpo vuoto */ }

  const msg = test
    ? { title: "Galleria OS - prova notifiche", body: "Le notifiche push funzionano. Riceverai gli avvisi ogni mattina alle 07:30." }
    : await componi();

  if (!msg) {
    return new Response(JSON.stringify({ inviate: 0, motivo: "nessun promemoria per oggi" }), { headers: { "content-type": "application/json" } });
  }

  const subs = await db("push_subscriptions?select=id,endpoint,p256dh,auth");
  let ok = 0, rimosse = 0;
  const errori: string[] = [];
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(msg),
      );
      ok++;
    } catch (e) {
      const code = (e as any)?.statusCode;
      if (code === 404 || code === 410) {
        await fetch(`${SB_URL}/rest/v1/push_subscriptions?id=eq.${s.id}`, {
          method: "DELETE",
          headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}` },
        });
        rimosse++;
      } else {
        errori.push(`${code || ""} ${(e as Error).message}`.slice(0, 120));
      }
    }
  }
  return new Response(JSON.stringify({ inviate: ok, dispositivi: subs.length, rimosse, errori, messaggio: msg.title }), {
    headers: { "content-type": "application/json" },
  });
});
