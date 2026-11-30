// Galleria OS - Connettore MCP per Claude e ChatGPT
// Espone il gestionale come server MCP (Streamable HTTP, JSON-RPC 2.0).
// Autenticazione: token in Authorization: Bearer <GOS_MCP_TOKEN> oppure ?key=<GOS_MCP_TOKEN>.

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

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, mcp-session-id, mcp-protocol-version",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
};

async function db(path: string): Promise<any[]> {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}` },
  });
  if (!r.ok) throw new Error(`db ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
async function dbInsert(table: string, row: Record<string, unknown>): Promise<any> {
  const r = await fetch(`${SB_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, "content-type": "application/json", prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!r.ok) throw new Error(`insert ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json())[0];
}
async function dbUpdate(table: string, filter: string, patch: Record<string, unknown>): Promise<any[]> {
  const r = await fetch(`${SB_URL}/rest/v1/${table}?${filter}`, {
    method: "PATCH",
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, "content-type": "application/json", prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!r.ok) throw new Error(`update ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
const esc = (s: string) => s.replace(/[%,.()]/g, " ").trim();
async function projectId(nome?: string): Promise<string | null> {
  if (!nome) return null;
  const rows = await db(`projects?select=id,nome&nome=ilike.*${encodeURIComponent(esc(nome))}*&limit=1`);
  return rows[0]?.id ?? null;
}
async function projMap(): Promise<Record<string, string>> {
  const rows = await db("projects?select=id,nome");
  const m: Record<string, string> = {};
  for (const r of rows) m[r.id] = r.nome;
  return m;
}
const eur = (n: unknown) => (n == null ? "" : ` - ${Number(n).toLocaleString("it-IT")} EUR`);
const oggi = () => new Date().toISOString().slice(0, 10);

const TOOLS = [
  { name: "briefing", description: "Riassunto operativo del gestionale: attivita aperte e in ritardo, scadenze, prossimi eventi, incarichi e numeri dei cantieri di Galleria Immobiliare.", inputSchema: { type: "object", properties: {} } },
  { name: "lista_scadenze", description: "Elenca le scadenze aperte dello scadenzario (contratti, pagamenti, bollette, fatture, adempimenti).", inputSchema: { type: "object", properties: { entro_giorni: { type: "number", description: "Solo scadenze entro N giorni (comprese le scadute). Se omesso: tutte le aperte." } } } },
  { name: "lista_attivita", description: "Elenca le attivita del gestionale (da fare, in corso, completate).", inputSchema: { type: "object", properties: { stato: { type: "string", description: "Da fare | In corso | Completata. Se omesso: non completate." } } } },
  { name: "cerca", description: "Cerca un testo in clienti, unita, fornitori, incarichi, attivita e scadenze del gestionale.", inputSchema: { type: "object", properties: { testo: { type: "string" } }, required: ["testo"] } },
  { name: "crea_attivita", description: "Crea una nuova attivita nel gestionale. Chiedi sempre conferma all'utente prima di usare questo strumento.", inputSchema: { type: "object", properties: { titolo: { type: "string" }, note: { type: "string" }, cantiere: { type: "string", description: "Nome del progetto/cantiere (es. Veridia, Capotesta, Water Palace)" }, scadenza: { type: "string", description: "AAAA-MM-GG" } }, required: ["titolo"] } },
  { name: "crea_scadenza", description: "Crea una voce nello scadenzario. Chiedi sempre conferma all'utente prima di usare questo strumento.", inputSchema: { type: "object", properties: { titolo: { type: "string" }, tipo: { type: "string", description: "Contratto tecnico | Pagamento | Bolletta | Fattura | Adempimento | Altro" }, scadenza: { type: "string", description: "AAAA-MM-GG" }, importo: { type: "number" }, controparte: { type: "string" }, cantiere: { type: "string" }, note: { type: "string" } }, required: ["titolo", "scadenza"] } },
  { name: "crea_cliente", description: "Registra un nuovo cliente. Chiedi sempre conferma all'utente prima di usare questo strumento.", inputSchema: { type: "object", properties: { nome: { type: "string" }, telefono: { type: "string" }, email: { type: "string" }, cantiere: { type: "string" }, note: { type: "string" } }, required: ["nome"] } },
  { name: "completa_attivita", description: "Segna come completata un'attivita esistente, cercandola per titolo. Chiedi sempre conferma all'utente prima di usare questo strumento.", inputSchema: { type: "object", properties: { titolo: { type: "string" } }, required: ["titolo"] } },
];

async function runTool(name: string, args: any): Promise<string> {
  const P = await projMap();
  const pn = (id: string | null) => (id && P[id]) ? ` [${P[id]}]` : "";
  if (name === "briefing") {
    const [tasks, dls, evs, inc, units, clients, deals] = await Promise.all([
      db("tasks?select=*&stato=neq.Completata&order=scadenza.asc.nullslast&limit=25"),
      db("deadlines?select=*&stato=eq.Aperta&order=scadenza.asc&limit=25"),
      db(`events?select=*&inizio=gte.${new Date(Date.now() - 12 * 36e5).toISOString()}&order=inizio.asc&limit=10`),
      db("incarichi?select=*&stato=neq.Concluso&limit=40"),
      db("units?select=stato"),
      db("clients?select=id"),
      db("deals?select=stato"),
    ]);
    const late = (d?: string | null) => d && d < oggi() ? " (IN RITARDO)" : "";
    let out = `BRIEFING GALLERIA OS - ${new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}\n`;
    const perStato: Record<string, number> = {};
    for (const u of units) { const s = u.stato || "senza stato"; perStato[s] = (perStato[s] || 0) + 1; }
    const statiTxt = Object.entries(perStato).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ");
    out += `\nNumeri: ${units.length} unita (${statiTxt}), ${clients.length} clienti, ${deals.filter((d: any) => !["Rogito", "Sfumata"].includes(d.stato)).length} trattative aperte.\n`;
    out += `\nSCADENZE APERTE (${dls.length}):\n` + (dls.map((x: any) => `- ${x.scadenza}${late(x.scadenza)} | ${x.tipo} | ${x.titolo}${pn(x.project_id)}${eur(x.importo)}`).join("\n") || "- nessuna");
    out += `\n\nATTIVITA NON COMPLETATE (${tasks.length}):\n` + (tasks.map((x: any) => `- ${x.titolo}${pn(x.project_id)}${x.scadenza ? ` (scad. ${x.scadenza}${late(x.scadenza)})` : ""} [${x.stato}]`).join("\n") || "- nessuna");
    out += `\n\nPROSSIMI EVENTI:\n` + (evs.map((x: any) => `- ${x.inizio.slice(0, 16).replace("T", " ")} | ${x.tipo || "Appuntamento"} | ${x.titolo}${pn(x.project_id)}`).join("\n") || "- nessuno");
    out += `\n\nINCARICHI ATTIVI (${inc.length}):\n` + (inc.map((x: any) => `- ${x.tipo} | ${x.ruolo} | ${x.controparte || "fornitore in elenco"}${pn(x.project_id)} [${x.stato}]${eur(x.importo)}`).join("\n") || "- nessuno");
    return out;
  }
  if (name === "lista_scadenze") {
    let q = "deadlines?select=*&stato=eq.Aperta&order=scadenza.asc&limit=60";
    if (args?.entro_giorni != null) {
      const lim = new Date(Date.now() + Number(args.entro_giorni) * 864e5).toISOString().slice(0, 10);
      q += `&scadenza=lte.${lim}`;
    }
    const rows = await db(q);
    return rows.length
      ? rows.map((x: any) => `- ${x.scadenza}${x.scadenza < oggi() ? " (SCADUTA)" : ""} | ${x.tipo} | ${x.titolo}${pn(x.project_id)}${x.controparte ? ` | ${x.controparte}` : ""}${eur(x.importo)}${x.note ? ` | ${x.note}` : ""}`).join("\n")
      : "Nessuna scadenza aperta nel periodo indicato.";
  }
  if (name === "lista_attivita") {
    const q = args?.stato ? `tasks?select=*&stato=eq.${encodeURIComponent(args.stato)}&order=scadenza.asc.nullslast&limit=60` : "tasks?select=*&stato=neq.Completata&order=scadenza.asc.nullslast&limit=60";
    const rows = await db(q);
    return rows.length ? rows.map((x: any) => `- ${x.titolo}${pn(x.project_id)}${x.scadenza ? ` (scad. ${x.scadenza})` : ""} [${x.stato}]${x.note ? ` | ${x.note}` : ""}`).join("\n") : "Nessuna attivita trovata.";
  }
  if (name === "cerca") {
    const t = encodeURIComponent(`*${esc(String(args?.testo || ""))}*`);
    const [cl, un, su, ta, dl2, inc2] = await Promise.all([
      db(`clients?select=nome,telefono,email,stato,note&or=(nome.ilike.${t},note.ilike.${t},email.ilike.${t})&limit=8`),
      db(`units?select=nome,stato,tipologia,prezzo,project_id,note&or=(nome.ilike.${t},note.ilike.${t})&limit=8`),
      db(`suppliers?select=nome,categoria,referente,note&or=(nome.ilike.${t},note.ilike.${t},categoria.ilike.${t})&limit=8`),
      db(`tasks?select=titolo,stato,scadenza,note&or=(titolo.ilike.${t},note.ilike.${t})&limit=8`),
      db(`deadlines?select=titolo,tipo,scadenza,stato,note&or=(titolo.ilike.${t},note.ilike.${t},controparte.ilike.${t})&limit=8`),
      db(`incarichi?select=tipo,ruolo,stato,controparte,note,project_id&or=(ruolo.ilike.${t},note.ilike.${t},controparte.ilike.${t})&limit=8`),
    ]);
    const sec = (titolo: string, rows: any[], f: (x: any) => string) => rows.length ? `\n${titolo}:\n` + rows.map((x) => `- ${f(x)}`).join("\n") : "";
    const out = sec("CLIENTI", cl, (x) => `${x.nome} | ${x.telefono || ""} ${x.email || ""} [${x.stato}]`)
      + sec("UNITA", un, (x) => `${x.nome}${pn(x.project_id)} | ${x.tipologia} [${x.stato}]${eur(x.prezzo)}`)
      + sec("FORNITORI", su, (x) => `${x.nome} | ${x.categoria}${x.referente ? ` | ${x.referente}` : ""}`)
      + sec("ATTIVITA", ta, (x) => `${x.titolo} [${x.stato}]${x.scadenza ? ` scad. ${x.scadenza}` : ""}`)
      + sec("SCADENZE", dl2, (x) => `${x.scadenza} | ${x.tipo} | ${x.titolo} [${x.stato}]`)
      + sec("INCARICHI", inc2, (x) => `${x.tipo} | ${x.ruolo}${pn(x.project_id)} [${x.stato}]`);
    return out.trim() || "Nessun risultato.";
  }
  if (name === "crea_attivita") {
    const row = await dbInsert("tasks", { titolo: String(args.titolo), note: String(args.note || "") + " [inserita via connettore AI]", project_id: await projectId(args.cantiere), scadenza: args.scadenza || null, stato: "Da fare" });
    return `Attivita creata: "${row.titolo}"${row.scadenza ? ` con scadenza ${row.scadenza}` : ""}${pn(row.project_id)}.`;
  }
  if (name === "crea_scadenza") {
    const tipi = ["Contratto tecnico", "Pagamento", "Bolletta", "Fattura", "Adempimento", "Altro"];
    const row = await dbInsert("deadlines", { titolo: String(args.titolo), tipo: tipi.includes(args.tipo) ? args.tipo : "Adempimento", scadenza: String(args.scadenza), importo: args.importo ?? null, controparte: String(args.controparte || ""), project_id: await projectId(args.cantiere), note: String(args.note || "") + " [inserita via connettore AI]" });
    return `Scadenza creata: "${row.titolo}" (${row.tipo}) entro ${row.scadenza}${pn(row.project_id)}${eur(row.importo)}.`;
  }
  if (name === "crea_cliente") {
    const row = await dbInsert("clients", { nome: String(args.nome), telefono: String(args.telefono || ""), email: String(args.email || ""), project_id: await projectId(args.cantiere), note: String(args.note || "") + " [inserito via connettore AI]", stato: "Nuovo" });
    return `Cliente registrato: ${row.nome}${pn(row.project_id)}.`;
  }
  if (name === "completa_attivita") {
    const t = encodeURIComponent(`*${esc(String(args?.titolo || ""))}*`);
    const found = await db(`tasks?select=id,titolo,stato&titolo=ilike.${t}&stato=neq.Completata&limit=2`);
    if (!found.length) return "Nessuna attivita aperta trovata con quel titolo.";
    if (found.length > 1) return `Trovate piu attivita: ${found.map((x: any) => `"${x.titolo}"`).join(", ")}. Specifica meglio il titolo.`;
    await dbUpdate("tasks", `id=eq.${found[0].id}`, { stato: "Completata" });
    return `Attivita completata: "${found[0].titolo}".`;
  }
  throw new Error(`Strumento sconosciuto: ${name}`);
}

const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const auth = req.headers.get("authorization") || "";
  const key = auth.replace(/^Bearer\s+/i, "") || url.searchParams.get("key") || "";
  if (!TOKEN || key !== TOKEN) return new Response(JSON.stringify({ error: "non autorizzato" }), { status: 401, headers: { ...CORS, "content-type": "application/json" } });
  if (req.method === "GET") return new Response("server MCP Galleria OS attivo; usare POST", { status: 405, headers: CORS });
  if (req.method === "DELETE") return new Response(null, { status: 200, headers: CORS });
  let msg: any;
  try { msg = await req.json(); } catch { return new Response(JSON.stringify(rpcError(null, -32700, "JSON non valido")), { status: 400, headers: { ...CORS, "content-type": "application/json" } }); }
  const one = async (m: any) => {
    if (!m || m.jsonrpc !== "2.0") return rpcError(m?.id ?? null, -32600, "Richiesta non valida");
    const { id, method, params } = m;
    try {
      if (method === "initialize") return rpcResult(id, { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "galleria-os", title: "Galleria OS - Gestionale Galleria Immobiliare", version: "1.0.0" }, instructions: "Gestionale di Galleria Immobiliare (Olbia): cantieri Gallery Water Palace / Capotesta e Veridia Residences / Via Mozart. Prima di creare o completare qualcosa, chiedi sempre conferma all'utente." });
      if (method === "notifications/initialized" || String(method).startsWith("notifications/")) return null;
      if (method === "ping") return rpcResult(id, {});
      if (method === "tools/list") return rpcResult(id, { tools: TOOLS });
      if (method === "tools/call") {
        const text = await runTool(params?.name, params?.arguments || {});
        return rpcResult(id, { content: [{ type: "text", text }], isError: false });
      }
      return rpcError(id, -32601, `Metodo non supportato: ${method}`);
    } catch (e) {
      if (method === "tools/call") return rpcResult(id, { content: [{ type: "text", text: `Errore: ${(e as Error).message}` }], isError: true });
      return rpcError(id, -32603, (e as Error).message);
    }
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter((x) => x !== null) : await one(msg);
  if (out === null || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: CORS });
  return new Response(JSON.stringify(out), { status: 200, headers: { ...CORS, "content-type": "application/json" } });
});
