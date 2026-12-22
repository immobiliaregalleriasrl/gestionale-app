'use strict';
/* ============================================================
   GALLERIA OS - Gestionale Galleria Immobiliare
   Produzione: Supabase Auth + RLS. Nessun dato salvato in locale.
   ============================================================ */

const APP_AGGIORNATO = '22 dicembre, ore 16:00';
const CFG = window.GOS_CONFIG || {};
const configured = CFG.SUPABASE_URL && !CFG.SUPABASE_URL.includes('__');
const sb = configured ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

/* ---------- Stato ---------- */
let session = null, profile = null;
let view = 'home', search = '', filterProject = 'all', modal = null, authMode = 'login';
let projOpen = null, projTab = 'units', evFilter = 'Tutti', docFilter = 'cartelle', docCat = 'Tutte', docCartella = '';
let calMese = '', calGiorno = ''; // mese e giorno selezionati del calendario
let taskVista = 'aperte'; // aperte | completate | tutte
let aiLog = (() => { try { return JSON.parse(localStorage.getItem('gos-ai-log') || '[]'); } catch { return []; } })();
let aiBusy = false, aiPrefill = '', aiOpen = false;
let aiServer = null; // true: l'IA vive nel gestionale (chiave nei Secrets, memoria nel database)
async function aiCarica(){
  if (!session || !sb) return;
  const {data, error} = await sb.from('ai_messaggi').select('*').eq('archiviata', false).order('created_at', {ascending:false}).limit(60);
  if (error){ aiServer = false; return; }
  aiServer = true;
  aiLog = (data || []).map(r => ({role: r.ruolo === 'ai' ? 'ai' : 'user', id: r.id, engine: r.motore, text: r.testo, proposals: r.proposte || []}));
  aiSalva();
}
async function aiAggiornaProposte(m){
  if (aiServer && m && /^[0-9a-f-]{36}$/.test(String(m.id))) await sb.from('ai_messaggi').update({proposte: m.proposals}).eq('id', m.id);
}
function aiSalva(){
  try { localStorage.setItem('gos-ai-log', JSON.stringify(aiLog.slice(0, 80))); } catch {}
}
// le battute precedenti, dalla piu' vecchia, nel formato che i motori capiscono
function aiNuova(e){
  if (e) e.preventDefault();
  if (!confirm('Iniziare una nuova conversazione? Quella attuale viene archiviata e l\'IA non la terrà più presente.')) return;
  try { const arch = JSON.parse(localStorage.getItem('gos-ai-archivio') || '[]'); arch.unshift({data: new Date().toISOString(), log: aiLog}); localStorage.setItem('gos-ai-archivio', JSON.stringify(arch.slice(0, 20))); } catch {}
  if (aiServer) sb.from('ai_messaggi').update({archiviata:true}).eq('archiviata', false).then(() => {});
  aiLog = []; aiSalva(); render();
}
function aiStorico(ENG){
  const out = [];
  aiLog.slice(1, 41).reverse().forEach(m => {
    if (m.role === 'user'){ out.push({role:'user', content: m.text}); return; }
    if (m.engine && m.engine !== ENG) return;
    if (/^Richiesta non riuscita|^Non sono riuscita/.test(m.text || '')) return;
    const prop = (m.proposals || []).map(p => `${(MODULES[p.tabella] || {}).title || p.tabella} "${propTitle(p)}" (${p.done ? 'salvata' : p.skipped ? 'scartata' : 'in attesa di conferma'})`);
    const testo = [m.text, prop.length ? 'Proposte fatte: ' + prop.join('; ') : ''].filter(Boolean).join('\n');
    if (testo) out.push({role:'assistant', content: testo});
  });
  // turni alternati, si parte sempre dall'utente
  const pulito = [];
  out.forEach(m => {
    const ult = pulito[pulito.length - 1];
    if (ult && ult.role === m.role) ult.content += '\n\n' + m.content; else pulito.push({...m});
  });
  while (pulito.length && pulito[0].role !== 'user') pulito.shift();
  if (pulito.length && pulito[pulito.length - 1].role === 'user') pulito.pop();
  return pulito;
}
let heroIdx = 0, adminTab = 'impostazioni', chatChannel = 'team';
const can = p => isAdmin() || !profile || !profile.permessi || profile.permessi[p] !== false;
const cache = {};           // tabella -> righe
let projects = [];          // sempre disponibili per i filtri
let realtimeTimer = null;

/* ---------- Utility ---------- */
const $ = (id) => document.getElementById(id);
// colore della barra di stato del telefono allineato al tema
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  if (e.data && e.data.vai && typeof apriDaLink === 'function' && session) apriDaLink(String(e.data.vai));
});
function coloreBarra(){
  const m = document.querySelector('meta[name="theme-color"]'); if (!m) return;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg2').trim();
  if (bg) m.setAttribute('content', bg);
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur = new Intl.NumberFormat('it-IT', {style:'currency', currency:'EUR', maximumFractionDigits:0});
const fmtPrice = v => (v === null || v === undefined || v === '') ? '' : eur.format(Number(v));
const fmtDate = s => s ? new Date(s).toLocaleDateString('it-IT', {day:'numeric', month:'long', year:'numeric'}) : '';
const fmtTime = s => s ? new Date(s).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'}) : '';
const isStaff = () => profile && ['amministratore','collaboratore'].includes(profile.ruolo);
const isAdmin = () => profile && profile.ruolo === 'amministratore';

function toast(t, err){ const n = document.createElement('div'); n.className='toast'; n.textContent=t;
  if (err) n.style.color = 'var(--danger)'; document.body.appendChild(n); setTimeout(()=>n.remove(), 3200); }

/* ---------- Icone (Lucide, inline) ---------- */
const P = {
  home:'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-6h6v6',
  building2:'M6 21V7l6-4 6 4v14M6 21H3m3 0h12m0 0h3M10 9h.01M14 9h.01M10 13h.01M14 13h.01M10 17h.01M14 17h.01',
  building:'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16m0-10h4a1 1 0 0 1 1 1v9M4 21h18M8 8h.01M11 8h.01M8 12h.01M11 12h.01M8 16h.01M11 16h.01',
  briefcase:'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm4 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m-13 5h18',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  calendar:'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  check:'M20 6 9 17l-5-5',
  file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Zm0 0v6h6',
  landmark:'M3 22h18M6 18v-7m4 7v-7m4 7v-7m4 7v-7M12 2 3 7h18L12 2Z',
  truck:'M1 3h15v13H1zM16 8h4l3 3v5h-7V8ZM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm13 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z',
  sliders:'M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6',
  sun:'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-15v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  sparkle:'M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z',
  search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.3-4.3',
  bell:'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9Zm4.3 13a2 2 0 0 0 3.4 0',
  camera:'M23 7l-7 5 7 5V7ZM14 5H3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z',
  back:'M19 12H5m7 7-7-7 7-7',
  message:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z',
  mail:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm18 2-10 7L2 6',
  link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  folder:'M4 4h5l2 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  chart:'M3 3v18h18M8 17V9m5 8V5m5 12v-6',
  clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v6l4 2'
};
const ic = (n, s) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${s?`style="width:${s}px;height:${s}px"`:''}><path d="${P[n]||P.more}"/></svg>`;

/* ---------- Moduli ---------- */
const STATI_TAG = {
  'Disponibile':'sage','Opzionata':'gold','Riservata':'gold','Venduta':'',
  'Non in vendita':'danger','Da verificare':'','Completata':'sage','In corso':'gold',
  'In trattativa':'gold','Cliente':'sage','Rogito':'sage','Preliminare':'gold','Opzione':'gold','Sfumata':'danger',
  'Visita':'gold','Riunione':'sage','Appuntamento':'',
  'Aperta':'gold','Saldata':'sage','Annullata':'danger','Scaduta':'danger',
  'Attivo':'sage','Concluso':'','Da formalizzare':'gold'
};
const incItem = x => `<div class="item"><div class="item-main">
  <div class="item-title">${esc(supplierName(x.supplier_id) || x.controparte || '(controparte da definire)')}</div>
  <div class="item-detail">${esc(x.ruolo)}${x.note ? ' · ' + esc(x.note.slice(0,110)) : ''}</div>
  <span class="tag ${STATI_TAG[x.stato]||''}">${esc(x.stato)}</span></div>
  ${x.importo && isStaff() && can('prezzi') ? `<span class="price">${fmtPrice(x.importo)}</span>` : ''}
  <div class="actions"><button class="icon-btn" data-edit="${x.id}" data-edit-k="incarichi">Modifica</button>
  <button class="icon-btn danger" data-del="${x.id}" data-del-k="incarichi">×</button></div></div>`;
const DL_MESI = {Mensile:1, Bimestrale:2, Trimestrale:3, Semestrale:6, Annuale:12};
const dlLate = x => x.stato === 'Aperta' && x.scadenza < new Date().toISOString().slice(0,10);
const supplierName = id => ((cache.suppliers||[]).find(s => s.id === id) || {}).nome || '';
const dlItem = x => `<div class="item" ${dlLate(x) ? 'style="border-left:3px solid var(--danger)"' : ''}><div class="item-main">
  <div class="item-title">${esc(x.titolo)}</div>
  <div class="item-detail">${[supplierName(x.supplier_id) || x.controparte, projName(x.project_id),
    (x.ricorrenza && x.ricorrenza !== 'Nessuna') ? x.ricorrenza.toLowerCase() : ''].filter(Boolean).join(' · ')}</div>
  <span class="tag">${esc(x.tipo)}</span>
  <span class="tag ${dlLate(x) ? 'danger' : STATI_TAG[x.stato] || ''}">${dlLate(x) ? 'Scaduta il ' + fmtDate(x.scadenza) : x.stato === 'Aperta' ? 'Entro ' + fmtDate(x.scadenza) : esc(x.stato)}</span>
  </div>${x.importo && isStaff() && can('prezzi') ? `<span class="price">${fmtPrice(x.importo)}</span>` : ''}
  <div class="actions">
    <button class="icon-btn" data-dlpay="${x.id}">${x.stato === 'Aperta' ? '✓ Fatta' : '↺ Riapri'}</button>
    <button class="icon-btn" data-edit="${x.id}" data-edit-k="deadlines">Modifica</button>
    <button class="icon-btn danger" data-del="${x.id}" data-del-k="deadlines">×</button></div></div>`;
const MODULES = {
  units: { table:'units', title:'Unità', singular:'unità', g:'f', icon:'building',
    fields:[
      {k:'nome', l:'Identificativo (es. A-102)', req:1},
      {k:'project_id', l:'Residenza', type:'project', req:1},
      {k:'piano', l:'Piano', row:'tipologia'},
      {k:'tipologia', l:'Tipologia (es. trilocale)'},
      {k:'mq', l:'Superficie (mq)', type:'number', row:'prezzo'},
      {k:'prezzo', l:'Prezzo (EUR)', type:'number', staffOnly:1},
      {k:'stato', l:'Stato', type:'select', opts:['Da verificare','Disponibile','Opzionata','Riservata','Venduta','Non in vendita']},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  clients: { table:'clients', title:'Clienti', singular:'cliente', g:'m', icon:'users',
    fields:[
      {k:'nome', l:'Nome e cognome', req:1},
      {k:'email', l:'Email', type:'email', row:'telefono'},
      {k:'telefono', l:'Telefono'},
      {k:'provenienza', l:'Provenienza (agenzia, sito, passaparola...)'},
      {k:'project_id', l:'Residenza di interesse', type:'project'},
      {k:'stato', l:'Stato', type:'select', opts:['Nuovo','In contatto','In trattativa','Cliente','Chiuso']},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  deals: { table:'deals', title:'Trattative', singular:'trattativa', g:'f', icon:'briefcase',
    fields:[
      {k:'client_id', l:'Cliente', type:'rel', rel:'clients', req:1},
      {k:'unit_id', l:'Unità', type:'rel', rel:'units'},
      {k:'agency_id', l:'Agenzia', type:'rel', rel:'agencies', staffOnly:1},
      {k:'stato', l:'Stato', type:'select', opts:['Proposta','Opzione','Preliminare','Rogito','Sfumata']},
      {k:'importo', l:'Importo (EUR)', type:'number', staffOnly:1},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  agencies: { table:'agencies', title:'Agenzie', singular:'agenzia', g:'f', icon:'landmark', staff:1,
    fields:[
      {k:'nome', l:'Nome agenzia', req:1},
      {k:'referente', l:'Referente'},
      {k:'email', l:'Email', type:'email', row:'telefono'},
      {k:'telefono', l:'Telefono'},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  suppliers: { table:'suppliers', title:'Fornitori e tecnici', singular:'fornitore', g:'m', icon:'truck', staff:1,
    fields:[
      {k:'nome', l:'Nome / ragione sociale', req:1},
      {k:'categoria', l:'Categoria (impresa, tecnico, consulente...)'},
      {k:'referente', l:'Referente'},
      {k:'email', l:'Email', type:'email', row:'telefono'},
      {k:'telefono', l:'Telefono'},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  tasks: { table:'tasks', title:'Attività', singular:'attività', g:'f', icon:'check', staff:1,
    fields:[
      {k:'titolo', l:'Titolo', req:1},
      {k:'project_id', l:'Residenza / progetto', type:'project'},
      {k:'scadenza', l:'Scadenza', type:'date'},
      {k:'stato', l:'Stato', type:'select', opts:['Da fare','In corso','Completata']},
      {k:'note', l:'Note', type:'textarea'},
    ]},
  incarichi: { table:'incarichi', title:'Incarichi', singular:'incarico', g:'m', icon:'briefcase', staff:1,
    fields:[
      {k:'tipo', l:'Tipo', type:'select', opts:['Subappalto','Tecnico','Acquisto']},
      {k:'supplier_id', l:'Fornitore / tecnico (dall\'elenco)', type:'rel', rel:'suppliers'},
      {k:'controparte', l:'Oppure controparte non in elenco'},
      {k:'ruolo', l:'Incarico / oggetto (es. Opere edili, Collaudatore, Serramenti)', req:1},
      {k:'project_id', l:'Cantiere', type:'project', req:1},
      {k:'importo', l:'Importo (EUR)', type:'number', staffOnly:1},
      {k:'stato', l:'Stato', type:'select', opts:['Da formalizzare','Attivo','Concluso']},
      {k:'note', l:'Note (riferimenti contrattuali, condizioni...)', type:'textarea'},
    ]},
  deadlines: { table:'deadlines', title:'Scadenzario', singular:'scadenza', g:'f', icon:'clock', staff:1,
    fields:[
      {k:'titolo', l:'Titolo (es. SAL 2 impresa, TARI, fattura Studio Staik)', req:1},
      {k:'tipo', l:'Tipo', type:'select', opts:['Contratto tecnico','Pagamento','Bolletta','Fattura','Adempimento','Altro']},
      {k:'scadenza', l:'Scadenza', type:'date', req:1, row:'importo'},
      {k:'importo', l:'Importo (EUR)', type:'number', staffOnly:1},
      {k:'supplier_id', l:'Fornitore / tecnico', type:'rel', rel:'suppliers'},
      {k:'controparte', l:'Altra controparte (se non in elenco)'},
      {k:'project_id', l:'Cantiere / progetto', type:'project'},
      {k:'ricorrenza', l:'Ricorrenza', type:'select', opts:['Nessuna','Mensile','Bimestrale','Trimestrale','Semestrale','Annuale']},
      {k:'note', l:'Note (riferimenti contrattuali, numero fattura...)', type:'textarea'},
    ]},
  events: { table:'events', title:'Agenda', singular:'appuntamento', g:'m', icon:'calendar', staff:1,
    fields:[
      {k:'titolo', l:'Titolo', req:1},
      {k:'tipo', l:'Tipo', type:'select', opts:['Appuntamento','Visita','Riunione']},
      {k:'inizio', l:'Inizio', type:'datetime-local', req:1, row:'fine'},
      {k:'fine', l:'Fine', type:'datetime-local'},
      {k:'tutto_giorno', l:'Tutto il giorno', type:'check'},
      {k:'luogo', l:'Luogo'},
      {k:'project_id', l:'Residenza / progetto', type:'project'},
      {k:'note', l:'Note', type:'textarea'},
      {k:'verbale', l:'Verbale (per le riunioni)', type:'textarea'},
    ]},
};

/* ---------- Dati ---------- */
// Avanzamenti lavori: tabella dedicata; se non esiste ancora, la scheda lo dice (null)
async function fetchAvanzamenti(){
  if (cache.avanzamenti !== undefined) return cache.avanzamenti;
  try{
    const { data, error } = await sb.from('avanzamenti').select('*').order('voce');
    if (error) throw error;
    cache.avanzamenti = data || [];
  }catch{ cache.avanzamenti = null; }
  return cache.avanzamenti;
}
async function fetchTable(t, force){
  if (cache[t] && !force) return cache[t];
  let q = sb.from(t).select('*');
  if (t === 'deals') q = sb.from('deals').select('*, clients(nome), units(nome, project_id), agencies(nome)');
  if (t === 'documents') q = sb.from('documents').select('*').order('created_at', {ascending:false});
  if (t === 'events') q = q.order('inizio');
  else if (t === 'deadlines') q = q.order('scadenza');
  else if (t !== 'documents') q = q.order('updated_at', {ascending:false});
  const {data, error} = await q;
  if (error) { console.error(t, error); toast('Errore di caricamento: ' + error.message, 1); return cache[t] || []; }
  cache[t] = data || [];
  if (t === 'projects') projects = cache[t];
  return cache[t];
}
const projName = id => (projects.find(p => p.id === id) || {}).nome || '';

/* ---------- Avvio ---------- */
async function boot(){
  const saved = localStorage.getItem('gos-theme');
  if (saved) document.documentElement.dataset.theme = saved;
  coloreBarra();
  if (!configured){
    document.getElementById('app').innerHTML =
      `<div class="auth-wrap"><div class="auth-card"><h1>Galleria OS</h1>
       <p class="auth-msg">L'app non è ancora collegata al database. Compilare <code>config.js</code> con le chiavi Supabase.</p></div></div>`;
    return;
  }
  const {data:{session:s}} = await sb.auth.getSession();
  session = s;
  sb.auth.onAuthStateChange((_e, s2) => {
    const was = !!session; session = s2;
    if (!!s2 !== was) { profile = null; init(); }
  });
  init();
}

async function init(){
  if (!session){ renderAuth(); return; }
  if (!profile){
    const {data} = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    profile = data;
  }
  if (!profile || !profile.attivo){ renderPending(); return; }
  await fetchTable('projects');
  startRealtime();
  const linkIniziale = /[?&](vista|apri|giorno)=/.test(location.search) && isStaff() ? location.href : null;
  if (linkIniziale) history.replaceState(null, '', location.pathname);
  render();
  if (linkIniziale) apriDaLink(linkIniziale);
  if (isStaff()) aiCarica().then(() => { if (aiOpen || view === 'ai') render(); });
}

/* ---------- Realtime ---------- */
let channel = null;
function startRealtime(){
  if (channel || !sb) return;
  channel = sb.channel('gos-sync')
    .on('postgres_changes', {event:'*', schema:'public'}, payload => {
      const t = payload.table;
      delete cache[t];
      clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(async () => {
        if (t === 'ai_messaggi'){ await aiCarica(); if (aiOpen || view === 'ai') render(); return; }
        if (t === 'projects') await fetchTable('projects');
        if (t === 'profiles' && session){
          const {data} = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
          if (data) profile = data;
        }
        if (!modal) render();
      }, 400);
    })
    .subscribe();
}

/* ---------- Autenticazione ---------- */
function renderAuth(msg, err){
  const reg = authMode === 'register', rec = authMode === 'recover';
  $('app') && ($('app').innerHTML = '');
  document.getElementById('app').innerHTML = `
  <div class="auth-wrap"><div class="auth-card">
    <img class="logo" src="assets/logo.png" alt="Galleria Immobiliare">
    <div class="sub">${reg ? 'Richiedi un accesso al gestionale' : rec ? 'Recupera la password' : 'Gestionale riservato'}</div>
    <form id="auth-form">
      ${reg ? `<input class="field" name="nome" placeholder="Nome e cognome" required maxlength="120">` : ''}
      <input class="field" name="email" type="email" placeholder="Email" required autocomplete="username">
      ${rec ? '' : `<input class="field" name="password" type="password" placeholder="Password" required minlength="8" autocomplete="${reg?'new-password':'current-password'}">`}
      <button class="btn" style="justify-content:center" type="submit">${reg ? 'Invia richiesta' : rec ? 'Invia link di recupero' : 'Entra'}</button>
    </form>
    <div class="auth-links">
      <a id="a-left">${reg || rec ? 'Torna all\'accesso' : 'Richiedi un accesso'}</a>
      ${!reg && !rec ? '<a id="a-rec">Password dimenticata</a>' : ''}
    </div>
    <div class="auth-msg ${err?'err':''}" id="auth-msg">${esc(msg||'')}</div>
  </div></div>`;
  $('a-left').onclick = () => { authMode = (authMode==='login') ? 'register' : 'login'; renderAuth(); };
  const r = $('a-rec'); if (r) r.onclick = () => { authMode='recover'; renderAuth(); };
  $('auth-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email')||'').trim(), password = String(f.get('password')||'');
    const btn = e.currentTarget.querySelector('button'); btn.disabled = true;
    try{
      if (authMode === 'recover'){
        const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin});
        renderAuth(error ? error.message : 'Se l\'indirizzo è registrato riceverai un link di recupero.', !!error);
      } else if (authMode === 'register'){
        const {error} = await sb.auth.signUp({email, password, options:{data:{nome:String(f.get('nome')||'').trim()}}});
        if (error) renderAuth(traduci(error.message), 1);
        else { authMode='login'; renderAuth('Richiesta inviata. Il tuo accesso sarà attivato da un amministratore.'); }
      } else {
        const {error} = await sb.auth.signInWithPassword({email, password});
        if (error) renderAuth(traduci(error.message), 1);
      }
    } finally { btn.disabled = false; }
  };
}
function traduci(m){
  if (/invalid login credentials/i.test(m)) return 'Email o password non corretti.';
  if (/already registered/i.test(m)) return 'Questo indirizzo è già registrato.';
  if (/at least 8/i.test(m) || /password/i.test(m) && /short|weak/i.test(m)) return 'La password deve avere almeno 8 caratteri.';
  if (/rate limit/i.test(m)) return 'Troppi tentativi: riprova tra qualche minuto.';
  return m;
}
function renderPending(){
  document.getElementById('app').innerHTML = `
  <div class="auth-wrap"><div class="auth-card">
    <img class="logo" src="assets/logo.png" alt="">
    <h1>Quasi fatto</h1>
    <p class="auth-msg">Il tuo account è stato creato ed è <b>in attesa di attivazione</b> da parte di un amministratore. Riprova più tardi.</p>
    <div style="display:flex;justify-content:center;margin-top:14px">
      <button class="btn secondary" id="out">Esci</button>
    </div>
  </div></div>`;
  $('out').onclick = () => sb.auth.signOut();
}

/* ---------- Navigazione ---------- */
function navItems(){
  const n = [
    ['home','Home','home'],
    ['projects','Progetti','building2'],
    ['units','Unità','building'],
    ['clients','Clienti','users'],
    ['deals','Trattative','briefcase'],
    ['chat','Messaggi','message'],
    ['posta','Posta','mail'],
    ['events','Agenda','calendar'],
    ['tasks','Attività','check'],
    ['documents','Documenti','file'],
    ['report','Registro','clock'],
    ['agencies','Agenzie','landmark'],
    ['suppliers','Fornitori','truck'],
    ['cams','Videosorveglianza','camera'],
    ['admin','Amministrazione','sliders'],
  ];
  return n.filter(([k]) => {
    // sezioni spente finché non sono operative: niente voci inutili nel menu
    if (k === 'cams') return isStaff() && can('videosorveglianza') && !!CFG.CAMS_ENABLED;      // in attesa dell'hardware in cantiere
    if (k === 'posta') return isStaff() && !!CFG.GOOGLE_CLIENT_ID;                             // in attesa della configurazione Google
    if (['events','tasks','agencies','suppliers','deadlines','report'].includes(k)) return isStaff();
    return true;
  });
}

/* ---------- Scheda progetto ---------- */
/* ---------- Grafici SVG (palette Galleria, nessuna libreria) ---------- */
const CHART_COL = {Disponibile:'#9ab49a','Da verificare':'#cfc8b6',Opzionata:'#cf9c62',Riservata:'#cf9c62',Venduta:'#c06b4a','Non in vendita':'#8a8e85'};
const eurFmt = n => Number(n||0).toLocaleString('it-IT', {maximumFractionDigits:0});
function chartDonut(dati, titolo){
  const tot = dati.reduce((s,[,v]) => s+v, 0) || 1;
  let a0 = -Math.PI/2, segs = '';
  dati.filter(([,v]) => v>0).forEach(([lab, v, col]) => {
    const a1 = a0 + (v/tot)*Math.PI*2;
    const big = (a1-a0) > Math.PI ? 1 : 0;
    const p = a => [60+46*Math.cos(a), 60+46*Math.sin(a)];
    const [x0,y0] = p(a0), [x1,y1] = p(a1);
    segs += (v===tot)
      ? `<circle cx="60" cy="60" r="46" fill="none" stroke="${col}" stroke-width="17"/>`
      : `<path d="M${x0} ${y0} A46 46 0 ${big} 1 ${x1} ${y1}" fill="none" stroke="${col}" stroke-width="17" stroke-linecap="butt"/>`;
    a0 = a1;
  });
  return `<div class="an-card"><span class="eyebrow">${esc(titolo)}</span>
    <div class="an-donut"><svg viewBox="0 0 120 120" role="img" aria-label="${esc(titolo)}">${segs}
      <text x="60" y="57" text-anchor="middle" class="an-num">${tot}</text>
      <text x="60" y="74" text-anchor="middle" class="an-sub">unità</text></svg>
    <div class="an-keys">${dati.filter(([,v])=>v>0).map(([l,v,c]) => `<span class="g-key"><span class="g-dot" style="background:${c}"></span>${esc(l)} · ${v}</span>`).join('')}</div></div></div>`;
}
function chartBarre(dati, titolo, unita){
  const max = Math.max(...dati.map(([,v]) => v), 1);
  const bw = Math.max(18, Math.min(44, 300/dati.length - 10));
  return `<div class="an-card"><span class="eyebrow">${esc(titolo)}</span>
    <svg viewBox="0 0 ${dati.length*(bw+12)+10} 150" class="an-bars" role="img" aria-label="${esc(titolo)}">
    ${dati.map(([lab, v], i) => {
      const h = Math.max(3, (v/max)*104);
      return `<rect x="${10+i*(bw+12)}" y="${118-h}" width="${bw}" height="${h}" rx="4" fill="#7f957f"/>
        <text x="${10+i*(bw+12)+bw/2}" y="${112-h}" text-anchor="middle" class="an-val">${v>=1e6?(v/1e6).toFixed(1).replace('.',',')+' M':v>=1000?Math.round(v/1000)+' k':v}</text>
        <text x="${10+i*(bw+12)+bw/2}" y="134" text-anchor="middle" class="an-lab">${esc(String(lab))}</text>`;
    }).join('')}
    </svg>${unita ? `<div class="an-sub2">${esc(unita)}</div>` : ''}</div>`;
}
function chartOrizz(dati, titolo){
  const max = Math.max(...dati.map(([,v]) => v), 1);
  return `<div class="an-card"><span class="eyebrow">${esc(titolo)}</span>
    <div class="an-rows">${dati.map(([lab, v, extra]) => `
      <div class="an-row"><span class="an-rowlab">${esc(lab)}</span>
        <span class="an-track"><span class="an-fill" style="width:${Math.max(2,(v/max)*100)}%"></span></span>
        <span class="an-rowval">${extra || eurFmt(v) + ' EUR'}</span></div>`).join('')}
    </div></div>`;
}
const anTile = (v, l, warn) => `<div class="an-tile ${warn?'warn':''}"><div class="an-tile-v">${v}</div><div class="an-tile-l">${l}</div></div>`;

async function viewProject(){
  const p = projects.find(x => x.id === projOpen);
  if (!p){ view = 'projects'; return viewProjects(); }
  const wants = ['units','clients','deals','documents','suppliers'];
  if (isStaff()) wants.push('tasks','events','deadlines','incarichi');
  await Promise.all(wants.map(t => fetchTable(t)));
  const u = (cache.units||[]).filter(x => x.project_id === p.id);
  const c = (cache.clients||[]).filter(x => x.project_id === p.id);
  const dl = (cache.deals||[]).filter(x => x.units && x.units.project_id === p.id);
  const tk = (cache.tasks||[]).filter(x => x.project_id === p.id && x.stato !== 'Completata');
  const ev = (cache.events||[]).filter(x => x.project_id === p.id && new Date(x.inizio) > new Date(Date.now()-36e5*12));
  const docs = (cache.documents||[]).filter(x => x.project_id === p.id);
  const inc = (cache.incarichi||[]).filter(x => x.project_id === p.id);
  const sub = inc.filter(x => x.tipo === 'Subappalto'), tec = inc.filter(x => x.tipo === 'Tecnico'), acq = inc.filter(x => x.tipo === 'Acquisto');
  const dls = (cache.deadlines||[]).filter(x => x.project_id === p.id);
  const dlsAperte = dls.filter(x => x.stato === 'Aperta').sort((a,b) => a.scadenza.localeCompare(b.scadenza));
  const av = isStaff() ? await fetchAvanzamenti() : [];
  const avP = (av || []).filter(x => x.project_id === p.id);
  const img = projImg(p.nome);
  const disp = u.filter(x => x.stato === 'Disponibile').length, vend = u.filter(x => x.stato === 'Venduta').length;
  if (!projTab) projTab = isStaff() ? 'quadro' : 'units';
  const tabs = isStaff()
    ? [['quadro','Stato lavori'],['gemello','Gemello 3D'],['analisi','Analisi'],['units',`Unità · ${u.length}`],['sub',`Subappalti · ${sub.length}`],['tec',`Tecnici · ${tec.length}`],['acq',`Acquisti · ${acq.length}`],['deadlines',`Scadenze · ${dlsAperte.length}`],['clients',`Clienti · ${c.length}`],['deals',`Trattative · ${dl.length}`],['events',`Agenda · ${ev.length}`],['tasks',`Attività · ${tk.length}`],['documents',`Documenti · ${docs.length}`]]
    : [['gemello','Gemello 3D'],['units',`Unità · ${u.length}`],['clients',`Clienti · ${c.length}`],['deals',`Trattative · ${dl.length}`],['documents',`Documenti · ${docs.length}`]];
  // Modello BIM (solo staff): pagine statiche in bim/ ricostruite dai DWG, con colori di progetto e stato lavori per piano
  const bimFile = !isStaff() ? '' : /veridia|mozart|schubert/i.test(p.nome || '') ? 'veridia' : /water|capotesta|gwp/i.test(p.nome || '') ? 'capotesta' : '';
  if (bimFile) tabs.splice(2, 0, ['bim','Modello BIM']);
  const incEmpty = t => `<div class="empty">Nessun ${t} registrato per questo cantiere.<br>Premi "Aggiungi" o chiedi a Galleria AI.</div>`;
  const gmailQ = q => 'https://mail.google.com/mail/#search/' + encodeURIComponent(q);
  const driveQ = q => 'https://drive.google.com/drive/search?q=' + encodeURIComponent(q);
  const pillStato = s => {
    const late = /ritardo|sospes/i.test(s || '');
    const attivo = /attivo|in corso/i.test(s || '');
    const daFare = /formalizzare|quotazione/i.test(s || '');
    const col = late ? '#c06b4a' : attivo ? 'var(--sage,#7f957f)' : daFare ? '#cf9c62' : 'var(--mute)';
    return `<span class="sl-pill" style="border-color:${col};color:${col}">${esc(s || '-')}</span>`;
  };
  const docRecenti = docs.slice().sort((a,b) => (b.created_at||'').localeCompare(a.created_at||'')).slice(0,5);
  const evRecenti = ev.slice().sort((a,b) => (b.inizio||'').localeCompare(a.inizio||'')).slice(0,4);
  const quadro = `
    <div class="an-card" style="margin-top:4px">
      <div class="mini-head" style="margin-bottom:4px">${ic('truck',17)}<h3>Stato delle lavorazioni</h3><button class="mini-arrow" data-ptab="sub">→</button></div>
      ${inc.length ? `<div class="sl-rows">` + inc.map(x => {
        const forn = supplierName(x.supplier_id) || x.controparte || '-';
        return `<div class="sl-row">
          <span class="sl-tipo">${esc(x.tipo)}</span>
          <span class="sl-ruolo">${esc(x.ruolo)}<span class="mini-sub" style="display:block">${esc(forn)}${x.importo ? ' - ' + Number(x.importo).toLocaleString('it-IT') + ' EUR' : ''}</span></span>
          ${pillStato(x.stato)}
          <span class="sl-links">
            <a href="${gmailQ((forn.split(/[\\/,(]/)[0] || '').trim() + ' ' + p.nome.split(' ')[0])}" target="_blank" rel="noopener" title="Cerca nella posta">${ic('mail',14)}</a>
            <button class="sl-link" data-ptab="documents" title="Documenti del cantiere">${ic('file',14)}</button>
          </span>
        </div>`;
      }).join('') + `</div>` : `<div class="mini-empty">Nessun incarico registrato.</div>`}
    </div>
    <div class="mini" style="margin-top:14px">
      <div class="mini-head">${ic('chart',17)}<h3>Avanzamento lavori</h3></div>
      ${av === null
        ? `<div class="mini-empty">Modulo avanzamenti da attivare: comando SQL pronto nell'editor di Supabase - un clic su Run e questa scheda si accende.</div>`
        : avP.length
          ? avP.map(a => `<div class="av-row">
              <span class="av-voce">${esc(a.voce)}</span>
              <div class="av-bar"><div class="av-fill" style="width:${Math.max(0, Math.min(100, a.percentuale))}%"></div></div>
              ${isStaff() ? `<input class="av-inp" type="number" min="0" max="100" value="${a.percentuale}" data-avid="${a.id}" aria-label="Percentuale ${esc(a.voce)}">` : `<span class="av-pct">${a.percentuale}%</span>`}
            </div>`).join('')
            + `<div class="av-tot">Avanzamento complessivo - ${Math.round(avP.reduce((s2, a) => s2 + (a.percentuale || 0), 0) / avP.length)}%</div>`
          : `<div class="mini-empty">Nessuna voce di avanzamento registrata per questo cantiere.</div>`}
    </div>
    <div class="mini" style="margin-top:14px" id="scheda-cad">
      <div class="mini-head">${ic('file',17)}<h3>Scheda tecnica dal progetto</h3></div>
      <div class="mini-empty">Leggo le tavole CAD...</div>
    </div>
    <div class="trio" style="margin-top:14px">
      <div class="mini">
        <div class="mini-head">${ic('calendar',17)}<h3>Aggiornamenti recenti</h3><button class="mini-arrow" data-ptab="events">→</button></div>
        ${evRecenti.length ? evRecenti.map(x => `<div class="mini-row">
          <span class="mini-meta">${fmtDate(x.inizio)}</span>
          <span class="mini-text">${esc(x.titolo)}${x.verbale ? ' <span class="mini-sub">- verbale</span>' : ''}</span></div>`).join('') : ''}
        ${docRecenti.map(x => `<div class="mini-row">
          <span class="mini-meta">${ic('file',12)}</span>
          <span class="mini-text">${esc(x.nome || x.titolo || 'documento')}</span></div>`).join('')}
        ${!evRecenti.length && !docRecenti.length ? `<div class="mini-empty">Ancora nessun aggiornamento registrato.</div>` : ''}
      </div>
      <div class="mini">
        <div class="mini-head">${ic('clock',17)}<h3>Prossime scadenze</h3><button class="mini-arrow" data-ptab="deadlines">→</button></div>
        ${dlsAperte.length ? dlsAperte.slice(0,5).map(x => `<div class="mini-row">
          <span class="mini-meta ${dlLate(x)?'late':''}">${dlLate(x)?'<span class="late-dot"></span>Scaduta':fmtDate(x.scadenza)}</span>
          <span class="mini-text ${dlLate(x)?'late':''}">${esc(x.titolo)}</span></div>`).join('') : `<div class="mini-empty">Nessuna scadenza aperta.</div>`}
        ${tk.slice(0,3).map(x => `<div class="mini-row">
          <button class="checkbox" data-toggle="${x.id}" aria-label="Completa"></button>
          <span class="mini-text">${esc(x.titolo)}</span></div>`).join('')}
      </div>
      <div class="mini">
        <div class="mini-head">${ic('link',17)}<h3>Collegamenti</h3></div>
        <a class="mini-row sl-ext" href="${gmailQ(p.nome)}" target="_blank" rel="noopener"><span class="mini-meta">${ic('mail',14)}</span><span class="mini-text">Posta del cantiere</span></a>
        <a class="mini-row sl-ext" href="${driveQ(p.nome)}" target="_blank" rel="noopener"><span class="mini-meta">${ic('folder',14)}</span><span class="mini-text">Cartelle su Drive</span></a>
        <button class="mini-row sl-ext" data-ptab="documents" style="width:100%;text-align:left"><span class="mini-meta">${ic('file',14)}</span><span class="mini-text">Documenti nel gestionale</span></button>
        <button class="mini-row sl-ext" data-ptab="analisi" style="width:100%;text-align:left"><span class="mini-meta">${ic('chart',14)}</span><span class="mini-text">Analisi e numeri</span></button>
      </div>
    </div>
    `;
  const gemello = `
    <div class="g-wrap">
      <div class="g-stage" id="g-stage"><div class="g-loading">Costruisco il gemello del cantiere...</div></div>
      <div class="g-side">
        <div class="g-card" id="g-info">
          <span class="eyebrow">Gemello digitale</span>
          <h3 style="margin:6px 0 4px">${esc(p.nome)}</h3>
          <p class="item-detail" style="margin:0">Ruota il palazzo col dito o col mouse. Tocca un'unità per aprirla; con il cursore qui sotto separi i piani.</p>
        </div>
        <label class="g-exp">Apri i piani
          <input type="range" id="g-exp" min="0" max="100" value="0" aria-label="Separa i piani">
        </label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn secondary small" id="g-blu">Blueprint</button>
          <button class="btn secondary small" id="g-imp">Impianti</button>
          <button class="btn secondary small" id="g-reset">Reimposta vista</button>
        </div>
        <div class="g-legend" id="g-leg-imp" style="display:none"></div>
        <div class="g-legend">
          ${[['Disponibile','#9ab49a'],['Da verificare','#d9d2c2'],['Opzionata / Riservata','#cf9c62'],['Venduta','#c06b4a'],['Non in vendita','#6f7468']]
            .map(([l,c2]) => `<span class="g-key"><span class="g-dot" style="background:${c2}"></span>${l}</span>`).join('')}
        </div>
        <div class="g-legend">
          ${[['Struttura in c.a.','#b3ada0'],['Cartongessi','#f2eee4'],['Infissi e vetrate','#2e332a'],['Cavedi e impianti','#cf9c62'],['Flusso energia','#c06b4a'],['Flusso acqua','#5f93a8']]
            .map(([l,c2]) => `<span class="g-key"><span class="g-dot" style="background:${c2}"></span>${l}</span>`).join('')}
        </div>
        ${/veridia|mozart/i.test(p.nome || '') ? `
        <div class="g-card" id="g-exl10">
          <span class="eyebrow">Ex Legge 10 - relazione energetica</span>
          <p class="item-detail" style="margin:6px 0 8px">Edificio a energia quasi zero (nZEB) - tutte le verifiche di legge superate.</p>
          ${[
            ['Involucro H’T', '0,27 W/m²K - limite 0,55'],
            ['EP riscaldamento', '13,96 kWh/m² anno - limite 22,74'],
            ['EP raffrescamento', '22,05 kWh/m² anno - limite 22,10'],
            ['EP globale', '45,55 kWh/m² anno - limite 64,03'],
            ['Clima per unità', 'PdC aria-aria 7,00 kW - COP 4,20 - EER 4,10'],
            ['Acqua calda', 'Scaldacqua PdC 200 litri - COP 4,10'],
            ['Fotovoltaico', 'Integrato, grid-connect - 1,43 kW per unità'],
            ['Ventilazione', '0,30 vol/h - regolazione per singolo ambiente'],
            ['Pareti opache', 'MS oltre 230 kg/m² - YIE sotto 0,10 W/m²K']
          ].map(([k, v]) => `<div class="g-l10-row"><span>${k}</span><strong>${v}</strong></div>`).join('')}
          <p class="item-detail" style="margin:8px 0 0">Fonte - Relazione energetica depositata, cartella Relazioni tecniche del server.</p>
        </div>` : ''}
      </div>
    </div>`;
  const stati = ['Disponibile','Da verificare','Opzionata','Riservata','Venduta','Non in vendita'];
  const perStato = stati.map(s => [s, u.filter(x => x.stato === s).length, CHART_COL[s]]);
  const perPianoVal = {};
  u.forEach(x => { const k = (x.piano ?? '?') === '' ? '?' : String(x.piano ?? '?'); perPianoVal[k] = (perPianoVal[k]||0) + Number(x.prezzo||0); });
  const pianiOrd = Object.keys(perPianoVal).sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
  const valListino = u.reduce((s,x) => s + Number(x.prezzo||0), 0);
  const valVenduto = u.filter(x => x.stato === 'Venduta').reduce((s,x) => s + Number(x.prezzo||0), 0);
  const mqTot = u.reduce((s,x) => s + Number(x.mq||0), 0);
  const prezzoMq = mqTot ? Math.round(valListino/mqTot) : 0;
  const incImporto = inc.filter(x => x.importo).map(x => [`${x.tipo} - ${supplierName(x.supplier_id) || x.controparte || x.ruolo}`, Number(x.importo)]);
  const analisi = `
    <div class="an-tiles">
      ${anTile(eurFmt(valListino) + ' EUR', 'Valore a listino')}
      ${anTile(eurFmt(valVenduto) + ' EUR', 'Venduto')}
      ${anTile(eurFmt(mqTot) + ' mq', 'Superficie totale')}
      ${anTile(prezzoMq ? eurFmt(prezzoMq) + ' EUR/mq' : '-', 'Prezzo medio')}
      ${anTile(dlsAperte.length, 'Scadenze aperte', dlsAperte.some(dlLate))}
      ${anTile(tk.length, 'Attività aperte', tk.some(x => x.scadenza && x.scadenza < new Date().toISOString().slice(0,10)))}
    </div>
    <div class="an-grid">
      ${chartDonut(perStato, 'Unità per stato')}
      ${pianiOrd.length > 1 ? chartBarre(pianiOrd.map(k => ['P'+k, perPianoVal[k]]), 'Valore a listino per piano', 'EUR per piano') : ''}
      ${incImporto.length ? chartOrizz(incImporto.sort((a,b) => b[1]-a[1]).slice(0,8), 'Incarichi per importo contrattuale') : ''}
      ${dlsAperte.length ? chartOrizz(dlsAperte.slice(0,8).map(x => {
        const gg = Math.ceil((new Date(x.scadenza) - Date.now())/864e5);
        return [x.titolo, Math.max(1, 400 - Math.min(gg, 400)), gg < 0 ? 'scaduta' : 'fra ' + gg + ' giorni'];
      }), 'Scadenzario - urgenza') : ''}
    </div>
    <p class="item-detail" style="margin-top:14px">I numeri vengono dai dati registrati nel gestionale: listino unità, incarichi, scadenzario. Aggiornati a ora.</p>`;
  const bim = bimFile ? `
    <div class="bim-wrap">
      <div class="bim-stage" id="bim-stage" data-bim="${bimFile}"><div class="g-loading">Apro il modello del cantiere...</div></div>
      <p class="item-detail" style="margin-top:10px">Modello ricostruito dai DWG di progetto, con i colori dei render e lo stato dei lavori piano per piano da SAL e rilievi. Tocca un elemento per aprire la sua scheda. <a href="#" id="bim-full">Apri a tutto schermo</a></p>
    </div>` : '';
  const bodies = {
    quadro,
    gemello,
    bim,
    analisi,
    units: u.length ? `<div class="list">${u.sort((a,b)=>a.nome.localeCompare(b.nome,undefined,{numeric:true})).map(x=>rowItem('units',x)).join('')}</div>` : `<div class="empty">Nessuna unità registrata.</div>`,
    sub: sub.length ? `<div class="list">${sub.map(incItem).join('')}</div>` : incEmpty('subappalto'),
    tec: tec.length ? `<div class="list">${tec.map(incItem).join('')}</div>` : incEmpty('tecnico'),
    acq: acq.length ? `<div class="list">${acq.map(incItem).join('')}</div>` : incEmpty('acquisto'),
    deadlines: dlsAperte.length || dls.length ? `<div class="list">${dlsAperte.map(dlItem).join('')}</div>`
      + (dls.filter(x=>x.stato!=='Aperta').length ? `<div class="day-head">Chiuse</div><div class="list">${dls.filter(x=>x.stato!=='Aperta').slice(0,10).map(dlItem).join('')}</div>` : '')
      : `<div class="empty">Nessuna scadenza per questo cantiere.</div>`,
    clients: c.length ? `<div class="list">${c.map(x=>rowItem('clients',x)).join('')}</div>` : `<div class="empty">Nessun cliente collegato.</div>`,
    deals: dl.length ? `<div class="list">${dl.map(x=>rowItem('deals',x)).join('')}</div>` : `<div class="empty">Nessuna trattativa in corso.</div>`,
    events: ev.length ? `<div class="list">${ev.map(evItem).join('')}</div>` : `<div class="empty">Nessun appuntamento in programma.</div>`,
    tasks: tk.length ? `<div class="list">${tk.map(taskItem).join('')}</div>` : `<div class="empty">Nessuna attività aperta.</div>`,
    documents: docs.length ? `<div class="list">${docs.map(docItem).join('')}</div>` : `<div class="empty">Nessun documento per questo progetto.</div>`,
  };
  const addMap = {units:'units', clients:'clients', deals:'deals', events:'events', tasks:'tasks', deadlines:'deadlines', sub:'incarichi', tec:'incarichi', acq:'incarichi'};
  const presetMap = {sub:'Subappalto', tec:'Tecnico', acq:'Acquisto'};
  return `
  <button class="btn ghost small" data-go2="projects" style="margin-bottom:16px">${ic('back',15)} Residenze</button>
  ${img ? `<div class="hero"><img ${img} alt="">
    <div class="hero-scrim"></div>
    <div class="hero-text"><div class="eyebrow" style="color:#E8CFA0">${esc(p.tipo === 'residenziale' ? 'Residenza' : p.tipo)}</div>
    <h1>${esc(p.nome)}</h1><div class="hero-sub">${esc(p.descrizione)}${p.consegna ? ` · consegna ${esc(p.consegna)}` : ''}</div></div></div>`
  : headrow(p.nome, p.descrizione)}
  <div class="stats">
    ${stat(u.length,'Unità')}${stat(disp,'Disponibili')}${stat(vend,'Vendute')}${stat(c.length,'Clienti')}${stat(dl.length,'Trattative')}
  </div>
  <div class="tabs">${tabs.map(([k,l]) => `<button class="tab ${projTab===k?'active':''}" data-ptab="${k}">${l}</button>`).join('')}
    ${isStaff() && addMap[projTab] ? `<button class="btn small" style="margin-left:auto" data-add="${addMap[projTab]}" data-add-proj="${p.id}" ${presetMap[projTab] ? `data-preset-tipo="${presetMap[projTab]}"` : ''}>+ Aggiungi</button>` : ''}
  </div>
  ${bodies[projTab] || bodies.units}
  ${isStaff() ? `<p class="footnote">Modifica i dati del progetto da Residenze, o chiedi a Galleria AI.</p>` : ''}`;
}

/* ---------- Galleria AI ---------- */
const LS = (k, v) => { try{ if (v === undefined) return localStorage.getItem(k) || ''; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }catch{} return v || ''; };
const AI_ENGINE = () => LS('gos-ai-engine') || 'claude';
const ENGINES = {
  claude:  {label:'Claude', ls:'gos-ai-key',  model:'claude-sonnet-5-5', hint:'console.anthropic.com → API keys', ph:'sk-ant-...'},
  chatgpt: {label:'ChatGPT', ls:'gos-oai-key', model:'gpt-4.1', hint:'platform.openai.com → API keys', ph:'sk-...'},
};
const AI_KEY = (e) => LS(ENGINES[e || AI_ENGINE()].ls);
const AI_MODEL = () => ENGINES[AI_ENGINE()].model;
async function viewAI(){
  await Promise.all(['units','clients','deals','tasks','events','deadlines','suppliers'].map(t => fetchTable(t)));
  if (aiServer === null) await aiCarica();
  const eng = aiServer ? 'claude' : AI_ENGINE(), both = !aiServer && eng === 'entrambi';
  const hasKey = aiServer || (both ? !!(AI_KEY('claude') && AI_KEY('chatgpt')) : !!AI_KEY(eng));
  const engTabs = `<div class="tabs" style="margin:0 0 16px">${Object.entries(ENGINES).map(([k,e]) =>
    `<button class="tab ${eng===k?'active':''}" data-engine="${k}">${e.label}${AI_KEY(k)?' ✓':''}</button>`).join('')}
    <button class="tab ${both?'active':''}" data-engine="entrambi">Entrambi</button></div>`;
  if (both && !hasKey)
    return headrow('Galleria AI', 'Scrivi in linguaggio naturale: il sistema risponde e smista. Nulla viene salvato senza la tua conferma.')
    + engTabs
    + `<div class="notice">La modalità "Entrambi" interroga Claude e ChatGPT insieme e richiede tutte e due le chiavi.
       Manca${!AI_KEY('claude') && !AI_KEY('chatgpt') ? 'no' : ''}: ${[!AI_KEY('claude') && 'Claude', !AI_KEY('chatgpt') && 'ChatGPT'].filter(Boolean).join(' e ')}.
       Collegale dalle linguette qui sopra.</div>`;
  return headrow('Galleria AI', 'Scrivi in linguaggio naturale: il sistema risponde e smista. Nulla viene salvato senza la tua conferma.')
  + (aiServer ? '' : engTabs)
  + (!hasKey ? `<div class="panel"><h3>Collega ${(ENGINES[eng]||{}).label || ''}</h3>
      <p class="item-detail" style="margin:4px 0 12px">Serve una chiave API (${ENGINES[eng].hint}). Si paga solo l'uso effettivo, pochi centesimi a richiesta. La chiave resta salvata solo su questo dispositivo.</p>
      <div class="form-grid" style="max-width:480px">
        <label>Chiave API<input class="field" id="ai-key" type="password" placeholder="${ENGINES[eng].ph}"></label>
        <div><button class="btn small" id="ai-key-save">Collega</button></div>
      </div></div>` : `
    <div class="panel">
      <form id="ai-form" class="form-grid">
        <textarea class="field" id="ai-input" rows="3" placeholder="Es.: Registra il cliente Paola Serra, 349 1122334, interessata a un trilocale Veridia, vista oggi in ufficio. Ricordami di mandarle il capitolato entro venerdì.">${esc(aiPrefill)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="footnote" style="margin:0">${aiServer ? 'Claude, nel gestionale · stessa conversazione su telefono e computer' : both ? 'Claude e ChatGPT insieme, risposte affiancate' : 'Motore: ' + ENGINES[eng].label} · ricorda la conversazione · chiavi solo su questo dispositivo ${aiLog.length ? '· <a href="#" data-ai-nuova>nuova conversazione</a>' : ''}</span>
          <button class="btn" type="submit" ${aiBusy?'disabled':''}>${aiBusy?'Sto pensando...':'Invia'}</button>
        </div>
      </form>
    </div>
    ${aiLogHtml(aiLog)}`);
}
function aiLogHtml(log){
  return log.map(m => m.role === 'user'
      ? `<div class="ai-msg ai-tu"><div class="eyebrow">Tu</div><p>${esc(m.text)}</p></div>`
      : `<div class="ai-msg ai-lei"><div class="eyebrow">Galleria AI${m.engine && ENGINES[m.engine] ? ' · ' + ENGINES[m.engine].label : ''}</div>
         ${m.text ? `<p style="white-space:pre-wrap">${esc(m.text)}</p>` : ''}
         ${(m.proposals||[]).map((pr,i) => `<div class="ai-prop"><div class="item-main">
            <div class="item-title">${esc(propTitle(pr))}</div>
            <div class="item-detail">${esc(propDetail(pr))}</div>
            <span class="tag gold">${pr.azione === 'modifica' ? 'Correzione · ' : ''}${esc(MODULES[pr.tabella] ? MODULES[pr.tabella].title : pr.tabella)}</span></div>
            <div class="ai-prop-act">${pr.done ? '<span class="tag sage">Salvato</span>' : pr.skipped ? '<span class="tag">Scartato</span>' :
            `<button class="btn small" data-ai-ok="${m.id}:${i}">Conferma</button>
             <button class="icon-btn" data-ai-no="${m.id}:${i}">Scarta</button>`}</div></div>`).join('')}
       </div>`).join('');
}
// pallina dell'IA: sempre a portata, su ogni pagina
function aiDrawerHtml(){
  if (!(isStaff() && can('ai'))) return '';
  const eng = aiServer ? 'claude' : AI_ENGINE(), both = !aiServer && eng === 'entrambi';
  const hasKey = aiServer || (both ? !!(AI_KEY('claude') && AI_KEY('chatgpt')) : !!AI_KEY(eng));
  const fab = view === 'ai' ? '' : `<button class="ai-fab ${aiOpen ? 'open' : ''} ${aiBusy ? 'busy' : ''}" id="ai-fab" aria-label="${aiOpen ? 'Chiudi' : 'Apri'} Galleria AI">${aiOpen ? '×' : ic('sparkle', 22)}</button>`;
  if (!aiOpen || view === 'ai') return fab;
  return fab + `<div class="ai-drawer" role="dialog" aria-label="Galleria AI">
    <div class="ai-dhead"><div><div class="eyebrow">Galleria AI</div><span class="ai-dsub">${aiServer ? 'Nel gestionale · stessa conversazione su ogni dispositivo' : (both ? 'Claude e ChatGPT' : (ENGINES[eng]||{}).label || '')} · nulla si salva senza conferma</span></div>
      <div style="display:flex;gap:6px">${aiLog.length ? '<button class="icon-btn" data-ai-nuova title="Nuova conversazione">Nuova</button>' : ''}<button class="icon-btn" data-go="ai" title="Apri a pagina intera">⤢</button></div></div>
    ${!hasKey ? `<div class="ai-dbody"><p class="item-detail">Per usare l'assistente serve la chiave del motore scelto.</p><button class="btn small" data-go="ai">Collega</button></div>` : `
    <form id="ai-form-d" class="ai-dform">
      <textarea class="field" id="ai-input-d" rows="2" placeholder="Chiedi o detta: un cliente, una visita, una scadenza, una domanda sui dati...">${esc(aiPrefill)}</textarea>
      <button class="btn" type="submit" ${aiBusy ? 'disabled' : ''}>${aiBusy ? '...' : 'Invia'}</button>
    </form>
    <div class="ai-dbody">${aiLog.length ? aiLogHtml(aiLog.slice(0, 8)) : `<p class="item-detail">Scrivi come parleresti a una collega: "Ho visto oggi i Rossi per un bilocale Veridia, richiamali giovedì".</p>`}</div>`}
  </div>`;
}
const propTitle = pr => pr.azione === 'modifica' ? 'Modifica: ' + (pr.riferimento || (pr.dati && (pr.dati.nome || pr.dati.titolo)) || 'elemento esistente') : (pr.dati && (pr.dati.nome || pr.dati.titolo) || 'Nuovo elemento');
function propDetail(pr){
  const d = pr.dati || {};
  return Object.entries(d).filter(([k,v]) => v && !['nome','titolo'].includes(k)).map(([k,v]) => `${k}: ${v}`).join(' · ').slice(0, 180);
}
function aiDigest(){
  const u = cache.units||[], c = cache.clients||[], t = (cache.tasks||[]).filter(x=>x.stato!=='Completata');
  const ev = (cache.events||[]).filter(x=>new Date(x.inizio)>new Date());
  return `Progetti: ${projects.map(p=>`${p.nome} [id ${p.id}]`).join('; ')}.
Unità: ${u.length} totali (${u.filter(x=>x.stato==='Disponibile').length} disponibili, ${u.filter(x=>x.stato==='Venduta').length} vendute). Clienti: ${c.length}. Attività aperte: ${t.slice(0,12).map(x=>x.titolo).join(' | ')}. Prossimi eventi: ${ev.slice(0,6).map(x=>`${x.titolo} ${fmtDate(x.inizio)}`).join(' | ')}.
Scadenze aperte: ${(cache.deadlines||[]).filter(x=>x.stato==='Aperta').slice(0,12).map(x=>`${x.titolo} (${x.tipo}, ${x.scadenza})`).join(' | ') || 'nessuna registrata'}.`;
}
async function aiSend(text){
  if (aiServer === null) await aiCarica();
  if (aiServer){
    aiBusy = true; aiLog.unshift({role:'user', id:'in-invio', text}); render();
    try{
      const r = await fetch(CFG.SUPABASE_URL + '/functions/v1/ia', {method:'POST',
        headers:{'content-type':'application/json', authorization:'Bearer ' + session.access_token, apikey: CFG.SUPABASE_ANON_KEY},
        body: JSON.stringify({testo: text})});
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.errore) throw new Error(j.errore || ('errore ' + r.status));
      await aiCarica();
    }catch(e){
      aiLog.unshift({role:'ai', id:'err' + Date.now(), text:'Richiesta non riuscita: ' + e.message, proposals:[]});
    }
    aiBusy = false; aiPrefill = ''; render(); return;
  }
  aiBusy = true; aiLog.unshift({role:'user', text}); aiSalva(); render();
  try{
    const sys = `Sei Galleria AI, l'assistente del gestionale di Galleria Immobiliare (Olbia). Rispondi SEMPRE in italiano, in modo asciutto.
Se il messaggio contiene informazioni da registrare (clienti, unità, trattative, attività, appuntamenti/visite/riunioni, agenzie, fornitori), usa lo strumento proponi_registrazioni: l'utente confermerà a mano.
Campi per tabella: deadlines(titolo, tipo[Contratto tecnico|Pagamento|Bolletta|Fattura|Adempimento|Altro], scadenza AAAA-MM-GG, importo, controparte, project_id, ricorrenza[Nessuna|Mensile|Bimestrale|Trimestrale|Semestrale|Annuale], note) · clients(nome, email, telefono, provenienza, stato[Nuovo|In contatto|In trattativa|Cliente|Chiuso], project_id, note) · units(nome, project_id OBBLIGATORIO, piano, tipologia, mq, prezzo, stato[Da verificare|Disponibile|Opzionata|Riservata|Venduta|Non in vendita], note) · deals(client_nome, unit_nome, stato[Proposta|Opzione|Preliminare|Rogito|Sfumata], importo, note) · tasks(titolo, project_id, scadenza AAAA-MM-GG, stato[Da fare|In corso|Completata], note) · events(titolo, tipo[Appuntamento|Visita|Riunione], inizio ISO8601, fine, luogo, project_id, note, verbale) · agencies(nome, referente, email, telefono, note) · suppliers(nome, categoria, referente, email, telefono, note).
Per project_id usa SOLO gli id elencati nel contesto. Date/ora in ISO con fuso Europe/Rome. Oggi è ${new Date().toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}.
Se è una domanda sui dati, rispondi col testo usando il contesto.
Tieni conto di tutta la conversazione precedente: riferimenti come "lui", "quella", "come prima", "spostala a giovedì" si riferiscono a quanto detto nei messaggi precedenti. Non riproporre registrazioni già salvate.`;
    const schema = {type:'object', properties:{records:{type:'array', items:{type:'object', properties:{tabella:{type:'string'}, dati:{type:'object'}}, required:['tabella','dati']}}}, required:['records']};
    const userMsg = `${text}\n\n[Contesto]\n${aiDigest()}`;
    const engines = AI_ENGINE() === 'entrambi' ? ['chatgpt','claude'] : [AI_ENGINE()];
    for (const ENG of engines){
    const texts = [], proposals = [];
    const addRecs = recs => { for (const r of (recs || [])) if (r && MODULES[r.tabella]) proposals.push({tabella:r.tabella, dati:r.dati || {}}); };
    try{
    if (ENG === 'chatgpt'){
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method:'POST',
        headers:{'content-type':'application/json','authorization':'Bearer ' + AI_KEY(ENG)},
        body: JSON.stringify({model: ENGINES[ENG].model, max_tokens: 1500,
          messages:[{role:'system', content: sys}, ...aiStorico(ENG), {role:'user', content: userMsg}],
          tools:[{type:'function', function:{name:'proponi_registrazioni', description:'Proponi record da salvare nel gestionale; l\'utente conferma a mano.', parameters: schema}}]})
      });
      if (!res.ok) throw new Error(res.status === 401 ? 'Chiave API non valida.' : `Errore ${res.status}: ${(await res.text()).slice(0,160)}`);
      const out = await res.json();
      const msg = out.choices?.[0]?.message || {};
      if (msg.content) texts.push(msg.content);
      for (const tc of (msg.tool_calls || [])){
        if (tc.function?.name === 'proponi_registrazioni'){
          try{ addRecs(JSON.parse(tc.function.arguments || '{}').records); }catch{}
        }
      }
    } else {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method:'POST',
        headers:{'content-type':'application/json','x-api-key':AI_KEY(ENG),'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
        body: JSON.stringify({model: ENGINES[ENG].model, max_tokens: 1500, system: sys,
          messages:[...aiStorico(ENG), {role:'user', content: userMsg}],
          tools:[{name:'proponi_registrazioni', description:'Proponi record da salvare nel gestionale; l\'utente conferma a mano.', input_schema: schema}]})
      });
      if (!res.ok) throw new Error(res.status === 401 ? 'Chiave API non valida.' : `Errore ${res.status}: ${(await res.text()).slice(0,160)}`);
      const out = await res.json();
      for (const b of out.content || []){
        if (b.type === 'text') texts.push(b.text);
        if (b.type === 'tool_use' && b.name === 'proponi_registrazioni') addRecs(b.input.records);
      }
    }
    aiLog.unshift({role:'ai', id: String(Date.now()) + ENG, engine: ENG, text: texts.join('\n').trim() || (proposals.length ? 'Ecco cosa ho preparato: conferma quello che vuoi salvare.' : 'Non ho trovato nulla da proporre.'), proposals});
    render();
    }catch(e){
      aiLog.unshift({role:'ai', id: String(Date.now()) + ENG, engine: ENG, text: 'Richiesta non riuscita: ' + e.message, proposals:[]});
      render();
    }
    }
  } catch(e){
    aiLog.unshift({role:'ai', id: String(Date.now()), text: 'Non sono riuscita a completare la richiesta: ' + e.message, proposals:[]});
  }
  aiBusy = false; aiPrefill = ''; aiSalva(); render();
}
async function aiConfirm(msgId, idx){
  const m = aiLog.find(x => x.id === msgId); if (!m) return;
  const pr = m.proposals[idx]; if (!pr || pr.done) return;
  const d = {...pr.dati};
  // risolvi riferimenti per nome
  if (d.project_id && !/^[0-9a-f-]{36}$/.test(String(d.project_id))){
    const p = projects.find(p => p.nome.toLowerCase().includes(String(d.project_id).toLowerCase()));
    d.project_id = p ? p.id : null;
  }
  if (pr.tabella === 'deals'){
    if (d.client_nome){ const c = (cache.clients||[]).find(c => c.nome.toLowerCase() === String(d.client_nome).toLowerCase()); d.client_id = c ? c.id : null; delete d.client_nome; }
    if (d.unit_nome){ const u = (cache.units||[]).find(u => u.nome.toLowerCase() === String(d.unit_nome).toLowerCase()); d.unit_id = u ? u.id : null; delete d.unit_nome; }
  }
  if (d.inizio) d.inizio = new Date(d.inizio).toISOString();
  if (d.fine) d.fine = new Date(d.fine).toISOString();
  if (pr.azione === 'modifica'){
    if (!pr.id) return toast('Manca il riferimento al record da correggere.', 1);
    const {data: agg, error} = await sb.from(pr.tabella).update(d).eq('id', pr.id).select('id');
    if (error) return toast('Correzione non riuscita: ' + error.message, 1);
    if (!agg || !agg.length) return toast('Record non trovato o non modificabile.', 1);
  } else {
    const {error} = await sb.from(pr.tabella).insert(d);
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 1);
  }
  delete cache[pr.tabella]; pr.done = true; aiSalva(); aiAggiornaProposte(m); toast('Salvato'); render();
}

/* ---------- Videosorveglianza ---------- */
async function viewCams(){
  let evs = [];
  const {data, error} = await sb.from('cam_events').select('*').order('ts', {ascending:false}).limit(50);
  if (!error) evs = data || [];
  return headrow('Videosorveglianza', 'Eventi e monitoraggio AI dei cantieri.')
  + `<div class="notice" style="margin-bottom:16px"><b>Gateway video non ancora collegato.</b> Diretta, registrazioni e conteggio accessi richiedono l'installazione di un piccolo gateway in cantiere (mini-PC collegato alle telecamere). Il pacchetto software è pronto: quando decidi, organizziamo l'installazione e questa sezione si popola da sola.</div>
  ${evs.length ? `<div class="section-title"><div class="eyebrow">Eventi recenti</div></div>
    <div class="list">${evs.map(e => `<div class="item"><div class="item-main">
      <div class="item-title">${esc(e.tipo || 'Evento')} · ${esc(e.camera)}</div>
      <div class="item-detail">${esc(e.descrizione)} · ${fmtDate(e.ts)} ${fmtTime(e.ts)} · ${esc(projName(e.project_id))}</div></div></div>`).join('')}</div>`
    : `<div class="empty">Nessun evento registrato: il flusso si attiva con il gateway in cantiere.</div>`}
  <p class="footnote">Architettura prevista: telecamere → gateway (MediaMTX + motore di visione) → eventi in questo database. Privacy: nessun riconoscimento facciale; conteggi aggregati di mezzi e consegne.</p>`;
}

/* ---------- Registro: report delle 18:30 e operazioni in diretta ---------- */
const REG_TAB = {projects:'Progetti', units:'Unità', clients:'Clienti', deals:'Trattative', tasks:'Attività', events:'Agenda',
  deadlines:'Scadenzario', agencies:'Agenzie', suppliers:'Fornitori', incarichi:'Incarichi', avanzamenti:'Avanzamento lavori', documents:'Documenti'};
const REG_VERBO = {insert:'ha creato', update:'ha modificato', delete:'ha eliminato'};
let regGiorno = '';
function regDettaglio(o){
  if (o.azione !== 'update' || !o.modifiche) return '';
  return Object.entries(o.modifiche).slice(0, 4).map(([k, v]) => {
    const f = x => x === null || x === undefined || x === '' ? 'vuoto' : String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 40);
    return `${k}: ${f(v && v.prima)} → ${f(v && v.dopo)}`;
  }).join(' · ');
}
async function viewReport(){
  const oggiS = new Date().toLocaleDateString('sv-SE', {timeZone:'Europe/Rome'});
  if (!regGiorno) regGiorno = oggiS;
  const da = new Date(regGiorno + 'T00:00:00'); const a = new Date(da.getTime() + 864e5);
  const [ops, reps, ppl] = await Promise.all([
    sb.from('registro_operazioni').select('*').gte('ts', da.toISOString()).lt('ts', a.toISOString()).order('ts', {ascending:false}).limit(500),
    sb.from('report_giornalieri').select('*').order('data', {ascending:false}).limit(14),
    sb.from('profiles').select('id,nome,email'),
  ]);
  if (ops.error) return headrow('Registro', 'Tutte le operazioni del gestionale.')
    + `<div class="notice">Il registro non è ancora attivo: manca un Run in Supabase (file registro-report.sql).</div>`;
  const chi = id => { const p = (ppl.data||[]).find(x => x.id === id); return p ? (p.nome || p.email) : 'Sistema'; };
  const lista = ops.data || [];
  const rep = (reps.data || []).find(r => r.data === regGiorno);
  const etich = new Date(regGiorno + 'T12:00:00').toLocaleDateString('it-IT', {weekday:'long', day:'numeric', month:'long'});
  const giorni = [...new Set([oggiS, ...(reps.data||[]).map(r => r.data)])].slice(0, 10);
  return headrow('Registro', 'Ogni operazione fatta nel gestionale, da chiunque. Il report arriva ogni sera alle 18:30.')
  + `<div class="tabs">${giorni.map(g => `<button class="tab ${g === regGiorno ? 'active' : ''}" data-regday="${g}">${g === oggiS ? 'Oggi' : new Date(g + 'T12:00:00').toLocaleDateString('it-IT', {day:'numeric', month:'long'})}</button>`).join('')}</div>`
  + (rep ? `<div class="panel" style="border-left:3px solid var(--gold)"><div class="eyebrow">Report delle 18:30</div>
      <h3 style="margin:6px 0 4px">${esc(rep.titolo)}</h3><p style="margin:0;white-space:pre-wrap;color:var(--ink2)">${esc(rep.testo)}</p></div>`
    : regGiorno === oggiS ? `<p class="footnote" style="margin:0 0 12px">Il report di oggi arriva alle 18:30. Qui sotto le operazioni in diretta.</p>` : '')
  + `<div class="day-head" style="text-transform:capitalize">${esc(etich)} · ${lista.length} operazioni</div>`
  + (lista.length ? `<div class="list">${lista.map(o => `<div class="item"><div class="item-main">
      <div class="item-title">${esc(chi(o.user_id))} ${REG_VERBO[o.azione] || o.azione} ${o.titolo ? `«${esc(o.titolo)}»` : ''}</div>
      <div class="item-detail">${new Date(o.ts).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'})} · ${esc(REG_TAB[o.tabella] || o.tabella)}${regDettaglio(o) ? ' · ' + esc(regDettaglio(o)) : ''}</div>
    </div></div>`).join('')}</div>`
    : `<div class="empty">Nessuna operazione registrata in questo giorno.</div>`);
}

/* ---------- Vista "Altro" (menu completo, mobile) ---------- */
async function viewMore(){
  const items = navItems().filter(([k]) => !k.startsWith('_sep'));
  if (isStaff() && can('ai')) items.splice(items.length - 1, 0, ['ai','Galleria AI','sparkle']);
  return headrow('Workspace', 'Tutte le aree del gestionale.')
  + `<div class="grid2">${items.map(([k, label, icon]) => `
      <button class="project" data-go2="${k}"><div class="project-body" style="flex-direction:row;align-items:center;gap:12px">
        <span style="color:var(--gold-ink);display:inline-flex">${ic(icon, 20)}</span>
        <h3 style="font-size:18px">${esc(label)}</h3>
        <span style="margin-left:auto;color:var(--mute)">→</span>
      </div></button>`).join('')}</div>`;
}

/* ---------- Render principale ---------- */
function render(){
  const titles = {home:'Home', projects:'Progetti', documents:'Documenti', admin:'Amministrazione', more:'Workspace', project:'Progetto', ai:'Galleria AI', cams:'Videosorveglianza', chat:'Messaggi', posta:'Posta', report:'Registro'};
  const VIEWS = {home, projects:viewProjects, documents:viewDocuments, admin:viewAdmin, more:viewMore, project:viewProject, ai:viewAI, cams:viewCams, chat:viewChat, posta:viewPosta, report:viewReport};
  const body = VIEWS[view] ? VIEWS[view] : () => viewCollection(view);
  const openTasksN = (cache.tasks||[]).filter(x => x.stato !== 'Completata' && x.scadenza && x.scadenza < new Date().toISOString().slice(0,10)).length
    + (cache.deadlines||[]).filter(dlLate).length;
  if (openTasksN > 0 && !window.__gosNotified && LS('gos-notify') &&
      typeof Notification !== 'undefined' && Notification.permission === 'granted'){
    window.__gosNotified = true;
    try{ new Notification('Galleria OS', {body: `${openTasksN} tra scadenze e attività in ritardo`, icon: 'assets/icon.png'}); }catch{}
  }
  document.getElementById('app').innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><img src="assets/logo.png" alt="Galleria Immobiliare"></div>
      ${navItems().map(([k, label, icon]) =>
        `<button class="nav-btn ${view===k || (k==='projects'&&view==='project') ?'active':''}" data-go="${k}">${ic(icon)}${label}</button>`).join('')}
      ${isStaff() && can('ai') ? `<button class="nav-ai ${view==='ai'?'active':''}" data-go="ai"><span class="nav-ai-ic">${ic('sparkle',15)}</span>Galleria AI</button>` : ''}
      <div class="marble-arc" aria-hidden="true"></div>
    </aside>
    <main class="main">
      <div class="utility">
        <button class="util-btn" id="u-search" aria-label="Cerca">${ic('search',17)}</button>
        <button class="util-btn" id="u-bell" aria-label="Attività in scadenza">${ic('bell',17)}${openTasksN ? `<span class="util-badge">${openTasksN}</span>` : ''}</button>
        <button class="avatar" id="u-avatar" aria-label="Amministrazione">${esc((profile.nome||profile.email||'G')[0].toUpperCase())}</button>
      </div>
      <header class="top"><img src="assets/mark.png" alt=""><div class="top-label">${esc(titles[view] || (MODULES[view]||{}).title || 'Galleria OS')}</div><span class="top-ver">agg. ${APP_AGGIORNATO}</span></header>
      <div class="content" id="content">Caricamento...</div>
    </main>
  </div>
  <nav class="bottom">
    ${[['home','Home','home'],['units','Unità','building'],['clients','Clienti','users'],[isStaff()?'tasks':'deals', isStaff()?'Attività':'Trattative', isStaff()?'check':'briefcase'],['more','Altro','more']]
      .map(([k,s,i]) => `<button data-go="${k}" class="${view===k?'active':''}">${ic(i)}${s}</button>`).join('')}
  </nav>
  ${aiDrawerHtml()}
  ${modal ? modalHtml() : ''}`;
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { if (b.dataset.go === 'ai') aiOpen = false; go(b.dataset.go); });
  document.querySelectorAll('[data-ai-nuova]').forEach(b => b.onclick = aiNuova);
  const fab = $('ai-fab'); if (fab) fab.onclick = () => { aiOpen = !aiOpen; if (aiOpen) aiCarica().then(() => { if (aiOpen) render(); }); render(); if (aiOpen){ const t = $('ai-input-d'); if (t) t.focus(); } };
  const afd = $('ai-form-d'); if (afd){
    const ta = $('ai-input-d');
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); afd.requestSubmit(); } };
    afd.onsubmit = e => { e.preventDefault(); const t = ta.value.trim(); if (!t || aiBusy) return; aiPrefill = ''; aiSend(t); };
  }
  const us = $('u-search'); if (us) us.onclick = async () => {
    const t = ['units','clients','deals','agencies','suppliers','tasks','events'].filter(x => isStaff() || ['units','clients','deals'].includes(x));
    await Promise.all(t.map(x => fetchTable(x)));
    modal = {type:'search'}; render();
    const si = $('global-search'); if (si) si.focus();
  };
  const ub = $('u-bell'); if (ub) ub.onclick = () => go(isStaff() ? 'tasks' : 'deals');
  const ua = $('u-avatar'); if (ua) ua.onclick = () => go('admin');
  bindModal();
  body().then(html => { const c = $('content'); if (c){ c.innerHTML = html; bindContent(); } });
}
function go(k){ view=k; search=''; modal=null; if (!MODULES[k]) filterProject='all'; render(); window.scrollTo(0,0); }

/* ---------- Viste ---------- */
async function home(){
  const wants = isStaff() ? ['units','clients','tasks','deals','events','deadlines'] : ['units','clients','deals'];
  await Promise.all(wants.map(t => fetchTable(t)));
  const tasks = cache.tasks||[], events = cache.events||[], dls = cache.deadlines||[];
  const now = new Date();
  const saluto = now.getHours() < 12 ? 'Buongiorno' : now.getHours() < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const nome = (profile.nome || '').trim().split(' ')[0] || 'benvenuta';
  const hp = projects.length ? projects[heroIdx % projects.length] : null;
  const himg = hp ? projImg(hp.nome) : null;
  const oggi = now.toDateString();
  const todays = events.filter(x => new Date(x.inizio).toDateString() === oggi)
    .sort((a,b) => a.inizio.localeCompare(b.inizio));
  const open = tasks.filter(x => x.stato !== 'Completata')
    .sort((a,b) => (a.scadenza||'9999').localeCompare(b.scadenza||'9999'));
  const isLate = x => x.scadenza && x.scadenza < now.toISOString().slice(0,10);
  const evLate = x => new Date(x.inizio) < now;
  return `
  <div class="date-line">${now.toLocaleDateString('it-IT',{weekday:'long', day:'numeric', month:'long'})}</div>
  <div class="greet-row">
    <div><h1 class="greet">${saluto}, ${esc(nome)}.</h1><div class="gold-rule"></div></div>
    <div class="payoff">Vestire lo Spazio,<br>per abitare nel Tempo.</div>
  </div>
  ${hp ? `<div class="feature">
    <div class="feature-img" data-proj="${hp.id}" role="button" tabindex="0">${himg ? `<img ${himg} alt="${esc(hp.nome)}">` : ''}</div>
    <div class="feature-side">
      <div><div class="eyebrow">Progetto in evidenza</div>
        <h2>${esc(hp.nome)}</h2>
        <div class="feature-sub">${esc(hp.indirizzo || hp.descrizione || '')}</div></div>
      <div class="feature-foot">
        <div class="dots">${projects.map((p,i) => `<button class="dot ${i === heroIdx % projects.length ? 'on' : ''}" data-hero="${i}" aria-label="${esc(p.nome)}"></button>`).join('')}</div>
        <button class="feature-arrow" data-proj="${hp.id}" aria-label="Apri ${esc(hp.nome)}">→</button>
      </div>
    </div>
  </div>` : ''}
  <div class="trio">
    <div class="mini">
      <div class="mini-head">${ic('calendar',17)}<h3>Agenda di oggi</h3><button class="mini-arrow" data-go2="${isStaff()?'events':'deals'}">→</button></div>
      ${todays.length ? todays.map(x => `<div class="mini-row">
          <span class="mini-meta ${evLate(x)?'late':''}">${evLate(x)?'<span class="late-dot"></span>Passato':fmtTime(x.inizio)}</span>
          <span class="mini-text">${esc(x.titolo)}</span></div>`).join('')
        : `<div class="mini-empty">Nessun impegno in agenda oggi.</div>`}
      ${dls.filter(dlLate).slice(0,3).map(x => `<div class="mini-row" data-go2="events" role="button" style="cursor:pointer">
          <span class="mini-meta late"><span class="late-dot"></span>Scaduta</span>
          <span class="mini-text late">${esc(x.titolo)}</span></div>`).join('')}
      ${dls.filter(x => x.stato === 'Aperta' && !dlLate(x) && x.scadenza <= new Date(Date.now() + 7*864e5).toISOString().slice(0,10)).slice(0,3).map(x => `<div class="mini-row" data-go2="events" role="button" style="cursor:pointer">
          <span class="mini-meta">${fmtDate(x.scadenza)}</span>
          <span class="mini-text">${esc(x.titolo)}</span></div>`).join('')}
      ${(() => { const late = open.filter(isLate).slice(0,2); return (!todays.length && late.length) ? late.map(x => `<div class="mini-row">
          <span class="mini-meta late"><span class="late-dot"></span>Scaduta</span>
          <span class="mini-text late">${esc(x.titolo)}</span></div>`).join('') : ''; })()}
    </div>
    ${isStaff() ? `<div class="mini">
      <div class="mini-head">${ic('check',17)}<h3>Attività</h3><button class="mini-arrow" data-go2="tasks">→</button></div>
      ${open.length ? open.slice(0,5).map(x => `<div class="mini-row">
          <button class="checkbox" data-toggle="${x.id}" aria-label="Completa"></button>
          <span class="mini-text ${isLate(x)?'late':''}">${esc(x.titolo)}</span></div>`).join('')
        : `<div class="mini-empty">Tutte le attività sono completate.</div>`}
    </div>` : ''}
    <div class="mini">
      <div class="mini-head">${ic('building2',17)}<h3>Progetti</h3><button class="mini-arrow" data-go2="projects">→</button></div>
      ${projects.map(p => { const im = projImg(p.nome); return `<div class="mini-row proj" data-proj="${p.id}" role="button" tabindex="0">
        ${im ? `<img class="mini-thumb" ${im} alt="">` : `<span class="mini-thumb"></span>`}
        <span><span class="mini-text" style="display:block">${esc(p.nome)}</span>
        <span class="mini-sub">${esc(p.stato || '')}</span></span></div>`; }).join('')}
    </div>
  </div>
  ${isStaff() && can('ai') ? `<form id="quick-ai" class="quickbar" style="margin-top:26px">
    <span style="color:var(--gold-ink);display:inline-flex;flex:none">${ic('sparkle',18)}</span>
    <input class="field" id="quick-ai-input" placeholder="Scrivi e Galleria smista: clienti, visite, attività, domande sui dati...">
    <button class="btn small" type="submit">Invia</button>
  </form>` : ''}`;
}

/* ---------- Google (Posta e Drive) ---------- */
let gToken = null, gTokenExp = 0, gisReady = null;
const G_SCOPES = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/drive.readonly';
function loadGIS(){
  if (gisReady) return gisReady;
  gisReady = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = res; s.onerror = () => rej(new Error('Impossibile caricare il modulo Google'));
    document.head.appendChild(s);
  });
  return gisReady;
}
async function googleToken(){
  if (gToken && Date.now() < gTokenExp - 60000) return gToken;
  await loadGIS();
  return new Promise((res, rej) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: CFG.GOOGLE_CLIENT_ID,
      scope: G_SCOPES,
      callback: t => {
        if (t.error) return rej(new Error(t.error_description || t.error));
        gToken = t.access_token; gTokenExp = Date.now() + (t.expires_in || 3600) * 1000;
        res(gToken);
      },
    });
    tc.requestAccessToken({prompt: gToken ? '' : 'consent'});
  });
}
const gFetch = async (url) => {
  const tok = await googleToken();
  const r = await fetch(url, {headers:{Authorization:'Bearer ' + tok}});
  if (!r.ok) throw new Error('Google: errore ' + r.status);
  return r.json();
};
let mailCache = null, mailFilter = 'inbox', driveQ = '', driveCache = null;
async function viewPosta(){
  if (!CFG.GOOGLE_CLIENT_ID) return headrow('Posta', 'La casella aziendale dentro il gestionale.')
    + `<div class="notice">Il collegamento a Google non è ancora configurato. Serve la verifica in due passaggi sull'account Google aziendale, poi la configurazione si completa in pochi minuti (ci pensa Claude).</div>`;
  if (!gToken) return headrow('Posta', 'La casella aziendale dentro il gestionale.')
    + `<div class="panel"><h3>Collega la casella Gmail</h3>
      <p class="item-detail" style="margin:4px 0 12px">L'accesso è in sola lettura e vale circa un'ora per dispositivo; Google chiederà conferma con una finestra.</p>
      <button class="btn" id="g-connect">Collega Google</button></div>`;
  if (!mailCache){
    try{
    const q = mailFilter === 'pagamenti' ? '&q=' + encodeURIComponent('label:PAGAMENTI-DA-FARE') : '&q=in:inbox';
    const list = await gFetch('https://gmail.googleapis.com/gmail/v1/users/me/threads?maxResults=15' + q);
    const threads = await Promise.all((list.threads || []).map(t =>
      gFetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${t.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`)));
    mailCache = threads.map(t => {
      const m = t.messages[t.messages.length - 1], H = {};
      for (const h of (m.payload.headers || [])) H[h.name] = h.value;
      return {id: t.id, da: (H.From || '').replace(/<.*>/, '').trim(), oggetto: H.Subject || '(senza oggetto)',
        quando: H.Date ? new Date(H.Date) : null, snippet: m.snippet || '', n: t.messages.length};
    });
    }catch(e){
      gToken = null;
      return headrow('Posta', 'La casella aziendale dentro il gestionale.')
      + `<div class="notice">Collegamento scaduto o non riuscito (${esc(e.message)}).</div>
         <div style="margin-top:12px"><button class="btn" id="g-connect">Ricollega Google</button></div>`;
    }
  }
  return headrow('Posta', 'La casella aziendale, in sola lettura. Per rispondere si apre Gmail.')
  + `<div class="tabs">
      <button class="tab ${mailFilter==='inbox'?'active':''}" data-mailf="inbox">In arrivo</button>
      <button class="tab ${mailFilter==='pagamenti'?'active':''}" data-mailf="pagamenti">Pagamenti da fare</button>
      <button class="tab" id="g-refresh">Aggiorna</button></div>
  ${mailCache.length ? `<div class="list">${mailCache.map(m => `<a class="item" style="text-decoration:none" href="https://mail.google.com/mail/u/0/#all/${m.id}" target="_blank" rel="noopener">
      <div class="item-main"><div class="item-title">${esc(m.oggetto)}</div>
      <div class="item-detail">${esc(m.da)}${m.n > 1 ? ` · ${m.n} messaggi` : ''} · ${m.quando ? fmtDate(m.quando) + ' ' + fmtTime(m.quando) : ''}</div>
      <div class="item-detail">${esc(m.snippet.slice(0,140))}</div></div></a>`).join('')}</div>`
    : `<div class="empty">Nessun messaggio ${mailFilter==='pagamenti' ? 'con etichetta PAGAMENTI DA FARE' : 'in arrivo'}.</div>`}`;
}
async function driveTab(){
  if (!CFG.GOOGLE_CLIENT_ID) return `<div class="notice">Il collegamento a Google Drive non è ancora configurato.</div>`;
  if (!gToken) return `<div class="panel"><h3>Collega Google Drive</h3>
    <p class="item-detail" style="margin:4px 0 12px">Accesso in sola lettura all'archivio aziendale su Drive.</p>
    <button class="btn" id="g-connect">Collega Google</button></div>`;
  if (!driveCache){
    try{
      const q = driveQ ? `name contains '${driveQ.replace(/'/g, "\\'")}' and trashed=false` : 'trashed=false';
      const out = await gFetch('https://www.googleapis.com/drive/v3/files?pageSize=20&orderBy=modifiedTime desc&fields=files(id,name,mimeType,webViewLink,modifiedTime)&q=' + encodeURIComponent(q));
      driveCache = out.files || [];
    }catch(e){
      gToken = null;
      return `<div class="notice">Collegamento scaduto o non riuscito (${esc(e.message)}).</div>
        <div style="margin-top:12px"><button class="btn" id="g-connect">Ricollega Google</button></div>`;
    }
  }
  return `<div class="filters"><input class="field" id="drive-q" placeholder="Cerca su Drive..." value="${esc(driveQ)}" style="max-width:320px"></div>
  ${driveCache.length ? `<div class="list">${driveCache.map(f => `<a class="item" style="text-decoration:none" href="${esc(f.webViewLink)}" target="_blank" rel="noopener">
    <div class="item-main"><div class="item-title">${esc(f.name)}</div>
    <div class="item-detail">${esc((f.mimeType||'').split('.').pop())} · ${fmtDate(f.modifiedTime)}</div></div></a>`).join('')}</div>`
  : `<div class="empty">Nessun file trovato.</div>`}
  <p class="footnote">I file si aprono su Google Drive; l'archivio ufficiale dei documenti del gestionale resta la sezione qui sopra.</p>`;
}

/* ---------- Messaggi (chat in tempo reale) ---------- */
async function viewChat(){
  const chans = isStaff()
    ? [['team','Team'], ...projects.map(p => [p.id, p.nome]), ['agenzie','Agenzie']]
    : [['agenzie','Galleria Immobiliare']];
  if (!chans.some(([k]) => k === chatChannel)) chatChannel = chans[0][0];
  const {data, error} = await sb.from('messages').select('*')
    .eq('canale', chatChannel).order('created_at', {ascending:false}).limit(100);
  if (error) return `<div class="notice">${esc(error.message)}</div>`;
  const msgs = (data || []).reverse();
  let lastDay = '';
  const rows = msgs.map(m => {
    const d = new Date(m.created_at).toLocaleDateString('it-IT', {weekday:'long', day:'numeric', month:'long'});
    const sep = d !== lastDay ? `<div class="chat-day">${esc(d)}</div>` : '';
    lastDay = d;
    const mine = m.autore === session.user.id;
    return sep + `<div class="msg ${mine ? 'mine' : ''}">
      <div class="msg-meta">${esc(mine ? 'Tu' : (m.autore_nome || 'Utente'))} · ${fmtTime(m.created_at)}</div>
      <div class="msg-bubble">${esc(m.testo)}</div></div>`;
  }).join('');
  return headrow('Messaggi', 'Chat interna in tempo reale. Le agenzie vedono solo il canale Agenzie.')
  + `<div class="tabs">${chans.map(([k,l]) => `<button class="tab ${chatChannel===k?'active':''}" data-chan="${k}">${esc(l)}</button>`).join('')}</div>
  <div class="chat" id="chat-scroll">${rows || '<div class="mini-empty">Nessun messaggio in questo canale. Scrivi il primo.</div>'}</div>
  <form id="chat-form" class="quickbar" style="margin-top:14px">
    <input class="field" id="chat-input" placeholder="Scrivi un messaggio..." autocomplete="off" maxlength="2000">
    <button class="btn small" type="submit">Invia</button>
  </form>`;
}

/* ---------- Amministrazione ---------- */
async function viewAdmin(){
  const tabs = [['impostazioni','Impostazioni']];
  if (isAdmin()) tabs.unshift(['accessi','Accessi']);
  if (!tabs.some(([k]) => k === adminTab)) adminTab = tabs[0][0];
  const inner = adminTab === 'accessi' ? await viewAccess() : await viewSettings();
  return headrow('Amministrazione', isAdmin() ? 'Accessi, profilo e impostazioni.' : 'Profilo e impostazioni.')
  + `<div class="tabs">${tabs.map(([k,l]) => `<button class="tab ${adminTab===k?'active':''}" data-atab="${k}">${l}</button>`).join('')}</div>`
  + inner;
}
const stat = (n, label) => `<div class="stat"><div class="num">${n}</div><div class="label">${label}</div></div>`;
const headrow = (t, s, a) => `<div class="headrow"><div><div class="eyebrow">Galleria Immobiliare · Workspace</div><h1>${esc(t)}</h1><div class="sub">${esc(s||'')}</div></div>${a||''}</div>`;
const PROJ_IMG = [
  [/water|gwp/i, 'modello-gwp'],
  [/veridia/i, 'modello-veridia'],
  [/macro/i, 'modello-exmacro'],
];
// le immagini dei progetti sono contenuti riservati: nel codice della pagina c'è solo il nome,
// l'immagine arriva dopo il login (vedi riempiRiservati)
const projImg = nome => { for (const [re, k] of PROJ_IMG) if (re.test(nome||'')) return window.GOS_RISERVATI[k] ? `src="${window.GOS_RISERVATI[k]}"` : `data-ris="${k}"`; return null; };
const projCard = p => { const img = projImg(p.nome); return `<button class="project" data-proj="${p.id}">
  ${img ? `<div class="project-img"><img ${img} alt="" loading="lazy"></div>` : ''}
  <div class="project-body"><div><h3>${esc(p.nome)}</h3><div class="sub">${esc(p.descrizione || (p.tipo==='residenziale'?'Gestione commerciale':'Progetto'))}${p.consegna?` · consegna ${esc(p.consegna)}`:''}</div></div>
  <div class="project-foot"><span>${(cache.units||[]).filter(u=>u.project_id===p.id).length} unità</span><span class="go">Apri →</span></div></div></button>`; };

async function viewProjects(){
  await fetchTable('units');
  return headrow('Residenze', 'Progetti residenziali e acquisizioni.', isStaff() ? `<button class="btn" id="add-proj">+ Nuovo progetto</button>` : '')
  + `<div class="projects">${projects.map(p => projCard(p)).join('')}</div>`;
}

async function viewCollection(k){
  const cfg = MODULES[k]; if (!cfg) { view='home'; return home(); }
  const rows = await fetchTable(cfg.table);
  if (['units','clients','tasks','events'].includes(k)) await fetchTable('projects');
  let list = rows.filter(x => {
    const txt = JSON.stringify(x).toLowerCase();
    const okS = !search || txt.includes(search.toLowerCase());
    const okP = filterProject === 'all' || x.project_id === filterProject ||
      (k === 'deals' && x.units && x.units.project_id === filterProject);
    return okS && okP;
  });
  const subs = {units:'Registro commerciale delle unità.', clients:'Archivio relazioni.', deals:'Dal primo contatto al rogito.',
    agencies:'Partner commerciali.', suppliers:'Imprese, tecnici e consulenti.', tasks:'Cose da fare, per progetto.', events:'Appuntamenti e riunioni.'};
  const hasProjFilter = ['units','clients','tasks','deals','events'].includes(k);
  let body;
  if (k === 'tasks') return viewAttivita(list);
  if (k === 'deadlines'){
    await fetchTable('suppliers');
    if (evFilter !== 'Tutti' && ['Contratto tecnico','Pagamento','Bolletta','Fattura','Adempimento','Altro'].includes(evFilter))
      list = list.filter(x => x.tipo === evFilter);
    const chips = ['Tutti','Contratto tecnico','Pagamento','Bolletta','Fattura','Adempimento'];
    const aperte = list.filter(x => x.stato === 'Aperta').sort((a,b) => a.scadenza.localeCompare(b.scadenza));
    const chiuse = list.filter(x => x.stato !== 'Aperta').slice(0, 20);
    body = `<div class="tabs" style="margin-bottom:14px">${chips.map(c => `<button class="tab ${evFilter===c?'active':''}" data-evf="${c}">${c === 'Contratto tecnico' ? 'Contratti tecnici' : c === 'Pagamento' ? 'Pagamenti' : c === 'Bolletta' ? 'Bollette' : c === 'Fattura' ? 'Fatture' : c === 'Adempimento' ? 'Adempimenti' : c}</button>`).join('')}</div>`
      + (aperte.length ? `<div class="list">${aperte.map(dlItem).join('')}</div>` : `<div class="empty">Nessuna scadenza aperta${evFilter !== 'Tutti' ? ' di questo tipo' : ''}. Aggiungila a mano o chiedi a Galleria AI.</div>`)
      + (chiuse.length ? `<div class="day-head">Chiuse di recente</div><div class="list">${chiuse.map(dlItem).join('')}</div>` : '');
    return headrow('Scadenzario', 'Termini da contratti, pagamenti, bollette e fatture - per cantiere.',
      `<button class="btn" data-add="deadlines">+ Aggiungi</button>`)
    + `<div class="filters">
        <input id="search" class="field" placeholder="Cerca..." value="${esc(search)}" aria-label="Cerca">
        <select class="field" id="pfilter" style="max-width:230px"><option value="all">Tutti i progetti</option>
        ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>
      </div>` + body;
  }
  if (k === 'events'){
    await Promise.all([fetchTable('deadlines'), fetchTable('suppliers'), fetchTable('tasks')]);
    const oggiS = giornoLocale(new Date());
    if (!calMese) calMese = oggiS.slice(0,7);
    if (!calGiorno) calGiorno = oggiS.startsWith(calMese) ? oggiS : calMese + '-01';
    const chips = ['Tutti','Appuntamento','Visita','Riunione','Scadenza','Attività'];
    const perGiorno = calVoci(list);
    const [cy, cm] = calMese.split('-').map(Number);
    const nGiorni = new Date(cy, cm, 0).getDate();
    const w0 = (new Date(cy, cm - 1, 1).getDay() + 6) % 7; // lunedì = 0
    const nomeMese = MESI[cm - 1] + ' ' + cy;
    let celle = '';
    for (let b = 0; b < w0; b++) celle += `<div class="cal-cell cal-fuori"></div>`;
    for (let d = 1; d <= nGiorni; d++){
      const ds = calMese + '-' + String(d).padStart(2,'0');
      const voci = perGiorno[ds] || [];
      const pills = voci.slice(0, 3).map(v => `<span class="cal-pill ${v.t} ${v.cls}">${v.ora ? v.ora + ' ' : ''}${esc(v.titolo)}</span>`).join('')
        + (voci.length > 3 ? `<span class="cal-more">+ ${voci.length - 3}</span>` : '');
      const tipi = [...new Set(voci.map(v => v.t + (v.cls === 'late' ? ' late' : '')))].slice(0, 3);
      const dots = voci.length ? `<span class="cal-dots">${tipi.map(t => `<i class="cal-dot ${t}"></i>`).join('')}${voci.length > 1 ? `<b>${voci.length}</b>` : ''}</span>` : '';
      celle += `<div class="cal-cell ${ds === oggiS ? 'cal-oggi' : ''} ${ds === calGiorno ? 'cal-sel' : ''} ${voci.length ? 'cal-pieno' : ''}" data-calday="${ds}" role="button" tabindex="0" aria-label="${esc(dataLunga(ds))}${voci.length ? ', ' + voci.length + ' voci' : ''}">
        <span class="cal-num">${d}</span>${pills}${dots}</div>`;
    }
    const inRitardo = (cache.deadlines||[]).filter(dlLate)
      .filter(x => filterProject === 'all' || x.project_id === filterProject)
      .sort((a,b) => a.scadenza.localeCompare(b.scadenza));
    const delGiorno = perGiorno[calGiorno] || [];
    const sync = await calStatoSync();
    body = `<div class="tabs" style="margin-bottom:14px">${chips.map(c => `<button class="tab ${evFilter===c?'active':''}" data-evf="${c}">${c === 'Tutti' ? 'Tutto' : c === 'Appuntamento' ? 'Appuntamenti' : c === 'Visita' ? 'Visite' : c === 'Riunione' ? 'Riunioni' : c === 'Scadenza' ? 'Scadenze' : 'Attività'}</button>`).join('')}</div>
      <div class="cal-head">
        <button class="icon-btn" data-calnav="-1" aria-label="Mese precedente">←</button>
        <h3 class="cal-mese">${esc(nomeMese)}</h3>
        <button class="icon-btn" data-calnav="1" aria-label="Mese successivo">→</button>
        <button class="btn ghost small" data-calnav="0">Oggi</button>
      </div>
      <div class="cal-sync ${sync.ok ? 'ok' : ''}">${esc(sync.testo)}</div>
      <div class="cal-dows">${['lun','mar','mer','gio','ven','sab','dom'].map(d2 => `<span>${d2}</span>`).join('')}</div>
      <div class="cal-grid">${celle}</div>
      <div class="cal-legenda"><span><i class="cal-dot ev"></i>Impegni</span><span><i class="cal-dot dl"></i>Scadenze</span><span><i class="cal-dot tk"></i>Attività</span><span><i class="cal-dot dl late"></i>In ritardo</span></div>
      <div class="day-head cal-dayhead"><span>${esc(dataLunga(calGiorno))}</span>
        <button class="btn small" data-add-giorno="${calGiorno}">+ Impegno</button></div>
      ${delGiorno.length ? `<div class="list">${delGiorno.map(calRiga).join('')}</div>` : `<div class="empty">Niente in programma questo giorno.</div>`}
      ${inRitardo.length ? `<div class="day-head" style="color:var(--danger)">Scadenze in ritardo</div><div class="list">${inRitardo.map(x => calRiga({t:'dl', cls:'late', x})).join('')}</div>` : ''}`;
    return headrow('Agenda', 'Impegni, scadenze e attività - un unico calendario, allineato con Google Calendar.',
      `<button class="btn" data-add-giorno="${calGiorno}">+ Impegno</button> <button class="btn secondary" data-add="deadlines">+ Scadenza</button>`)
    + `<div class="filters">
        <input id="search" class="field" placeholder="Cerca..." value="${esc(search)}" aria-label="Cerca">
        <select class="field" id="pfilter" style="max-width:230px"><option value="all">Tutti i progetti</option>
        ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>
      </div>` + body;
  }
  {
    body = list.length ? `<div class="list">${list.map(x => rowItem(k, x)).join('')}</div>`
      : `<div class="empty">Nessun elemento ${search?'corrispondente alla ricerca':'registrato'}.<br>Premi "Aggiungi" per iniziare.</div>`;
  }
  return headrow(cfg.title, subs[k]||'', canAdd(k) ? `<button class="btn" data-add="${k}">+ Aggiungi</button>` : '')
  + `<div class="filters">
      <input id="search" class="field" placeholder="Cerca..." value="${esc(search)}" aria-label="Cerca">
      ${hasProjFilter ? `<select class="field" id="pfilter" style="max-width:230px">
        <option value="all">Tutti i progetti</option>
        ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>` : ''}
    </div>` + body
  + (k==='units' && !isStaff() ? `<p class="footnote">Visualizzi le unità commercializzabili. Per informazioni su prezzi e condizioni contatta Galleria Immobiliare.</p>` : '');
}

/* ---------- Agenda: un solo tessuto di impegni, scadenze e attività ---------- */
const giornoLocale = d => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth()+1).padStart(2,'0') + '-' + String(x.getDate()).padStart(2,'0'); };
const dataLunga = ds => { const d = new Date(ds + 'T12:00:00'); const g = d.toLocaleDateString('it-IT', {weekday:'long'}); return g.charAt(0).toUpperCase() + g.slice(1) + ' ' + d.getDate() + ' ' + MESI[d.getMonth()] + ' ' + d.getFullYear(); };
const oraLocale = iso => { const d = new Date(iso); return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); };
function calVoci(evList){
  const okP = x => filterProject === 'all' || x.project_id === filterProject;
  const okS = x => !search || JSON.stringify(x).toLowerCase().includes(search.toLowerCase());
  const per = {}, add = (d, v) => (per[d] = per[d] || []).push(v);
  const f = evFilter;
  if (['Tutti','Appuntamento','Visita','Riunione'].includes(f))
    (evList || cache.events || []).filter(x => okP(x) && okS(x) && (f === 'Tutti' || (x.tipo || 'Appuntamento') === f)).forEach(x => {
      const d0 = giornoLocale(x.inizio), d1 = x.fine ? giornoLocale(x.fine) : d0;
      for (let d = new Date(d0 + 'T12:00:00'), i = 0; giornoLocale(d) <= d1 && i < 31; d.setDate(d.getDate() + 1), i++)
        add(giornoLocale(d), {t:'ev', cls:'', x, titolo:x.titolo, ora: x.tutto_giorno || giornoLocale(d) !== d0 ? '' : oraLocale(x.inizio), ord: x.tutto_giorno ? '00:00' : oraLocale(x.inizio)});
    });
  if (f === 'Tutti' || f === 'Scadenza')
    (cache.deadlines || []).filter(x => okP(x) && okS(x) && (x.stato === 'Aperta' || String(x.scadenza).slice(0,7) === calMese))
      .forEach(x => add(x.scadenza, {t:'dl', cls: dlLate(x) ? 'late' : x.stato !== 'Aperta' ? 'done' : '', x, titolo:x.titolo, ora:'', ord:'00:01'}));
  if (f === 'Tutti' || f === 'Attività')
    (cache.tasks || []).filter(x => x.scadenza && x.stato !== 'Completata' && okP(x) && okS(x))
      .forEach(x => add(String(x.scadenza).slice(0,10), {t:'tk', cls: String(x.scadenza).slice(0,10) < giornoLocale(new Date()) ? 'late' : '', x, titolo:x.titolo, ora:'', ord:'00:02'}));
  for (const d in per) per[d].sort((a,b) => a.ord.localeCompare(b.ord));
  return per;
}
function calRiga(v){
  const x = v.x;
  if (v.t === 'ev'){
    const quando = x.tutto_giorno ? 'Tutto il giorno' : oraLocale(x.inizio) + (x.fine ? ' - ' + oraLocale(x.fine) : '');
    return `<div class="item cal-riga" data-edit="${x.id}" data-edit-k="events" role="button" tabindex="0">
      <div class="cal-ora">${esc(quando)}</div><div class="item-main">
      <div class="item-title">${esc(x.titolo)}</div>
      <div class="item-detail">${[x.luogo, projName(x.project_id)].filter(Boolean).map(esc).join(' · ')}</div>
      ${x.note ? `<div class="cal-note">${esc(String(x.note).slice(0, 220))}</div>` : ''}
      <span class="tag">${esc(x.tipo || 'Appuntamento')}</span>${x.google_id ? '<span class="tag sage">Google Calendar</span>' : ''}</div></div>`;
  }
  if (v.t === 'dl') return `<div class="item cal-riga" data-edit="${x.id}" data-edit-k="deadlines" role="button" tabindex="0">
      <div class="cal-ora">${v.cls === 'late' ? 'Scaduta il<br>' + esc(fmtDate(x.scadenza)) : 'Scadenza'}</div><div class="item-main">
      <div class="item-title">${esc(x.titolo)}</div>
      <div class="item-detail">${[x.tipo, x.importo ? eur.format(x.importo) : '', projName(x.project_id)].filter(Boolean).map(esc).join(' · ')}</div>
      <span class="tag ${v.cls === 'late' ? 'danger' : v.cls === 'done' ? 'sage' : 'gold'}">${v.cls === 'late' ? 'In ritardo' : v.cls === 'done' ? esc(x.stato) : 'Aperta'}</span></div></div>`;
  return `<div class="item cal-riga" data-edit="${x.id}" data-edit-k="tasks" role="button" tabindex="0">
      <div class="cal-ora">Attività</div><div class="item-main">
      <div class="item-title">${esc(x.titolo)}</div>
      <div class="item-detail">${[x.stato, projName(x.project_id)].filter(Boolean).map(esc).join(' · ')}</div></div></div>`;
}
function apriNuovoImpegno(ds){
  const oggi = giornoLocale(new Date());
  let ora = '09:00';
  if (ds === oggi){ const d = new Date(); d.setMinutes(0); d.setHours(d.getHours() + 1); ora = oraLocale(d); }
  modal = {k:'events', id:null, proj: filterProject !== 'all' ? filterProject : null, preset:{inizio: ds + 'T' + ora, tipo:'Appuntamento'}};
  render();
}
// apertura diretta di una voce (dalle notifiche): ?apri=tabella:id oppure ?vista=...
const APRI_VISTA = {deadlines:'deadlines', events:'events', tasks:'tasks', clients:'clients', units:'units', deals:'deals', report:'report'};
async function apriDaLink(url){
  let q;
  try { q = new URL(url, location.href).searchParams; } catch { return; }
  const vista = q.get('vista'), apri = q.get('apri');
  if (apri && /^[a-z]+:[0-9a-f-]{36}$/.test(apri)){
    const [k, id] = apri.split(':');
    if (!MODULES[k]) return;
    if (APRI_VISTA[k]) go(APRI_VISTA[k]);
    await fetchTable(MODULES[k].table);
    for (const f of MODULES[k].fields) if (f.type === 'rel') await fetchTable(f.rel);
    if (!(cache[MODULES[k].table] || []).some(r => r.id === id)) return toast('Questa voce non esiste più.', 1);
    modal = {k, id}; render();
  } else if (vista && /^[a-z]+$/.test(vista)) go(vista);
  if (q.get('giorno')){ calGiorno = q.get('giorno'); calMese = calGiorno.slice(0,7); modal = {type:'giorno', d: calGiorno}; render(); }
}
let calSyncCache = null;
async function calStatoSync(){
  if (calSyncCache && Date.now() - calSyncCache.t < 60000) return calSyncCache.v;
  let v = {ok:false, testo:'Sincronizzazione con Google Calendar non ancora attiva.'};
  try {
    const {data} = await sb.from('gos_impostazioni').select('valore,aggiornato').eq('nome','calendario_sync').maybeSingle();
    if (data){
      const min = (Date.now() - new Date(data.aggiornato).getTime()) / 60000;
      v = min < 10 ? {ok:true, testo:`Allineato con Google Calendar - ultimo controllo alle ${oraLocale(data.aggiornato)}`}
                   : {ok:false, testo:`Google Calendar: ultimo allineamento ${dataLunga(giornoLocale(data.aggiornato))} alle ${oraLocale(data.aggiornato)} - controlla il sincronizzatore.`};
    }
  } catch {}
  calSyncCache = {t: Date.now(), v};
  return v;
}
// ---------- Attivita': raggruppate per cantiere, scadenze in evidenza ----------
const MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
function taskProj(x){
  // progetto dal campo; se manca, dal prefisso del titolo ("Ex Macro · ...")
  const m = /^\s*([^·]{2,40}?)\s*·\s*(.+)$/.exec(x.titolo || '');
  if (x.project_id){
    const nome = projName(x.project_id) || 'Senza cantiere';
    const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
    const ripete = m && (norm(nome).includes(norm(m[1])) || norm(m[1]).includes(norm(nome)));
    return { nome, titolo: ripete ? m[2] : x.titolo, key: x.project_id };
  }
  if (m){
    const p = projects.find(p => (p.nome || '').toLowerCase().includes(m[1].toLowerCase().trim()));
    return { nome: p ? p.nome : m[1].trim(), titolo: m[2], key: p ? p.id : 'tx:' + m[1].trim().toLowerCase() };
  }
  return { nome: 'Generali', titolo: x.titolo, key: 'gen' };
}
function taskScad(x){
  if (!x.scadenza) return null;
  const oggi = new Date(); oggi.setHours(0,0,0,0);
  const d = new Date(x.scadenza + 'T12:00:00'); d.setHours(0,0,0,0);
  const gg = Math.round((d - oggi) / 864e5);
  const testo = gg === 0 ? 'oggi' : gg === 1 ? 'domani' : gg === -1 ? 'ieri'
    : gg < 0 ? `${-gg} giorni fa` : gg <= 7 ? `tra ${gg} giorni` : `${d.getDate()} ${MESI[d.getMonth()]}`;
  return { gg, testo, cls: x.stato === 'Completata' ? '' : gg < 0 ? 'late' : gg <= 2 ? 'soon' : '' };
}
function taskRiga(x){
  const tp = taskProj(x), s = taskScad(x), fatta = x.stato === 'Completata';
  return `<div class="tk-row ${fatta ? 'tk-done' : ''}">
    <button class="tk-check" data-toggle="${x.id}" aria-label="${fatta ? 'Riapri' : 'Segna come fatta'}">${fatta ? '✓' : ''}</button>
    <div class="tk-body" data-edit="${x.id}" data-edit-k="tasks" role="button" tabindex="0">
      <div class="tk-title">${esc(tp.titolo)}</div>
      ${(x.stato === 'In corso' || s || x.note) ? `<div class="tk-meta">
        ${x.stato === 'In corso' ? '<span class="tk-flag">In corso</span>' : ''}
        ${s ? `<span class="tk-date ${s.cls}">${s.cls === 'late' ? 'scaduta ' : ''}${esc(s.testo)}</span>` : ''}
        ${x.note ? `<span class="tk-note">${esc(String(x.note).slice(0, 90))}</span>` : ''}
      </div>` : ''}
    </div>
    <button class="tk-del" data-del="${x.id}" data-del-k="tasks" aria-label="Elimina">×</button>
  </div>`;
}
function viewAttivita(list){
  const tutte = list;
  const aperte = tutte.filter(x => x.stato !== 'Completata');
  const late = aperte.filter(x => { const s = taskScad(x); return s && s.gg < 0; });
  const settimana = aperte.filter(x => { const s = taskScad(x); return s && s.gg >= 0 && s.gg <= 7; });
  const fatte = tutte.filter(x => x.stato === 'Completata');
  const mostra = taskVista === 'aperte' ? aperte : taskVista === 'completate' ? fatte : tutte;
  const ord = (a, b) => {
    const da = a.stato === 'Completata', db = b.stato === 'Completata';
    if (da !== db) return da ? 1 : -1;
    if (a.scadenza && b.scadenza) return a.scadenza.localeCompare(b.scadenza);
    if (a.scadenza) return -1; if (b.scadenza) return 1;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  };
  const gruppi = {};
  mostra.forEach(x => { const tp = taskProj(x); (gruppi[tp.key] = gruppi[tp.key] || { nome: tp.nome, voci: [] }).voci.push(x); });
  const totPer = {};
  tutte.forEach(x => { const k2 = taskProj(x).key; totPer[k2] = totPer[k2] || { tot: 0, fatte: 0 }; totPer[k2].tot++; if (x.stato === 'Completata') totPer[k2].fatte++; });
  const blocchi = Object.entries(gruppi)
    .sort((a, b) => b[1].voci.filter(x => { const s = taskScad(x); return s && s.gg < 0 && x.stato !== 'Completata'; }).length
                  - a[1].voci.filter(x => { const s = taskScad(x); return s && s.gg < 0 && x.stato !== 'Completata'; }).length
                  || a[1].nome.localeCompare(b[1].nome))
    .map(([key, g]) => {
      const t = totPer[key] || { tot: g.voci.length, fatte: 0 };
      const pct = t.tot ? Math.round(t.fatte / t.tot * 100) : 0;
      return `<section class="tk-group">
        <header class="tk-ghead">
          <h3>${esc(g.nome)}</h3>
          <span class="tk-gcount">${g.voci.length} ${taskVista === 'completate' ? 'completate' : 'da fare'}</span>
          <span class="tk-gbar" title="${t.fatte} su ${t.tot} completate"><i style="width:${pct}%"></i></span>
        </header>
        <div class="tk-list">${g.voci.sort(ord).map(taskRiga).join('')}</div>
      </section>`;
    }).join('');
  const chip = (id, label, n) => `<button class="tab ${taskVista === id ? 'active' : ''}" data-tkv="${id}">${label}<span class="tk-n">${n}</span></button>`;
  return headrow('Attività', 'Cosa c\'è da fare, cantiere per cantiere.', `<button class="btn" data-add="tasks">+ Aggiungi</button>`)
  + `<div class="tk-sum">
      <div><b>${aperte.length}</b><span>da fare</span></div>
      <div class="${late.length ? 'is-late' : ''}"><b>${late.length}</b><span>in ritardo</span></div>
      <div><b>${settimana.length}</b><span>entro 7 giorni</span></div>
      <div><b>${fatte.length}</b><span>completate</span></div>
    </div>
    <div class="filters">
      <input id="search" class="field" placeholder="Cerca..." value="${esc(search)}" aria-label="Cerca">
      <select class="field" id="pfilter" style="max-width:230px">
        <option value="all">Tutti i progetti</option>
        ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>
    </div>
    <div class="tabs tk-tabs">${chip('aperte', 'Da fare', aperte.length)}${chip('completate', 'Completate', fatte.length)}${chip('tutte', 'Tutte', tutte.length)}</div>
    ${blocchi || `<div class="empty">${taskVista === 'completate' ? 'Nessuna attività completata.' : 'Niente da fare: tutto in ordine.'}</div>`}`;
}

function canAdd(k){
  if (isStaff()) return true;
  return ['clients','deals'].includes(k); // le agenzie registrano i propri clienti e trattative
}

function rowItem(k, x){
  const bits = [];
  if (k === 'units') bits.push(projName(x.project_id), x.tipologia, x.piano && `piano ${x.piano}`, x.mq && `${x.mq} mq`);
  if (k === 'clients') bits.push(x.email, x.telefono, x.provenienza, projName(x.project_id));
  if (k === 'deals') bits.push(x.units?.nome && `Unità ${x.units.nome}`, x.agencies?.nome, x.importo && isStaff() && can('prezzi') && fmtPrice(x.importo));
  if (k === 'agencies' || k === 'suppliers') bits.push(x.categoria, x.referente, x.email, x.telefono);
  const title = k === 'deals' ? (x.clients?.nome || 'Trattativa') : (x.nome || x.titolo);
  const detail = bits.filter(Boolean).join(' · ');
  const price = (k === 'units' && x.prezzo && isStaff() && can('prezzi')) ? `<span class="price">${fmtPrice(x.prezzo)}</span>` : '';
  const tags = [x.stato && `<span class="tag ${STATI_TAG[x.stato]||''}">${esc(x.stato)}</span>`].filter(Boolean).join('');
  return `<div class="item"><div class="item-main">
    <div class="item-title">${esc(title)}</div>
    ${detail ? `<div class="item-detail">${esc(detail)}</div>` : ''}${tags}
  </div>${price}
  <div class="actions">${k === 'units' ? `<button class="icon-btn" data-open-unit="${x.id}">Scheda</button>` : ''}
  ${canEdit(k, x) ? `<button class="icon-btn" data-edit="${x.id}" data-edit-k="${k}">Modifica</button>
  <button class="icon-btn danger" data-del="${x.id}" data-del-k="${k}" aria-label="Elimina">×</button>` : ''}</div></div>`;
}
const canEdit = (k, x) => isStaff() || (['clients','deals'].includes(k) && x.created_by === session.user.id);
const taskItem = x => `<div class="item"><div class="item-main">
  <div class="item-title">${esc(x.titolo)}</div>
  <div class="item-detail">${[projName(x.project_id), x.scadenza && `scadenza ${fmtDate(x.scadenza)}`].filter(Boolean).join(' · ')}</div>
  ${x.stato ? `<span class="tag ${STATI_TAG[x.stato]||''}">${esc(x.stato)}</span>` : ''}</div>
  <div class="actions"><button class="icon-btn" data-toggle="${x.id}">${x.stato==='Completata'?'↺ Riapri':'✓ Fatta'}</button>
  <button class="icon-btn" data-edit="${x.id}" data-edit-k="tasks">Modifica</button></div></div>`;
const evItem = x => `<div class="item"><div class="item-main">
  <div class="item-title">${esc(x.titolo)}</div>
  <div class="item-detail">${[`${fmtDate(x.inizio)} ore ${fmtTime(x.inizio)}`, x.luogo, projName(x.project_id)].filter(Boolean).join(' · ')}</div>
  ${x.tipo ? `<span class="tag ${STATI_TAG[x.tipo]||''}">${esc(x.tipo)}</span>` : ''}${x.verbale ? '<span class="tag sage">Verbale</span>' : ''}</div>
  <div class="actions">${isStaff() ? `<button class="icon-btn" data-edit="${x.id}" data-edit-k="events">Modifica</button>
  <button class="icon-btn danger" data-del="${x.id}" data-del-k="events">×</button>` : ''}</div></div>`;
const docItem = d => d.bucket === 'archivio'
  ? `<div class="item"><div class="item-main">
  <div class="item-title">${esc(d.nome)}</div>
  <div class="item-detail">${[projName(d.project_id), d.categoria].filter(Boolean).join(' · ')}<span class="mini-sub" style="display:block;word-break:break-all">${esc(d.path)}</span></div>
  <span class="tag">Archivio cantiere</span></div>
  <div class="actions"><a class="icon-btn" target="_blank" rel="noopener" href="https://drive.google.com/drive/search?q=${encodeURIComponent((d.nome||'').replace(/\.[a-z0-9]+$/i,''))}">Apri in Drive</a>
  ${isAdmin() ? `<button class="icon-btn danger" data-deldoc="${d.id}">×</button>` : ''}</div></div>`
  : `<div class="item"><div class="item-main">
  <div class="item-title">${esc(d.nome)}</div>
  <div class="item-detail">${[projName(d.project_id), d.categoria, fmtDate(d.created_at)].filter(Boolean).join(' · ')}</div>
  ${d.condiviso_agenzie ? '<span class="tag sage">Condiviso con agenzie</span>' : d.bucket === 'riservato' ? '<span class="tag danger">Riservato</span>' : isStaff() ? '<span class="tag">Interno</span>' : ''}</div>
  <div class="actions"><button class="icon-btn" data-dl="${d.id}">Scarica</button>
  ${isStaff() ? `<button class="icon-btn danger" data-deldoc="${d.id}">×</button>` : ''}</div></div>`;

/* ---------- Documenti ---------- */
// Cartella del professionista/fornitore, letta dal percorso reale sul server:
// il nome che segue CONTRATTI, PAGAMENTI&FATTURE, DURC, SUBAPPALTI o PREVENTIVI.
const CART_CONTENITORI = ['CONTRATTI','PAGAMENTI&FATTURE','DURC - DOCUMENTI AZIENDALI','06_SUBAPPALTI','SUBAPPALTI','PREVENTIVI'];
function soggettoDoc(d){
  if (d.bucket !== 'archivio' || !d.path) return '';
  const segs = String(d.path).split('\\').filter(Boolean);
  for (let i = segs.length - 2; i >= 0; i--){
    if (CART_CONTENITORI.includes(segs[i].toUpperCase()) && i + 1 < segs.length - 1)
      return titoloCartella(segs[i + 1]);
  }
  return '';
}
function titoloCartella(s){
  return String(s).toLowerCase().replace(/(^|[\s.\-(])([a-zà-ú])/g, (m, p, c2) => p + c2.toUpperCase());
}
async function viewDocuments(){
  const docs = await fetchTable('documents');
  await fetchTable('projects');
  if (!isStaff() && docFilter === 'cartelle') docFilter = 'tutti';
  const chips = [...(isStaff() ? [['cartelle','Cartelle']] : []), ['tutti','Tutti'],['documenti','Interni'],['condivisi','Condivisi agenzie']];
  if (isStaff()) chips.push(['archivio','Archivio cantiere']);
  if (isAdmin()) chips.push(['riservato','Riservato']);
  if (isStaff()) chips.push(['drive','Google Drive']);
  if (docFilter === 'cartelle' && isStaff()){
    const arch = docs.filter(x => x.bucket === 'archivio' &&
      (filterProject === 'all' || x.project_id === filterProject));
    const perSogg = {};
    arch.forEach(d => { const s2 = soggettoDoc(d); if (s2) (perSogg[s2] = perSogg[s2] || []).push(d); });
    const nomi = Object.keys(perSogg).sort((a, b) => a.localeCompare(b, 'it'));
    let corpo;
    if (docCartella && perSogg[docCartella]){
      const dd = perSogg[docCartella].filter(x => !search || x.nome.toLowerCase().includes(search.toLowerCase()));
      const perCat = {};
      dd.forEach(x => { const c2 = x.categoria || 'Altro'; (perCat[c2] = perCat[c2] || []).push(x); });
      corpo = `<button class="btn ghost small" id="doc-cart-back" style="margin-bottom:12px">← Tutte le cartelle</button>
        <h3 style="margin:0 0 10px">${esc(docCartella)} <span class="mini-sub" style="font-weight:400">· ${dd.length} ${dd.length === 1 ? 'documento' : 'documenti'}</span></h3>`
        + (dd.length ? Object.entries(perCat).sort((a, b) => a[0].localeCompare(b[0], 'it'))
            .map(([c2, xs]) => `<div class="day-head">${esc(c2)}</div><div class="list">${xs.map(docItem).join('')}</div>`).join('')
          : `<div class="empty">Nessun documento corrispondente alla ricerca.</div>`);
    } else {
      docCartella = '';
      const visibili = nomi.filter(n2 => !search || n2.toLowerCase().includes(search.toLowerCase()));
      corpo = visibili.length ? `<div class="cart-grid">${visibili.map(n2 => {
        const xs = perSogg[n2];
        const contratti = xs.filter(x => /contratt|nomina|addendum|incarico/i.test(x.nome) || /\\CONTRATTI\\|SUBAPPALTI\\/i.test(x.path || '')).length;
        const cats = [...new Set(xs.map(x => x.categoria).filter(Boolean))].slice(0, 3).join(' · ');
        return `<button class="cart-card" data-cartella="${esc(n2)}">
          <span class="cart-icona">${ic('folder', 20)}</span>
          <span class="cart-nome">${esc(n2)}</span>
          <span class="cart-sub">${xs.length} ${xs.length === 1 ? 'documento' : 'documenti'}${contratti ? ' - ' + contratti + (contratti === 1 ? ' contrattuale' : ' contrattuali') : ''}</span>
          ${cats ? `<span class="cart-cats">${esc(cats)}</span>` : ''}</button>`;
      }).join('')}</div>`
      : `<div class="empty">Le cartelle nascono dai documenti dell'archivio di cantiere: registra l'indice del server e compaiono qui.</div>`;
    }
    return headrow('Documenti', 'Ogni tecnico, professionista e fornitore ha la sua cartella: contratti, preventivi, DURC e fatture insieme.',
      `<button class="btn" id="doc-upload">+ Carica documento</button><input type="file" id="doc-file" hidden>`)
    + `<div class="filters">
        <input id="search" class="field" placeholder="Cerca una cartella o un documento..." value="${esc(search)}">
        <select class="field" id="pfilter" style="max-width:230px"><option value="all">Tutti i progetti</option>
        ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>
      </div>
      <div class="tabs" style="margin-bottom:14px">${chips.map(([k2,l]) => `<button class="tab ${docFilter===k2?'active':''}" data-docf="${k2}">${l}</button>`).join('')}</div>`
    + corpo;
  }
  if (docFilter === 'drive' && isStaff()){
    return headrow('Documenti', 'Archivio del gestionale e ricerca su Google Drive.',
      `<button class="btn" id="doc-upload">+ Carica documento</button><input type="file" id="doc-file" hidden>`)
    + `<div class="tabs" style="margin-bottom:14px">${chips.map(([k,l]) => `<button class="tab ${docFilter===k?'active':''}" data-docf="${k}">${l}</button>`).join('')}</div>`
    + await driveTab();
  }
  const list = docs.filter(x => (!search || x.nome.toLowerCase().includes(search.toLowerCase())) &&
    (filterProject === 'all' || x.project_id === filterProject) &&
    (docFilter === 'tutti' || x.bucket === docFilter) &&
    (docCat === 'Tutte' || x.categoria === docCat));
  return headrow('Documenti', isStaff() ? 'Archivio interno, documenti condivisi con le agenzie e archivio riservato.' : 'Documenti condivisi da Galleria Immobiliare.',
    isStaff() ? `<button class="btn" id="doc-upload">+ Carica documento</button><input type="file" id="doc-file" hidden>` : '')
  + `<div class="filters">
      <input id="search" class="field" placeholder="Cerca..." value="${esc(search)}">
      <select class="field" id="pfilter" style="max-width:230px"><option value="all">Tutti i progetti</option>
      ${projects.map(p=>`<option value="${p.id}" ${filterProject===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>
    </div>
    ${isStaff() ? `<div class="tabs" style="margin-bottom:8px">${chips.map(([k,l]) => `<button class="tab ${docFilter===k?'active':''}" data-docf="${k}">${l}</button>`).join('')}</div>
    <div class="tabs" style="margin-bottom:14px">${['Tutte', ...DOC_CATS].map(c => `<button class="tab ${docCat===c?'active':''}" data-doccat="${esc(c)}" style="font-size:12px;padding:5px 13px">${esc(c)}</button>`).join('')}</div>` : ''}`
  + (list.length ? `<div class="list">${list.map(docItem).join('')}</div>`
    : `<div class="empty">Nessun documento${search?' corrispondente alla ricerca':''}.</div>`);
}
let pendingFile = null;
const DOC_CATS = ['Contratti tecnici e subappaltatori','Contabilità','Capitolati e documenti tecnici','Planimetrie','Marketing','Altro'];
async function uploadDoc(file, dest, categoria, projectId){
  const bucket = dest || 'documenti';
  const path = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
  toast('Caricamento in corso...');
  const {error} = await sb.storage.from(bucket).upload(path, file);
  if (error) return toast('Caricamento non riuscito: ' + error.message, 1);
  const {error:e2} = await sb.from('documents').insert({nome:file.name, bucket, path, condiviso_agenzie: bucket === 'condivisi',
    categoria: categoria || '', project_id: projectId || null});
  if (e2) return toast('Registrazione non riuscita: ' + e2.message, 1);
  toast('Documento caricato'); delete cache.documents; render();
}
async function downloadDoc(id){
  const d = (cache.documents||[]).find(x => x.id === id); if (!d) return;
  if (d.bucket === 'archivio') return; // voce di indice: il file vive sul server di cantiere
  const {data, error} = await sb.storage.from(d.bucket).createSignedUrl(d.path, 3600);
  if (error || !data) return toast('Download non disponibile: ' + (error?.message||''), 1);
  window.open(data.signedUrl, '_blank');
}

/* ---------- Accessi (admin) ---------- */
async function viewAccess(){
  const {data: people, error} = await sb.from('profiles').select('*').order('created_at');
  if (error) return `<div class="notice">${esc(error.message)}</div>`;
  cache.profiles = people;
  return `<div class="notice" style="margin-bottom:16px">Chi si registra dalla pagina di accesso compare in questa lista come "non attivo": nessuno entra finché non lo attivi tu.</div>
  <div class="list">${people.map(p => `<div class="item"><div class="item-main">
    <div class="item-title">${esc(p.nome || '(senza nome)')} ${p.id===session.user.id?'<span class="tag gold">Tu</span>':''}</div>
    <div class="item-detail">${esc(p.email)} · registrato ${fmtDate(p.created_at)}</div>
    <span class="tag ${p.attivo?'sage':'danger'}">${p.attivo?'Attivo':'Non attivo'}</span>
    <span class="tag">${esc(p.ruolo)}</span>${p.agenzia?`<span class="tag">${esc(p.agenzia)}</span>`:''}</div>
    <div class="actions" style="flex-wrap:wrap;justify-content:flex-end">
      ${p.id!==session.user.id ? `<select class="field" style="min-height:34px;padding:4px 30px 4px 12px;font-size:12.5px;width:auto" data-role="${p.id}">
        ${['amministratore','collaboratore','agenzia'].map(r=>`<option ${p.ruolo===r?'selected':''}>${r}</option>`).join('')}</select>
      ${p.ruolo !== 'agenzia' ? [['prezzi','Prezzi'],['ai','AI'],['videosorveglianza','Camere']].map(([k,l]) => {
        const on = !p.permessi || p.permessi[k] !== false;
        return `<button class="icon-btn ${on?'perm-on':''}" data-perm="${p.id}|${k}" title="${on?'Attivo - clicca per togliere':'Spento - clicca per dare'}">${on?'✓ ':''}${l}</button>`;
      }).join('') : ''}
      <button class="icon-btn" data-act="${p.id}">${p.attivo?'Sospendi':'Attiva'}</button>` : ''}
    </div></div>`).join('')}</div>
  <p class="footnote">I permessi Prezzi / AI / Camere valgono per i collaboratori; le agenzie hanno già un perimetro fisso più stretto. Per eliminare definitivamente un account usa la dashboard Supabase → Authentication.</p>`;
}

/* ---------- Impostazioni ---------- */
async function viewSettings(){
  const theme = document.documentElement.dataset.theme;
  return `<div class="panel"><h3>Profilo</h3>
      <div class="form-grid" style="max-width:420px">
        <label>Nome visualizzato<input class="field" id="set-nome" value="${esc(profile.nome)}" maxlength="120"></label>
        <div class="item-detail">${esc(profile.email)} · ruolo: ${esc(profile.ruolo)}</div>
        <div><button class="btn small" id="save-nome">Salva</button></div>
      </div></div>
    <div class="panel"><h3>Aspetto</h3>
      <p class="item-detail" style="margin:4px 0 12px">Tema dell'interfaccia su questo dispositivo.</p>
      <div style="display:flex;gap:10px">
        <button class="btn ${theme==='notte'?'':'secondary'} small" data-theme-set="notte">Notte</button>
        <button class="btn ${theme==='giorno'?'':'secondary'} small" data-theme-set="giorno">Giorno</button>
      </div></div>
    ${isStaff() ? `<div class="panel"><h3>Integrazioni</h3>
      <p class="item-detail" style="margin:4px 0 12px">Galleria AI funziona con Claude${AI_KEY('claude') ? ' (collegato)' : ''} e ChatGPT${AI_KEY('chatgpt') ? ' (collegato)' : ''}; le chiavi restano solo su questo dispositivo.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn secondary small" data-go2="ai">${AI_KEY('claude') || AI_KEY('chatgpt') ? 'Apri Galleria AI' : 'Collega Galleria AI'}</button>
        ${AI_KEY('claude') || AI_KEY('chatgpt') ? `<button class="btn danger small" id="ai-key-del">Scollega chiavi</button>` : ''}
      </div></div>` : ''}
    <div class="panel"><h3>Avvisi</h3>
      <p class="item-detail" style="margin:4px 0 12px">Promemoria ogni mattina alle 07:30 con scadenze, attività ed eventi del giorno - anche ad app chiusa - più un avviso all'apertura se c'è qualcosa in ritardo.
      ${typeof Notification !== 'undefined' && Notification.permission === 'granted' && LS('gos-notify') ? ' <b>Attivi su questo dispositivo.</b>' : ''}</p>
      ${typeof Notification !== 'undefined' && (Notification.permission !== 'granted' || !LS('gos-notify'))
        ? `<button class="btn small" id="notify-on">Attiva avvisi su questo dispositivo</button>`
        : `<button class="btn secondary small" id="notify-off">Disattiva</button>`}
    </div>
    <div class="panel"><h3>Sessione</h3>
      <p class="item-detail" style="margin:4px 0 12px">Sei connesso al database aziendale. I dati non vengono salvati su questo dispositivo.</p>
      <button class="btn danger small" id="logout">${''}Esci</button></div>
    <p class="footnote">Galleria OS v1.0 · Galleria Immobiliare S.r.l.</p>`;
}

/* ---------- Modale CRUD ---------- */
function modalHtml(){
  if (modal.type === 'giorno'){
    const voci = calVoci()[modal.d] || [];
    return `<div class="modal-back" id="backdrop"><div class="modal cal-foglio" role="dialog" aria-modal="true">
      <div class="eyebrow">Agenda</div><h2 style="text-transform:none">${esc(dataLunga(modal.d))}</h2>
      ${voci.length ? `<div class="list">${voci.map(calRiga).join('')}</div>` : '<div class="empty">Niente in programma questo giorno.</div>'}
      <div class="form-actions" style="flex-wrap:wrap">
        <button type="button" class="btn ghost" id="cancel">Chiudi</button>
        <button type="button" class="btn secondary" data-add-dl-giorno="${modal.d}">+ Scadenza</button>
        <button type="button" class="btn" data-add-giorno="${modal.d}">+ Impegno</button>
      </div></div></div>`;
  }
  if (modal.type === 'search'){
    return `<div class="modal-back" id="backdrop"><div class="modal" style="align-self:start;margin-top:8dvh">
      <input class="field" id="global-search" placeholder="Cerca in tutto il gestionale..." autocomplete="off">
      <div id="search-results" style="margin-top:14px"></div></div></div>`;
  }
  if (modal.type === 'docdest'){
    return `<div class="modal-back" id="backdrop"><div class="modal" role="dialog" aria-modal="true">
      <div class="eyebrow">Documenti</div><h2>Dove va questo documento?</h2>
      <form id="entry-form" class="form-grid">
        <label class="choice"><input type="radio" name="dest" value="documenti" checked><div><b>Archivio interno</b><div class="item-detail">Visibile a staff e amministratori</div></div></label>
        <label class="choice"><input type="radio" name="dest" value="condivisi"><div><b>Condiviso con le agenzie</b><div class="item-detail">Visibile anche alle agenzie esterne</div></div></label>
        ${isAdmin() ? `<label class="choice"><input type="radio" name="dest" value="riservato"><div><b>Riservato</b><div class="item-detail">Solo amministratori (es. documenti legali)</div></div></label>` : ''}
        <label>Categoria<select class="field" name="categoria">
          ${DOC_CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label>Progetto (facoltativo)<select class="field" name="project_id"><option value="">Non specificato</option>
          ${projects.map(p => `<option value="${p.id}" ${(filterProject === p.id || projOpen === p.id) ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
        <div class="form-actions"><button type="button" class="btn ghost" id="cancel">Annulla</button>
        <button class="btn" type="submit">Carica</button></div>
      </form></div></div>`;
  }
  if (modal.type === 'unit'){
    const x = (cache.units||[]).find(u => u.id === modal.id) || {};
    const dls = (cache.deals||[]).filter(d => d.unit_id === x.id);
    const interested = (cache.clients||[]).filter(c => (c.note||'').includes(x.nome) && c.project_id === x.project_id);
    return `<div class="modal-back" id="backdrop"><div class="modal" role="dialog" aria-modal="true" style="width:min(640px,100%)">
      <div class="eyebrow">${esc(projName(x.project_id))}</div>
      <h2 style="margin-bottom:6px">Unità ${esc(x.nome)}</h2>
      <div style="margin-bottom:14px">${x.stato ? `<span class="tag ${STATI_TAG[x.stato]||''}">${esc(x.stato)}</span>` : ''}</div>
      <div class="stats" style="margin:0 0 18px">
        ${x.tipologia ? stat(esc(x.tipologia),'Tipologia') : ''}${x.piano !== '' && x.piano !== null ? stat(esc(x.piano),'Piano') : ''}
        ${x.mq ? stat(x.mq + '<span style="font-size:15px"> mq</span>','Superficie') : ''}
        ${x.prezzo && isStaff() && can('prezzi') ? stat(`<span style="font-size:24px">${fmtPrice(x.prezzo)}</span>`,'Prezzo di listino') : ''}
      </div>
      ${x.note ? `<p class="item-detail" style="margin:0 0 16px">${esc(x.note)}</p>` : ''}
      <div class="section-title" style="margin-top:4px"><div class="eyebrow">Trattative su questa unità</div></div>
      ${dls.length ? `<div class="list">${dls.map(d => `<div class="item"><div class="item-main">
        <div class="item-title">${esc(d.clients?.nome || 'Trattativa')}</div>
        <div class="item-detail">${[d.agencies?.nome, d.importo && isStaff() ? fmtPrice(d.importo) : ''].filter(Boolean).join(' · ')}</div>
        <span class="tag ${STATI_TAG[d.stato]||''}">${esc(d.stato)}</span></div></div>`).join('')}</div>` : `<div class="empty" style="padding:18px">Nessuna trattativa aperta.</div>`}
      ${interested.length ? `<div class="section-title"><div class="eyebrow">Clienti che la citano</div></div>
      <div class="list">${interested.map(c => `<div class="item"><div class="item-main"><div class="item-title">${esc(c.nome)}</div>
        <div class="item-detail">${[c.telefono, c.email].filter(Boolean).join(' · ')}</div></div></div>`).join('')}</div>` : ''}
      <div class="form-actions" style="margin-top:18px">
        <button type="button" class="btn ghost" id="cancel">Chiudi</button>
        ${isStaff() ? `<button type="button" class="btn" data-edit="${x.id}" data-edit-k="units">Modifica unità</button>` : ''}
      </div></div></div>`;
  }
  if (modal.type === 'project'){
    const x = modal.id ? projects.find(p=>p.id===modal.id) || {} : {};
    return wrapModal(`${modal.id?'Modifica':'Nuovo'} progetto`, `
      <label>Nome<input class="field" name="nome" required value="${esc(x.nome||'')}"></label>
      <label>Tipo<select class="field" name="tipo">${['residenziale','acquisizione','altro'].map(t=>`<option ${x.tipo===t?'selected':''}>${t}</option>`).join('')}</select></label>
      <label>Descrizione<input class="field" name="descrizione" value="${esc(x.descrizione||'')}"></label>
      <label>Consegna prevista<input class="field" name="consegna" value="${esc(x.consegna||'')}"></label>`);
  }
  const cfg = MODULES[modal.k];
  const x = modal.id ? (cache[cfg.table]||[]).find(a=>a.id===modal.id) || {} : {};
  const fields = cfg.fields.filter(f => !f.staffOnly || (isStaff() && (['prezzo','importo'].includes(f.k) ? can('prezzi') : true)));
  let html = '', skip = new Set();
  for (const f of fields){
    if (skip.has(f.k)) continue;
    const pair = f.row && fields.find(g => g.k === f.row);
    const one = g => fieldHtml(g, x);
    if (pair){ skip.add(pair.k); html += `<div class="form-row">${one(f)}${one(pair)}</div>`; }
    else html += one(f);
  }
  return wrapModal(`${modal.id?'Modifica':(cfg.g==='f'?'Nuova':'Nuovo')} ${cfg.singular}`, html);
}
function fieldHtml(f, x){
  let v = x[f.k];
  if ((v === null || v === undefined) && modal && modal.preset && modal.preset[f.k] !== undefined) v = modal.preset[f.k];
  if (v === null || v === undefined) v = '';
  if (f.type === 'datetime-local' && v){
    const d = new Date(v), p = n => String(n).padStart(2,'0');
    v = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const req = f.req ? 'required' : '';
  let inner;
  if (f.type === 'select') inner = `<select class="field" name="${f.k}">${f.opts.map(o=>`<option ${v===o?'selected':''}>${o}</option>`).join('')}</select>`;
  else if (f.type === 'project'){ const pre = v || (modal && modal.proj) || ''; inner = `<select class="field" name="${f.k}" ${req}><option value="">Non specificato</option>${projects.map(p=>`<option value="${p.id}" ${pre===p.id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select>`; }
  else if (f.type === 'rel'){ const rows = cache[f.rel] || []; inner = `<select class="field" name="${f.k}" ${req}><option value="">Non specificato</option>${rows.map(r=>`<option value="${r.id}" ${v===r.id?'selected':''}>${esc(r.nome || r.titolo)}</option>`).join('')}</select>`; }
  else if (f.type === 'textarea') inner = `<textarea class="field" name="${f.k}">${esc(v)}</textarea>`;
  else if (f.type === 'check') return `<label class="check-row"><input type="checkbox" name="${f.k}" ${v === true || v === 'true' ? 'checked' : ''}> ${f.l}</label>`;
  else inner = `<input class="field" name="${f.k}" type="${f.type||'text'}" ${f.type==='number'?'step="any" min="0"':''} value="${esc(v)}" ${req} maxlength="300">`;
  return `<label>${f.l}${inner}</label>`;
}
const wrapModal = (title, inner) => `
  <div class="modal-back" id="backdrop"><div class="modal" role="dialog" aria-modal="true">
    <div class="eyebrow">Galleria OS</div><h2>${esc(title)}</h2>
    <form id="entry-form" class="form-grid">${inner}
      <div class="form-actions"><button type="button" class="btn ghost" id="cancel">Annulla</button>
      <button class="btn" type="submit">Salva</button></div>
    </form></div></div>`;

function bindModal(){
  if (!modal) return;
  const c = $('cancel'); if (c) c.onclick = () => { modal=null; pendingFile=null; render(); };
  const bd = $('backdrop'); if (bd) bd.onclick = e => { if (e.target.id==='backdrop'){ modal=null; pendingFile=null; render(); } };
  if (modal.type === 'giorno'){
    document.querySelectorAll('.modal [data-edit]').forEach(b => b.onclick = async () => {
      const k = b.dataset.editK;
      for (const f of MODULES[k].fields) if (f.type === 'rel') await fetchTable(f.rel);
      modal = {k, id:b.dataset.edit}; render();
    });
    document.querySelectorAll('.modal [data-add-giorno]').forEach(b => b.onclick = () => apriNuovoImpegno(b.dataset.addGiorno));
    document.querySelectorAll('.modal [data-add-dl-giorno]').forEach(async b => b.onclick = async () => {
      await fetchTable('suppliers');
      modal = {k:'deadlines', id:null, preset:{scadenza: b.dataset.addDlGiorno}}; render();
    });
    return;
  }
  if (modal.type === 'unit'){
    document.querySelectorAll('.modal [data-edit]').forEach(b => b.onclick = async () => {
      modal = {k:'units', id:b.dataset.edit}; render();
    });
    return;
  }
  if (modal.type === 'search'){
    const si = $('global-search'), res = $('search-results');
    const GROUPS = [['units','Unità'],['clients','Clienti'],['deals','Trattative'],['agencies','Agenzie'],['suppliers','Fornitori'],['tasks','Attività'],['events','Agenda'],['deadlines','Scadenzario']];
    si.oninput = () => {
      const q = si.value.trim().toLowerCase();
      if (q.length < 2){ res.innerHTML = ''; return; }
      let html = '';
      for (const [t, label] of GROUPS){
        const rows = (cache[t]||[]).filter(x => JSON.stringify(x).toLowerCase().includes(q)).slice(0,5);
        if (!rows.length) continue;
        html += `<div class="eyebrow" style="margin:12px 0 6px">${label}</div>` + rows.map(x => {
          const name = x.nome || x.titolo || x.clients?.nome || '';
          return `<button class="search-hit" data-sh-t="${t}" data-sh-n="${esc(name)}">${esc(name)}
            <span class="mini-sub">${esc([projName(x.project_id), x.stato].filter(Boolean).join(' · '))}</span></button>`;
        }).join('');
      }
      res.innerHTML = html || '<div class="mini-empty">Nessun risultato.</div>';
      res.querySelectorAll('.search-hit').forEach(h => h.onclick = () => {
        const t = h.dataset.shT; modal = null; view = t; search = h.dataset.shN; filterProject = 'all'; render();
      });
    };
    si.focus();
    return;
  }
  if (modal.type === 'docdest'){
    $('entry-form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const f = pendingFile; modal = null; pendingFile = null; render();
      if (f) uploadDoc(f, String(fd.get('dest')), String(fd.get('categoria') || ''), String(fd.get('project_id') || '') || null);
    };
    return;
  }
  if (!$('entry-form')) return;
  $('entry-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), obj = {};
    for (const [k, v] of f.entries()){
      let val = String(v).trim();
      obj[k] = val === '' ? null : val;
    }
    if (modal.k && MODULES[modal.k])
      for (const fd of MODULES[modal.k].fields) if (fd.type === 'check') obj[fd.k] = f.has(fd.k);
    // normalizza numerici, date e testo non-null
    for (const k of ['mq','prezzo','importo']) if (k in obj && obj[k] !== null) obj[k] = Number(String(obj[k]).replace(',','.'));
    if (modal.k && MODULES[modal.k])
      for (const f of MODULES[modal.k].fields)
        if (f.type === 'datetime-local' && obj[f.k]) obj[f.k] = new Date(obj[f.k]).toISOString();
    const table = modal.type === 'project' ? 'projects' : MODULES[modal.k].table;
    const textNN = ['nome','titolo','descrizione','consegna','piano','tipologia','note','email','telefono','provenienza','referente','categoria','luogo','tipo','stato'];
    for (const k of textNN) if (k in obj && obj[k] === null) obj[k] = '';
    const btn = e.currentTarget.querySelector('button[type=submit]'); btn.disabled = true;
    const q = modal.id ? sb.from(table).update(obj).eq('id', modal.id) : sb.from(table).insert(obj);
    const {error} = await q;
    btn.disabled = false;
    if (error) return toast('Salvataggio non riuscito: ' + error.message, 1);
    delete cache[table];
    if (table === 'projects') await fetchTable('projects');
    modal = null; render(); toast('Salvato');
  };
}

/* ---------- Bind contenuto ---------- */
function bindContent(){
  document.querySelectorAll('[data-go2]').forEach(b => b.onclick = () => go(b.dataset.go2));
  document.querySelectorAll('[data-proj]').forEach(b => b.onclick = () => {
    projOpen = b.dataset.proj; projTab = isStaff() ? 'quadro' : 'units'; view = 'project'; search = ''; modal = null; render(); window.scrollTo(0,0);
  });
  document.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => { projTab = b.dataset.ptab; rerenderContent(); });
  if (view === 'project' && projTab === 'gemello' && $('g-stage')) initGemello();
  if (view === 'project' && projTab === 'bim' && $('bim-stage')) initBim();
  riempiRiservati();
  if (view === 'project' && projTab === 'quadro' && $('scheda-cad')) fillSchedaCad();
  document.querySelectorAll('[data-evf]').forEach(b => b.onclick = () => { evFilter = b.dataset.evf; rerenderContent(); });
  document.querySelectorAll('[data-calnav]').forEach(b => b.onclick = () => {
    const dlt = Number(b.dataset.calnav);
    const o = new Date();
    const oS = o.getFullYear() + '-' + String(o.getMonth()+1).padStart(2,'0') + '-' + String(o.getDate()).padStart(2,'0');
    if (!dlt){ calMese = oS.slice(0,7); calGiorno = oS; }
    else {
      const [y, m] = calMese.split('-').map(Number);
      let m2 = m - 1 + dlt;
      const y2 = y + Math.floor(m2 / 12);
      m2 = ((m2 % 12) + 12) % 12 + 1;
      calMese = y2 + '-' + String(m2).padStart(2,'0');
      calGiorno = oS.startsWith(calMese) ? oS : calMese + '-01';
    }
    rerenderContent();
  });
  document.querySelectorAll('[data-calday]').forEach(c => {
    c.onclick = () => { calGiorno = c.dataset.calday; modal = {type:'giorno', d: calGiorno}; render(); };
    c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } };
  });
  document.querySelectorAll('.content [data-add-giorno]').forEach(b => b.onclick = () => apriNuovoImpegno(b.dataset.addGiorno));
  document.querySelectorAll('.cal-riga').forEach(el => el.onkeydown = e => { if (e.key === 'Enter') el.click(); });
  document.querySelectorAll('[data-atab]').forEach(b => b.onclick = () => { adminTab = b.dataset.atab; rerenderContent(); });
  document.querySelectorAll('[data-chan]').forEach(b => b.onclick = () => { chatChannel = b.dataset.chan; rerenderContent(); });
  const cs = $('chat-scroll'); if (cs) cs.scrollTop = cs.scrollHeight;
  const cf = $('chat-form'); if (cf) cf.onsubmit = async e => {
    e.preventDefault();
    const inp = $('chat-input'), testo = inp.value.trim();
    if (!testo) return;
    inp.value = ''; inp.focus();
    const {error} = await sb.from('messages').insert({canale: chatChannel, testo, autore_nome: profile.nome || profile.email});
    if (error) return toast('Invio non riuscito: ' + error.message, 1);
    rerenderContent();
  };
  document.querySelectorAll('[data-perm]').forEach(b => b.onclick = async () => {
    const [id, key] = b.dataset.perm.split('|');
    const p = (cache.profiles||[]).find(x => x.id === id); if (!p) return;
    const perms = {...(p.permessi || {})};
    perms[key] = perms[key] === false; // se era spento lo accendo, altrimenti lo spengo
    const {error} = await sb.from('profiles').update({permessi: perms}).eq('id', id);
    if (error) return toast(error.message, 1);
    p.permessi = perms; rerenderContent(); toast('Permessi aggiornati');
  });
  document.querySelectorAll('[data-hero]').forEach(b => b.onclick = e => { e.stopPropagation(); heroIdx = Number(b.dataset.hero); rerenderContent(); });
  document.querySelectorAll('[data-docf]').forEach(b => b.onclick = () => { docFilter = b.dataset.docf; docCartella = ''; rerenderContent(); });
  document.querySelectorAll('[data-cartella]').forEach(b => b.onclick = () => { docCartella = b.dataset.cartella; search = ''; rerenderContent(); });
  { const bk = $('doc-cart-back'); if (bk) bk.onclick = () => { docCartella = ''; search = ''; rerenderContent(); }; }
  document.querySelectorAll('[data-doccat]').forEach(b => b.onclick = () => { docCat = b.dataset.doccat; rerenderContent(); });
  document.querySelectorAll('.av-inp').forEach(inp => inp.onchange = async () => {
    const v = Math.max(0, Math.min(100, Number(inp.value) || 0));
    inp.value = v;
    const { error } = await sb.from('avanzamenti').update({ percentuale: v, updated_at: new Date().toISOString() }).eq('id', inp.dataset.avid);
    if (error) return toast('Aggiornamento non riuscito: ' + error.message, 1);
    delete cache.avanzamenti;
    toast('Avanzamento aggiornato');
    rerenderContent();
  });
  document.querySelectorAll('[data-open-unit]').forEach(b => b.onclick = async () => {
    await Promise.all([fetchTable('deals'), fetchTable('clients')]);
    modal = {type:'unit', id:b.dataset.openUnit}; render();
  });
  document.querySelectorAll('[data-add]').forEach(b => b.onclick = async () => {
    const k = b.dataset.add;
    for (const f of MODULES[k].fields) if (f.type === 'rel') await fetchTable(f.rel);
    modal = {k, id:null, proj: b.dataset.addProj || null, preset: b.dataset.presetTipo ? {tipo: b.dataset.presetTipo} : null}; render();
  });
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = async () => {
    const k = b.dataset.editK || view;
    for (const f of MODULES[k].fields) if (f.type === 'rel') await fetchTable(f.rel);
    modal = {k, id:b.dataset.edit}; render();
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const k = b.dataset.delK || view, t = MODULES[k].table;
    const x = (cache[t]||[]).find(a=>a.id===b.dataset.del);
    const label = x ? (x.nome || x.titolo || x.clients?.nome || 'elemento') : 'elemento';
    if (!confirm(`Eliminare "${label}"? L'operazione non è reversibile.`)) return;
    const {error} = await sb.from(t).delete().eq('id', b.dataset.del);
    if (error) return toast('Eliminazione non riuscita: ' + error.message, 1);
    delete cache[t]; render(); toast('Eliminato');
  });
  document.querySelectorAll('[data-dlpay]').forEach(b => b.onclick = async () => {
    const x = (cache.deadlines||[]).find(a => a.id === b.dataset.dlpay); if (!x) return;
    const nuovo = x.stato === 'Aperta' ? 'Saldata' : 'Aperta';
    if (!confirm(nuovo === 'Saldata' ? `Segnare come fatta "${x.titolo}"?` : `Riaprire "${x.titolo}"?`)) return;
    const {error} = await sb.from('deadlines').update({stato: nuovo}).eq('id', x.id);
    if (error) return toast(error.message, 1);
    if (nuovo === 'Saldata' && DL_MESI[x.ricorrenza]){
      const d = new Date(x.scadenza + 'T12:00:00');
      d.setMonth(d.getMonth() + DL_MESI[x.ricorrenza]);
      await sb.from('deadlines').insert({titolo: x.titolo, tipo: x.tipo, controparte: x.controparte,
        supplier_id: x.supplier_id, project_id: x.project_id, importo: x.importo,
        scadenza: d.toISOString().slice(0,10), ricorrenza: x.ricorrenza, note: x.note});
      toast('Segnata come fatta - creata la prossima ricorrenza');
    } else toast(nuovo === 'Saldata' ? 'Segnata come fatta' : 'Riaperta');
    delete cache.deadlines; render();
  });
  document.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
    const x = (cache.tasks||[]).find(a=>a.id===b.dataset.toggle); if (!x) return;
    const stato = x.stato === 'Completata' ? 'Da fare' : 'Completata';
    const {error} = await sb.from('tasks').update({stato}).eq('id', x.id);
    if (error) return toast(error.message, 1);
    delete cache.tasks; render();
  });
  document.querySelectorAll('[data-regday]').forEach(b => b.onclick = () => { regGiorno = b.dataset.regday; rerenderContent(); });
  document.querySelectorAll('[data-tkv]').forEach(b => b.onclick = () => { taskVista = b.dataset.tkv; rerenderContent(); });
  document.querySelectorAll('.tk-body[data-edit]').forEach(el => el.onkeydown = e => { if (e.key === 'Enter') el.click(); });
  const s = $('search'); if (s) s.oninput = () => { search = s.value; rerenderContent(); };
  const pf = $('pfilter'); if (pf) pf.onchange = () => { filterProject = pf.value; rerenderContent(); };
  const ap = $('add-proj'); if (ap) ap.onclick = () => { modal = {type:'project', id:null}; render(); };
  const du = $('doc-upload'), df = $('doc-file');
  if (du) du.onclick = () => df.click();
  if (df) df.onchange = () => { if (df.files[0]){ pendingFile = df.files[0]; modal = {type:'docdest'}; render(); } };
  // Galleria AI
  const aks = $('ai-key-save'); if (aks) aks.onclick = () => {
    const v = $('ai-key').value.trim();
    if (!v) return toast('Incolla prima la chiave', 1);
    LS(ENGINES[AI_ENGINE()].ls, v);
    toast(ENGINES[AI_ENGINE()].label + ' collegato'); render();
  };
  document.querySelectorAll('[data-engine]').forEach(b => b.onclick = () => { LS('gos-ai-engine', b.dataset.engine); render(); });
  const af = $('ai-form'); if (af) af.onsubmit = e => {
    e.preventDefault();
    const t = $('ai-input').value.trim(); if (!t || aiBusy) return;
    aiSend(t);
  };
  document.querySelectorAll('[data-ai-nuova]').forEach(b => b.onclick = aiNuova);
  document.querySelectorAll('[data-ai-ok]').forEach(b => b.onclick = () => { const [id,i] = b.dataset.aiOk.split(':'); aiConfirm(id, Number(i)); });
  document.querySelectorAll('[data-ai-no]').forEach(b => b.onclick = () => {
    const [id,i] = b.dataset.aiNo.split(':');
    const m = aiLog.find(x => x.id === id); if (m && m.proposals[i]) { m.proposals[i].skipped = true; aiSalva(); aiAggiornaProposte(m); render(); }
  });
  // Google (Posta e Drive)
  const gc = $('g-connect'); if (gc) gc.onclick = async () => {
    try{ await googleToken(); mailCache = null; driveCache = null; toast('Google collegato'); render(); }
    catch(e){ toast('Collegamento non riuscito: ' + e.message, 1); }
  };
  const gr = $('g-refresh'); if (gr) gr.onclick = () => { mailCache = null; rerenderContent(); };
  document.querySelectorAll('[data-mailf]').forEach(b => b.onclick = () => { mailFilter = b.dataset.mailf; mailCache = null; rerenderContent(); });
  const dq = $('drive-q'); if (dq){
    dq.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); driveQ = dq.value.trim(); driveCache = null; rerenderContent(); } };
  }
  const qb = $('quick-ai'); if (qb) qb.onsubmit = e => {
    e.preventDefault();
    const t = $('quick-ai-input').value.trim(); if (!t) return;
    aiPrefill = ''; aiOpen = true; aiSend(t);
  };
  document.querySelectorAll('[data-dl]').forEach(b => b.onclick = () => downloadDoc(b.dataset.dl));
  document.querySelectorAll('[data-deldoc]').forEach(b => b.onclick = async () => {
    const d = (cache.documents||[]).find(x=>x.id===b.dataset.deldoc); if (!d) return;
    if (!confirm(`Eliminare "${d.nome}"?`)) return;
    await sb.storage.from(d.bucket).remove([d.path]);
    const {error} = await sb.from('documents').delete().eq('id', d.id);
    if (error) return toast(error.message, 1);
    delete cache.documents; render(); toast('Documento eliminato');
  });
  document.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
    const p = (cache.profiles||[]).find(x=>x.id===b.dataset.act); if (!p) return;
    const {error} = await sb.from('profiles').update({attivo:!p.attivo}).eq('id', p.id);
    if (error) return toast(error.message, 1);
    render(); toast(p.attivo ? 'Account sospeso' : 'Account attivato');
  });
  document.querySelectorAll('[data-role]').forEach(sel => sel.onchange = async () => {
    const {error} = await sb.from('profiles').update({ruolo: sel.value}).eq('id', sel.dataset.role);
    if (error) return toast(error.message, 1);
    render(); toast('Ruolo aggiornato');
  });
  document.querySelectorAll('[data-theme-set]').forEach(b => b.onclick = () => {
    document.documentElement.dataset.theme = b.dataset.themeSet; coloreBarra();
    try{ localStorage.setItem('gos-theme', b.dataset.themeSet); }catch{}
    render();
  });
  async function subscribePush(){
    try{
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !CFG.VAPID_PUBLIC_KEY) return;
      const reg = await navigator.serviceWorker.ready;
      const b64 = CFG.VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/');
      const raw = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
      const key = Uint8Array.from(raw, c => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: key});
      const j = sub.toJSON();
      await sb.from('push_subscriptions').upsert(
        {user_id: session.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth},
        {onConflict: 'endpoint'}
      );
    }catch(e){ console.warn('iscrizione push', e); }
  }
  async function unsubscribePush(){
    try{
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub){
        await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }
    }catch(e){ console.warn('disiscrizione push', e); }
  }
  const non = $('notify-on'); if (non) non.onclick = async () => {
    if (typeof Notification === 'undefined') return toast('Questo browser non supporta gli avvisi', 1);
    const p = await Notification.requestPermission();
    if (p === 'granted'){ LS('gos-notify','1'); await subscribePush(); toast('Avvisi attivati: riceverai il promemoria ogni mattina'); render(); }
    else toast('Permesso negato dal browser', 1);
  };
  const nof = $('notify-off'); if (nof) nof.onclick = async () => { LS('gos-notify', null); await unsubscribePush(); toast('Avvisi disattivati'); render(); };
  const sn = $('save-nome'); if (sn) sn.onclick = async () => {
    const nome = $('set-nome').value.trim();
    const {error} = await sb.from('profiles').update({nome}).eq('id', session.user.id);
    if (error) return toast(error.message, 1);
    profile.nome = nome; render(); toast('Profilo aggiornato');
  };
  const lo = $('logout'); if (lo) lo.onclick = async () => { await sb.auth.signOut(); };
  const akd = $('ai-key-del'); if (akd) akd.onclick = () => {
    if (!confirm('Scollegare le chiavi AI da questo dispositivo?')) return;
    LS('gos-ai-key', null); LS('gos-oai-key', null);
    toast('Chiavi rimosse'); render();
  };
  document.querySelectorAll('[data-edit-k]').forEach(()=>{}); // già gestiti sopra
}
function go2Units(){ view='units'; search=''; modal=null; render(); window.scrollTo(0,0); }
let rerenderTimer = null;
function rerenderContent(){
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(async () => {
    const caret = $('search') ? $('search').selectionStart : null;
    const chatDraft = $('chat-input') ? {v: $('chat-input').value, f: document.activeElement === $('chat-input')} : null;
    const fns = {home, projects:viewProjects, documents:viewDocuments, admin:viewAdmin, more:viewMore, project:viewProject, ai:viewAI, cams:viewCams, chat:viewChat, posta:viewPosta, report:viewReport};
    const html = await (fns[view] ? fns[view]() : viewCollection(view));
    const c = $('content'); if (!c) return;
    c.innerHTML = html; bindContent();
    const s2 = $('search'); if (s2 && caret !== null){ s2.focus(); s2.setSelectionRange(caret, caret); }
    const c2 = $('chat-input'); if (c2 && chatDraft){ c2.value = chatDraft.v; if (chatDraft.f) c2.focus(); }
  }, 120);
}

/* ---------- Gemello digitale ---------- */
const scriptCaricati = {};
function loadScriptOnce(src){
  if (scriptCaricati[src]) return scriptCaricati[src];
  scriptCaricati[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('caricamento fallito: ' + src));
    document.head.appendChild(s);
  });
  return scriptCaricati[src];
}
/* ---------- Contenuti riservati ----------
   Piante, gemello e modelli BIM non sono file del sito: stanno nello spazio privato
   "riservato" del database e si scaricano solo dopo il login. Le regole del database
   decidono chi li vede: profilo attivo per piante e gemello, staff per i modelli BIM. */
window.GOS_RISERVATI = window.GOS_RISERVATI || {};
const riservati = {};
const FILE_RISERVATI = {
  'dati-cad':'dati-cad.js', 'gemello':'gemello.js',
  'pianta-veridia':'pianta-veridia.png', 'pianta-gwp':'pianta-gwp.png',
  'modello-veridia':'modello-veridia.jpg', 'modello-gwp':'modello-gwp.jpg', 'modello-exmacro':'modello-exmacro.jpg',
  'bim-veridia':'bim-veridia.html', 'bim-capotesta':'bim-capotesta.html'
};
const TIPI_RISERVATI = {js:'application/javascript', png:'image/png', jpg:'image/jpeg', html:'text/html'};
function caricaRiservato(nome, come){
  const k = nome + ':' + come;
  if (riservati[k]) return riservati[k];
  riservati[k] = (async () => {
    const file = FILE_RISERVATI[nome];
    if (!file) throw new Error('contenuto non previsto');
    const { data: { session: s } } = await sb.auth.getSession();
    if (!s) throw new Error('accesso scaduto, rientra nel gestionale');
    const { data, error } = await sb.storage.from('riservato').download(file);
    if (error || !data){
      const m = String((error && (error.message || error.statusCode)) || '');
      throw new Error(/40[13]|not.?found|row-level|unauthor/i.test(m) ? 'non autorizzato o non ancora caricato' : 'contenuto non disponibile');
    }
    const ext = file.split('.').pop();
    const blob = data.type && data.type !== 'application/octet-stream' ? data : new Blob([data], { type: TIPI_RISERVATI[ext] || 'application/octet-stream' });
    if (come === 'testo') return blob.text();
    return URL.createObjectURL(blob);
  })();
  riservati[k].catch(() => { delete riservati[k]; });
  return riservati[k];
}
// immagini riservate (copertine dei progetti): messe nella pagina dopo il login
function riempiRiservati(){
  document.querySelectorAll('img[data-ris]').forEach(img => {
    const k = img.dataset.ris;
    caricaRiservato(k, 'blob').then(url => { window.GOS_RISERVATI[k] = url; if (img.isConnected){ img.src = url; img.removeAttribute('data-ris'); } }).catch(() => {});
  });
}
// script riservato (dati-cad, gemello): scaricato dopo il login ed eseguito una volta sola
const scriptRiservati = {};
function loadScriptRiservato(nome){
  if (scriptRiservati[nome]) return scriptRiservati[nome];
  scriptRiservati[nome] = caricaRiservato(nome, 'blob').then(url => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = url; s.onload = res; s.onerror = () => rej(new Error('caricamento fallito: ' + nome));
    document.head.appendChild(s);
  }));
  scriptRiservati[nome].catch(() => { delete scriptRiservati[nome]; });
  return scriptRiservati[nome];
}
const bimUrl = {};
async function initBim(){
  const stage = $('bim-stage'); if (!stage) return;
  const nome = stage.dataset.bim;
  try{
    if (!bimUrl[nome]){
      const html = await caricaRiservato('bim-' + nome, 'testo');
      // la pagina vive in memoria (blob): i suoi file di servizio (font, three.js) li prende dal sito
      const pagina = html.replace('<head>', '<head><base href="' + location.origin + '/">');
      bimUrl[nome] = URL.createObjectURL(new Blob([pagina], { type: 'text/html' }));
    }
  }catch(e){ if ($('bim-stage')) $('bim-stage').innerHTML = '<div class="empty">Impossibile aprire il modello: ' + esc(e.message) + '</div>'; return; }
  const st = $('bim-stage'); if (!st || st.dataset.bim !== nome) return;
  st.innerHTML = '<iframe class="bim-frame" title="Modello BIM" src="' + bimUrl[nome] + '"></iframe>';
  const full = $('bim-full'); if (full) full.onclick = e => { e.preventDefault(); window.open(bimUrl[nome], '_blank', 'noopener'); };
}
async function fillSchedaCad(){
  const box = $('scheda-cad'); if (!box) return;
  const p = cache.projects.find(x => x.id === projOpen); if (!p) return;
  try{ await loadScriptRiservato('dati-cad'); }catch(e){ box.style.display = 'none'; return; }
  const n = (p.nome || '').toLowerCase();
  const CAD = window.GOS_CAD || {};
  const cad = /veridia|mozart/.test(n) ? CAD.veridia : /water|capotesta/.test(n) ? CAD.gwp : /macro|singapore/.test(n) ? CAD.exmacro : null;
  if (!cad || !cad.scheda){ box.style.display = 'none'; return; }
  const s = cad.scheda;
  const sez = [
    ['Altezze e struttura', s.altezze], ['Parcheggi ed esterne', s.parcheggi], ['Piscine', s.piscine],
    ['Aree comuni', s.comuni], ['Serramenti', s.serramenti], ['Impianti e predisposizioni', s.impianti], ['Energia', s.energia], ['Ampliamento', s.ampliamento]
  ].filter(x => x[1] && x[1].length);
  let html = `<div class="mini-head">${ic('file',17)}<h3>Scheda tecnica dal progetto</h3></div>`;
  sez.forEach(([titolo, righe]) => {
    html += `<div class="sc-sez">${esc(titolo)}</div>`
      + righe.map(([k, v]) => `<div class="g-l10-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');
  });
  const ordP = ['terra','primo','secondo','terzo','quarto','quinto','sesto','settimo','ottavo'];
  if (cad.vani && Object.keys(cad.vani).length){
    html += `<div class="sc-sez">Metrature per piano - superfici utili dalle tavole</div>`;
    ordP.filter(k => cad.vani[k]).forEach(k => {
      const vani = cad.vani[k];
      const tot = vani.reduce((a, v) => a + (v[1] || 0), 0);
      html += `<details class="sc-det"><summary>Piano ${k} - ${vani.length} vani, ${tot.toFixed(1).replace('.', ',')} mq utili</summary>`
        + vani.map(v => `<div class="g-l10-row"><span>${esc(v[0])}</span><strong>${(v[1] || 0).toFixed(2).replace('.', ',')} mq</strong></div>`).join('')
        + `</details>`;
    });
  }
  html += `<p class="item-detail" style="margin:8px 0 0">Fonte - ${esc(s.fonte)}.</p>`;
  box.innerHTML = html;
}
async function initGemello(){
  const stage = $('g-stage'); if (!stage) return;
  try{
    await loadScriptOnce('vendor/three-bundle.js');
    await loadScriptRiservato('dati-cad');
    await loadScriptRiservato('gemello');
    const pr0 = projects.find(x => x.id === projOpen);
    const pianta = /veridia|mozart/i.test((pr0 && pr0.nome) || '') ? 'pianta-veridia' : /water|capotesta/i.test((pr0 && pr0.nome) || '') ? 'pianta-gwp' : '';
    if (pianta && !window.GOS_RISERVATI[pianta]){ try{ window.GOS_RISERVATI[pianta] = await caricaRiservato(pianta, 'blob'); }catch{} }
  }catch(e){ stage.innerHTML = '<div class="empty">Impossibile caricare il motore 3D: ' + esc(e.message) + '</div>'; return; }
  if (window.__gemello){ try{ window.__gemello.destroy(); }catch{} window.__gemello = null; }
  const p = projects.find(x => x.id === projOpen); if (!p) return;
  const u = (cache.units||[]).filter(x => x.project_id === p.id);
  const perPiano = {};
  u.forEach(x => {
    const k = (x.piano === null || x.piano === undefined || x.piano === '') ? '?' : String(x.piano);
    (perPiano[k] = perPiano[k] || []).push(x);
  });
  const piani = Object.keys(perPiano)
    .sort((a,b) => a.localeCompare(b, undefined, {numeric:true}))
    .map(k => ({ piano: k, unita: perPiano[k].sort((a,b) => a.nome.localeCompare(b.nome, undefined, {numeric:true})) }));
  const edificioNoto = /veridia|mozart|water|capotesta|macro|singapore/i.test(p.nome || '');
  if (!piani.length && !edificioNoto){ stage.innerHTML = '<div class="empty">Nessuna unità registrata: il gemello si costruisce dai dati delle unità.</div>'; return; }
  stage.innerHTML = '';
  window.__gemello = window.GOS_GEMELLO.mount(stage, { nome: p.nome, piani }, { onPick: (unita, piano) => {
    const info = $('g-info'); if (!info) return;
    if (!unita){
      info.innerHTML = `<span class="eyebrow">Gemello digitale</span><h3 style="margin:6px 0 4px">${esc(p.nome)}</h3>
        <p class="item-detail" style="margin:0">Ruota il palazzo col dito o col mouse. Tocca un'unità per aprirla.</p>`;
      return;
    }
    info.innerHTML = `
      <span class="eyebrow">Piano ${esc(piano)} - ${esc(unita.stato || '')}</span>
      <h3 style="margin:6px 0 8px">${esc(unita.nome)}${unita.tipologia ? ' - ' + esc(unita.tipologia) : ''}</h3>
      <div class="item-detail" style="margin:0 0 4px">${unita.mq ? esc(unita.mq) + ' mq' : ''}${unita.prezzo ? ' - ' + Number(unita.prezzo).toLocaleString('it-IT') + ' EUR' : ''}</div>
      ${unita.note ? `<div class="item-detail" style="margin:0 0 8px">${esc(unita.note)}</div>` : ''}
      <button class="btn small" data-open-unit="${unita.id}">Apri la scheda completa</button>`;
    const b = info.querySelector('[data-open-unit]');
    if (b) b.onclick = () => { modal = {type:'unit', id: unita.id}; render(); };
  }});
  const ex = $('g-exp'); if (ex) ex.oninput = () => window.__gemello && window.__gemello.setEsplosione(ex.value / 100);
  let bluOn2 = false;
  const gb = $('g-blu'); if (gb) gb.onclick = () => {
    bluOn2 = !bluOn2;
    if (window.__gemello) window.__gemello.setBlueprint(bluOn2);
    gb.classList.toggle('secondary', !bluOn2);
  };
  let impOn = false;
  const gi = $('g-imp'); if (gi) gi.onclick = () => {
    impOn = !impOn;
    if (window.__gemello) window.__gemello.setImpianti(impOn);
    gi.classList.toggle('secondary', !impOn);
    const leg = $('g-leg-imp');
    if (leg){
      leg.style.display = impOn ? '' : 'none';
      if (impOn) leg.innerHTML = window.__gemello.impiantiLegenda()
        .map(s => `<span class="g-key"><span class="g-dot" style="background:${s.colore}"></span>${esc(s.nome)}</span>`).join('')
        + `<span class="g-key" style="opacity:.65">Schema indicativo dei montanti e delle distribuzioni - non è l'as-built</span>`;
    }
  };
  const rs = $('g-reset'); if (rs) rs.onclick = () => {
    if (window.__gemello) window.__gemello.reset();
    const e2 = $('g-exp'); if (e2) e2.value = 0;
    impOn = false; const gi2 = $('g-imp'); if (gi2) gi2.classList.add('secondary');
    const lg = $('g-leg-imp'); if (lg) lg.style.display = 'none';
  };
}

/* ---------- Service worker ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('./sw.js').catch(()=>{});

boot();
