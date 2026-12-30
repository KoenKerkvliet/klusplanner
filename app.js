{
// ---------- Instellingen ----------
const STATUSES = [
  { id: "todo", name: "Te doen", c: "var(--todo)" },
  { id: "plan", name: "Gepland", c: "var(--plan)" },
  { id: "doing", name: "Bezig", c: "var(--doing)" },
  { id: "wait", name: "Wacht op levering of vakman", c: "var(--wait)" },
  { id: "done", name: "Klaar", c: "var(--done)" },
];
const KEYS = new Date(2027, 3, 1);   // 1 april 2027
const MOVE = new Date(2027, 5, 1);   // 1 juni 2027
// De tijdlijn loopt van de maandag van de vroegste klus (of de week voor de sleutels)
// tot na de laatste klus (of de week na 1 juni). Wordt bij elke weergave opnieuw bepaald.
let TL_START = new Date(2027, 2, 29);
let TL_END = new Date(2027, 5, 7);
const monday = d => addDays(d, -((d.getDay() + 6) % 7));
const PHASES = { pre: "Vóór sleuteloverdracht", voor: "Vóór verhuizing", na: "Na verhuizing" };
// Ruimtes van de nieuwe woning volgens de plattegronden.
const WHOLE = "Hele huis";
const ROOM_GROUPS = [
  ["", [WHOLE]],
  ["Kelder", ["Kelder", "Tussenhal kelder"]],
  ["Begane grond", ["Hal", "Meterkast", "Toilet", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken", "Bijkeuken (washok)", "Garage", "Overkapping"]],
  ["Eerste verdieping", ["Overloop", "Slaapkamer 1 (3,9 × 3,8 m)", "Slaapkamer 2 (2,8 × 3,4 m)", "Slaapkamer 3 (3,9 × 4,6 m)", "Badkamer"]],
  ["Zolder", ["Zolder – kinderkamer", "Zolder – berging"]],
];
const ALL_ROOMS = ROOM_GROUPS.flatMap(g => g[1]);
// Oude kaarten hadden één tekstveld room; nieuwe hebben een lijst rooms.
const roomsOf = c => Array.isArray(c.rooms) ? c.rooms : c.room ? [c.room] : [];
const HOUSES = { nieuw: "Nieuwe woning", huidig: "Huidige woning" };
const DAY = 86400000;
const LS_KEY = "klusbord.v1";
const BUCKET = "klusbord-fotos";
const LOG_PAGE = 100;

// ---------- Hulpjes ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const parse = s => { if (!s) return null; const [y, m, d] = String(s).split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const days = (a, b) => Math.round((b - a) / DAY);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fmtD = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" });
const fmtE = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const uid = () => "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const statusOf = id => STATUSES.find(s => s.id === id) || STATUSES[0];
const WHO = { zelf: "Zelf", deels: "Deels zelf", laten: "Laten doen", "": "Nog kiezen" };
const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
// Kosten van een klus: materiaal, plus arbeid tenzij je het helemaal zelf doet.
// Zonder uitsplitsing valt hij terug op het oude veld budget.
function cost(c) {
  const m = num(c.material), l = num(c.labor);
  if (m === null && l === null) return num(c.budget) || 0;
  return (m || 0) + (c.who === "zelf" ? 0 : l || 0);
}
const hasCost = c => num(c.material) !== null || num(c.labor) !== null || num(c.budget) !== null;
let settings = {};
const hoursPerWeek = () => num(settings.hoursPerWeek) ?? 20;
const sumBy = (arr, f) => (Array.isArray(arr) ? arr : []).reduce((s, x) => s + (Number(f(x)) || 0), 0);
const spentOf = c => sumBy(c.expenses, e => e.amount);
const todayD = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
// Bestel-waarschuwing: "late", "soon" (binnen 14 dagen) of "later"; null als er niets te bestellen valt.
function orderState(c) {
  const d = parse(c.orderBy);
  if (!d || c.ordered || c.status === "done") return null;
  const n = days(todayD(), d);
  return { n, d, level: n < 0 ? "late" : n <= 14 ? "soon" : "later" };
}
const ownHours = c => (c.who === "zelf" || c.who === "deels") ? num(c.hours) || 0 : 0;
const saving = c => (c.who === "zelf" ? num(c.labor) || 0 : 0);

// ---------- Opslag ----------
// Twee varianten met dezelfde vorm: lokaal (localStorage), of gedeeld (Supabase) als config.js een project bevat.
let cards = [];
let store = null;

const localStore = {
  shared: false,
  start(onData) {
    let list = null;
    try { list = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) {}
    if (!Array.isArray(list)) list = (window.KLUS_SEED || []).map(c => ({ ...c }));
    this.list = list; this.persist(); onData(list.map(c => ({ ...c })));
    this.onData = onData;
  },
  persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(this.list)); } catch (e) {} },
  watchSettings(cb) { let v = {}; try { v = JSON.parse(localStorage.getItem(LS_KEY + ".settings")) || {}; } catch (e) {} cb(v); },
  async saveSettings(v) { try { localStorage.setItem(LS_KEY + ".settings", JSON.stringify(v)); } catch (e) {} },
  items() { try { return JSON.parse(localStorage.getItem(LS_KEY + ".items")) || []; } catch (e) { return []; } },
  watchItems(cb) { cb(this.items()); },
  async saveItem(m) { localStorage.setItem(LS_KEY + ".items", JSON.stringify([...this.items().filter(x => x.id !== m.id), m])); },
  async removeItem(id) { localStorage.setItem(LS_KEY + ".items", JSON.stringify(this.items().filter(x => x.id !== id))); },
  async save(card) {
    const i = this.list.findIndex(c => c.id === card.id);
    if (i < 0) this.list.push({ ...card }); else this.list[i] = { ...card };
    this.persist(); this.onData(this.list.map(c => ({ ...c })));
  },
  async remove(id) {
    this.list = this.list.filter(c => c.id !== id);
    this.persist(); this.onData(this.list.map(c => ({ ...c })));
  },
};

// Gedeelde opslag in Supabase: elke kaart is een rij met de velden in data.
function supaStore(sb) {
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  let timer;
  return {
    shared: true,
    start(onData, onError) {
      const load = async () => {
        try {
          onData(ok(await sb.from("klusbord_cards").select("id,data")).map(r => ({ ...r.data, id: r.id })));
        } catch (e) { onError("Kon de klussen niet laden. Controleer je verbinding en herlaad de pagina."); console.error(e); }
      };
      const soon = () => { clearTimeout(timer); timer = setTimeout(load, 300); };
      load();
      // Bij (her)verbinden opnieuw laden, zodat gemiste wijzigingen er ook in komen.
      sb.channel("klusbord").on("postgres_changes", { event: "*", schema: "public", table: "klusbord_cards" }, soon)
        .subscribe(s => { if (s === "SUBSCRIBED") soon(); });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) soon(); });
    },
    async save({ id, ...data }) { ok(await sb.from("klusbord_cards").upsert({ id, data, updated_at: new Date().toISOString() })); },
    async remove(id) { ok(await sb.from("klusbord_cards").delete().eq("id", id)); },
    watchSettings(cb) {
      const load = async () => {
        try { cb((ok(await sb.from("klusbord_settings").select("data").eq("id", "main").maybeSingle()) || {}).data || {}); } catch (e) { console.error(e); }
      };
      load();
      sb.channel("klusbord-settings").on("postgres_changes", { event: "*", schema: "public", table: "klusbord_settings" }, load).subscribe();
    },
    // Losse benodigdheden staan als eigen rijen (item:<id>) in dezelfde tabel, zodat twee mensen tegelijk kunnen toevoegen.
    watchItems(cb) {
      const load = async () => {
        try { cb(ok(await sb.from("klusbord_settings").select("id,data").like("id", "item:%")).map(r => ({ ...r.data, id: r.id.slice(5) }))); }
        catch (e) { showStatus("Kon de losse benodigdheden niet laden. Herlaad de pagina."); console.error(e); }
      };
      load();
      sb.channel("klusbord-items").on("postgres_changes", { event: "*", schema: "public", table: "klusbord_settings" }, load)
        .subscribe(s => { if (s === "SUBSCRIBED") load(); });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
    },
    // Foto's: gegevens in klusbord_photos, bestanden in een besloten bucket. null = uitbreiding nog niet geïnstalleerd.
    watchPhotos(cb) {
      let on = false;
      const load = async () => {
        const { data, error } = await sb.from("klusbord_photos").select("*").order("created_at");
        if (error) { console.error(error); if (!on) cb(null); return; }
        cb(data);
        if (on) return;
        on = true;
        sb.channel("klusbord-photos").on("postgres_changes", { event: "*", schema: "public", table: "klusbord_photos" }, load)
          .subscribe(s => { if (s === "SUBSCRIBED") load(); });
      };
      load();
      document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
    },
    async addPhoto(row, big, small) {
      const b = sb.storage.from(BUCKET), o = { contentType: "image/jpeg", cacheControl: "31536000" };
      try {
        ok(await b.upload(row.path, big, o)); ok(await b.upload(row.thumb, small, o));
        ok(await sb.from("klusbord_photos").insert(row));
      } catch (e) { await b.remove([row.path, row.thumb]).catch(() => {}); throw e; }
    },
    async movePhoto(id, kind) { ok(await sb.from("klusbord_photos").update({ kind }).eq("id", id)); },
    async removePhoto(p) {
      ok(await sb.from("klusbord_photos").delete().eq("id", p.id));
      ok(await sb.storage.from(BUCKET).remove([p.path, p.thumb]));
    },
    async photoUrls(paths) { return ok(await sb.storage.from(BUCKET).createSignedUrls(paths, 3600)); },
    watchPeople(cb) {
      const load = async () => {
        const { data, error } = await sb.rpc("klusbord_people");
        if (error) console.error(error); else cb(data);   // zonder update-3-personen.sql blijft koppelen verborgen
      };
      load();
      document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
    },
    async log(before) {
      let q = sb.from("klusbord_log").select("*").order("id", { ascending: false }).limit(LOG_PAGE);
      if (before) q = q.lt("id", before);
      return ok(await q);
    },
    async saveItem({ id, ...data }) { ok(await sb.from("klusbord_settings").upsert({ id: "item:" + id, data })); },
    async removeItem(id) { ok(await sb.from("klusbord_settings").delete().eq("id", "item:" + id)); },
    async saveSettings(data) { ok(await sb.from("klusbord_settings").upsert({ id: "main", data })); },
  };
}

// Optimistisch bijwerken, dan opslaan.
async function put(card, before) {
  const i = cards.findIndex(c => c.id === card.id);
  if (i < 0) cards.push(card); else cards[i] = card;
  pushUndo(before ?? null, card);
  render();
  try { await store.save(card); } catch (e) { showStatus("Opslaan mislukt. Probeer het opnieuw."); console.error(e); }
}
async function drop(id) {
  const before = cards.find(c => c.id === id);
  if (!before) return;
  cards = cards.filter(c => c.id !== id);
  pushUndo(before, null);
  render();
  toast(`“${before.title}” verwijderd`);
  try { await store.remove(id); } catch (e) { showStatus("Verwijderen mislukt."); console.error(e); }
}

// ---------- Ongedaan maken ----------
const undoStack = [];
function pushUndo(before, after) { undoStack.push({ before: before && { ...before }, after: after && { ...after } }); if (undoStack.length > 50) undoStack.shift(); $("undo").disabled = false; }
async function undo() {
  const u = undoStack.pop();
  $("undo").disabled = !undoStack.length;
  if (!u) return;
  if (u.item) await putItem(u.after, u.before);
  else if (u.before) {
    const i = cards.findIndex(c => c.id === u.before.id);
    if (i < 0) cards.push(u.before); else cards[i] = u.before;
    render(); await store.save(u.before).catch(console.error);
  } else if (u.after) {
    cards = cards.filter(c => c.id !== u.after.id);
    render(); await store.remove(u.after.id).catch(console.error);
  }
  $("toast").hidden = true;
}

// ---------- Weergave ----------
// Personen met toegang; null zolang de namen niet beschikbaar zijn. me = eigen gebruikers-id.
let people = null, me = null;
const personName = id => ((people || []).find(p => p.user_id === id) || {}).name || "Onbekend";
const assignedOf = c => Array.isArray(c.assigned) ? c.assigned : [];
function peopleChips(c) {
  return people ? assignedOf(c).map(id => `<span class="chip person${id === me ? " me" : ""}">${id === me ? "Voor jou" : esc(personName(id))}</span>`).join("") : "";
}
function renderPeople() {
  $("mine").hidden = $("f-person").hidden = !people;
  if (!people) return;
  const n = cards.filter(c => c.status !== "done" && assignedOf(c).includes(me)).length;
  $("mine-n").textContent = n; $("mine").classList.toggle("alert", n > 0);
  $("mine").setAttribute("aria-pressed", String(state.person === me));
  $("f-person").hidden = state.view === "logboek";
  $("f-person").innerHTML = `<option value="">Alle personen</option>` + [...people].sort((a, b) => (b.user_id === me) - (a.user_id === me)).map(p => `<option value="${esc(p.user_id)}">${p.user_id === me ? "Voor mij" : `Voor ${esc(p.name)}`}</option>`).join("") + `<option value="none">Nog niemand</option>`;
  $("f-person").value = state.person;
}
const state = { person: "", view: "bord", phase: "", room: "", who: "-", house: "", q: "" };
function visible(search = true) {
  const q = search ? state.q.trim().toLowerCase() : "";
  return cards.filter(c =>
    (!state.phase || c.phase === state.phase) &&
    (!state.house || (c.house || "nieuw") === state.house) &&
    (!state.room || roomsOf(c).includes(state.room) || roomsOf(c).includes(WHOLE)) &&
    (state.who === "-" || (c.who || "") === state.who) &&
    (!state.person || (state.person === "none" ? !assignedOf(c).length : assignedOf(c).includes(state.person))) &&
    (!q || `${c.title} ${roomsOf(c).join(" ")} ${c.notes || ""}`.toLowerCase().includes(q)));
}
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
// Bord: klussen met een startdatum op datum (eerstvolgende bovenaan), daarna de rest in eigen volgorde.
const byDate = (a, b) => {
  const da = a.start || "", db = b.start || "";
  if (da && db) return da.localeCompare(db) || (a.end || "").localeCompare(b.end || "") || byOrder(a, b);
  if (da || db) return da ? -1 : 1;
  return byOrder(a, b);
};

function render() {
  hideTip();
  renderFigures();
  renderNeedsCount();
  renderPeople();
  renderRooms();
  if (state.view === "bord") renderBoard();
  else if (state.view === "tijdlijn") { renderTimeline(); renderLoad(); }
  else if (state.view === "logboek") renderLog();
  else renderShopping();
}

function renderFigures() {
  const sum = list => list.reduce((s, c) => s + cost(c), 0);
  const voor = cards.filter(c => c.phase === "voor");
  const open = voor.filter(c => c.status !== "done");
  const done = voor.length - open.length;
  const unplanned = voor.filter(c => !c.start || !c.end).length;
  const spent = cards.reduce((s, c) => s + spentOf(c), 0);
  const os = cards.map(orderState).filter(Boolean);
  const late = os.filter(o => o.level === "late").length, soon = os.filter(o => o.level === "soon").length;
  const need = voor.filter(c => c.status !== "done").reduce((s, c) => s + ownHours(c), 0);
  const avail = Math.round(hoursPerWeek() * days(KEYS, MOVE) / 7);
  const figs = [
    [fmtE.format(sum(voor)), "budget vóór verhuizing", ""],
    [fmtE.format(spent), `uitgegeven van ${fmtE.format(sum(cards))} begroot`, spent > sum(cards) ? "bad" : ""],
    [fmtE.format(cards.reduce((s, c) => s + saving(c), 0)), "bespaard door zelf te doen", ""],
    [`${done} van ${voor.length}`, "klussen vóór verhuizing klaar", ""],
    [late ? `${late} te laat` : `${soon}`, late ? `bestellen of aanvragen, ${soon} binnen 2 weken` : "bestellen of aanvragen binnen 2 weken", late ? "bad" : soon ? "warn" : ""],
    [`${need} u`, `eigen uren vóór verhuizing, ${avail} u beschikbaar`, need > avail ? "bad" : ""],
  ];
  $("figures").innerHTML = figs.map(([v, l, k]) => `<div class="fig ${k}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");
}

function renderRooms() {
  const extra = [...new Set(cards.flatMap(roomsOf))].filter(r => !ALL_ROOMS.includes(r));
  const sel = $("f-room"), cur = sel.value;
  sel.innerHTML = `<option value="">Alle ruimtes</option>` +
    ROOM_GROUPS.filter(g => g[0]).map(([g, rs]) => `<optgroup label="${esc(g)}">${rs.map(r => `<option>${esc(r)}</option>`).join("")}</optgroup>`).join("") +
    (extra.length ? `<optgroup label="Overig">${extra.map(r => `<option>${esc(r)}</option>`).join("")}</optgroup>` : "");
  sel.value = [...ALL_ROOMS, ...extra].includes(cur) ? cur : "";
}

function orderChip(c) {
  const o = orderState(c);
  if (!o) return c.orderBy && c.ordered ? `<span class="chip ok">besteld</span>` : "";
  const t = o.level === "late" ? `bestellen: ${Math.abs(o.n)} d te laat` : `bestellen vóór ${fmtD.format(o.d)}`;
  return `<span class="chip ord ${o.level}">${esc(t)}</span>`;
}
function roomChips(c) {
  const rs = roomsOf(c);
  return rs.slice(0, 2).map(r => `<span class="chip">${esc(r.replace(/ \(.*\)$/, ""))}</span>`).join("") + (rs.length > 2 ? `<span class="chip" title="${esc(rs.join(", "))}">+${rs.length - 2}</span>` : "");
}
// Onderdelen op de kaart waar je op kunt klikken zonder de klus te openen, hebben data-act.
const linksOf = c => Array.isArray(c.links) ? c.links : [];
const videosOf = c => linksOf(c).filter(l => embedOf(l.url));
function videoChip(c) {
  const n = videosOf(c).length;
  return n ? `<button type="button" class="chip vid" data-act="video">▶ ${n === 1 ? "video" : `${n} video's`}</button>` : "";
}
// Websites openen direct vanaf de kaart; de rest staat in het bewerkscherm.
function siteChips(c) {
  const ls = linksOf(c).filter(l => safeUrl(l.url) && !embedOf(l.url));
  return ls.slice(0, 3).map(l => `<a class="chip vid site" data-act="link" draggable="false" target="_blank" rel="noopener noreferrer" href="${esc(safeUrl(l.url))}" title="${esc(l.url)}"><span>${esc(linkLabel(l))}</span> ↗</a>`).join("") + (ls.length > 3 ? `<span class="chip">+${ls.length - 3} links</span>` : "");
}
let photos = null;   // null zolang foto's niet beschikbaar zijn
const photosOf = id => (photos || []).filter(p => p.card_id === id);
function photoIcon(c) {
  if (!photos) return "";
  const n = photosOf(c.id).length;
  return `<button type="button" class="note-i ph-i${n ? " has" : ""}" data-act="photos" aria-label="${n ? `${n} foto's bekijken` : "Foto toevoegen"}" title="Foto's"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 5h2.500l1-2h5l1 2H14v8H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8.800" r="2.300" fill="none" stroke="currentColor" stroke-width="1.400"/></svg>${n || ""}</button>`;
}
function noteIcon(c) {
  return String(c.notes || "").trim() ? `<button type="button" class="note-i" data-act="note" aria-label="Notitie lezen"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 2h10v8l-4 4H3zM9 14v-4h4M5.5 5.5h5M5.5 8h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg></button>` : "";
}
const subsOf = c => Array.isArray(c.subtasks) ? c.subtasks : [];
const matsOf = c => Array.isArray(c.materials) ? c.materials : [];
const CART = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 6h12l-1.3 7.5H3.300zM5 6l2-4M11 6 9 2M6.200 8.500v2.500M9.800 8.500v2.500" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const openLists = new Set();   // uitgeklapte lijstjes op kaarten, als "id/soort"
// Afvinklijst op de kaart: subtaken (done) of materialen (bought).
const LISTS = {
  subtasks: { of: subsOf, flag: "done", text: s => s.title, label: (d, n) => `${d} van ${n} ${n === 1 ? "subtaak" : "subtaken"}` },
  materials: { of: matsOf, flag: "bought", text: m => `${num(m.qty) ? `${m.qty}× ` : ""}${m.name}`, label: (d, n) => `${CART} ${d} van ${n} in huis` },
};
function checklistHTML(c, kind) {
  const L = LISTS[kind], items = L.of(c), done = items.filter(s => s[L.flag]).length, open = openLists.has(`${c.id}/${kind}`);
  if (!items.length) return "";
  return `<div class="subs"><button type="button" class="sub-t${done === items.length ? " all" : ""}" data-act="list" data-kind="${kind}" aria-expanded="${open}">
      <span>${L.label(done, items.length)}</span><i><b style="width:${(done / items.length) * 100}%"></b></i><span aria-hidden="true">${open ? "▴" : "▾"}</span></button>
    ${open ? `<div class="sub-l" data-act="none">${items.map((s, i) => `<label class="${s[L.flag] ? "done" : ""}"><input type="checkbox" class="s-sub" data-kind="${kind}" data-i="${i}"${s[L.flag] ? " checked" : ""}><span>${esc(L.text(s))}</span></label>`).join("")}</div>` : ""}</div>`;
}
function cardHTML(c) {
  const s = statusOf(c.status), a = parse(c.start), b = parse(c.end);
  const when = a ? (b && +b !== +a ? `${fmtD.format(a)} – ${fmtD.format(b)}` : fmtD.format(a)) : "";
  return `<article class="card${c.status === "done" ? " done" : ""}" data-id="${esc(c.id)}" style="--c:${s.c}" tabindex="0">
    <div class="t">${esc(c.title)}</div>
    <div class="meta">${peopleChips(c)}${roomChips(c)}<span class="chip house h-${esc(c.house || "nieuw")}">${esc(HOUSES[c.house || "nieuw"] || c.house)}</span>${c.phase === "na" ? `<span class="chip na">na verhuizing</span>` : c.phase === "pre" ? `<span class="chip na">vóór sleutels</span>` : ""}${when ? `<span>${esc(when)}</span>` : ""}${cost(c) ? `<span>${esc(fmtE.format(cost(c)))}</span>` : ""}${orderChip(c)}${num(c.hours) && c.who !== "laten" ? `<span>${esc(num(c.hours))} u</span>` : ""}${spentOf(c) ? `<span class="${spentOf(c) > cost(c) && cost(c) ? "over" : ""}">${esc(fmtE.format(spentOf(c)))} uitgegeven</span>` : ""}${videoChip(c)}${siteChips(c)}${c.who || hasCost(c) ? `<span class="chip who ${esc(c.who || "open")}">${esc(WHO[c.who || ""] || "Nog kiezen")}</span>` : ""}${noteIcon(c)}${photoIcon(c)}</div>${checklistHTML(c, "subtasks")}${checklistHTML(c, "materials")}
  </article>`;
}

function renderBoard() {
  const list = visible();
  $("view-bord").innerHTML = STATUSES.map(s => {
    const items = list.filter(c => (c.status || "todo") === s.id).sort(byDate);
    return `<div class="col" data-status="${s.id}">
      <h2><i style="background:${s.c}"></i>${esc(s.name)}<small>${items.length}</small></h2>
      <div class="list">${items.map(cardHTML).join("")}</div>
      <button class="addcol" data-add="${s.id}">+ Klus toevoegen</button>
    </div>`;
  }).join("");
}

function renderTimeline() {
  const list = visible();
  const planned = list.filter(c => parse(c.start) && parse(c.end)).sort((a, b) => parse(a.start) - parse(b.start) || byOrder(a, b));
  const unplanned = list.filter(c => !(parse(c.start) && parse(c.end))).sort(byOrder);
  const starts = planned.map(c => parse(c.start)), ends = planned.map(c => parse(c.end));
  TL_START = monday(new Date(Math.min(addDays(KEYS, -3), ...starts)));
  TL_END = addDays(monday(new Date(Math.max(MOVE, ...ends))), 7);
  const total = days(TL_START, TL_END);
  const pct = d => (days(TL_START, d) / total) * 100;
  let weeks = "", grid = "";
  const every = total / 7 > 12 ? 2 : 1;
  for (let d = TL_START, i = 0; d < TL_END; d = addDays(d, 7), i++) {
    weeks += `<span class="wk" style="left:${pct(d)}%">${i % every ? "" : esc(fmtD.format(d))}</span>`;
    grid += `<i style="left:${pct(d)}%"></i>`;
  }
  const ms = [[KEYS, "Sleutels", ""], [MOVE, "Huis weg", " end"]].map(([d, l, e]) => `<div class="ms${e}" style="left:${pct(d)}%"><span>${l}</span></div>`).join("");
  let rows = `<div class="nm hd"></div><div class="lane hd">${weeks}${ms}</div>`;
  for (const c of planned) {
    const a = parse(c.start), b = parse(c.end), s = statusOf(c.status);
    const left = pct(a), width = Math.max(((days(a, b) + 1) / total) * 100, 0.8);
    const out = b < TL_START || a >= TL_END ? " out" : "";
    rows += `<div class="nm"><button data-edit="${esc(c.id)}" title="${esc(c.title)}">${esc(c.title)}</button></div>
      <div class="lane"><div class="grid">${grid}</div><div class="ms" style="left:${pct(KEYS)}%"></div><div class="ms" style="left:${pct(MOVE)}%"></div>
      <div class="bar-t${out}" data-id="${esc(c.id)}" style="left:${left}%;width:${width}%;--c:${s.c}" title="${esc(c.title)}: ${esc(fmtD.format(a))} – ${esc(fmtD.format(b))}"><span class="rs"></span></div><span class="bar-l" style="left:${left + width}%">${esc(+a === +b ? fmtD.format(a) : `${fmtD.format(a)} – ${fmtD.format(b)}`)}</span></div>`;
  }
  $("tl").innerHTML = `<div class="tl">${rows}</div>`;
  $("unplanned").innerHTML = unplanned.map(cardHTML).join("") || `<p class="hint">Alles is ingepland.</p>`;
  $("unplanned-n").textContent = `(${unplanned.length})`;
}

// Benodigdheden: materialen van alle klussen plus losse spullen die niet bij een klus horen.
let items = [];
const needText = m => `${m.name || ""} ${m.shop || ""} ${m.artnr || ""}`.toLowerCase();
function needRows() {
  const q = state.q.trim().toLowerCase(), hit = m => !q || needText(m).includes(q);
  const match = new Set(visible().map(c => c.id)), rows = [];
  for (const c of visible(false)) matsOf(c).forEach((m, i) => { if (match.has(c.id) || hit(m)) rows.push({ c, m, i }); });
  for (const m of items) if (hit(m)) rows.push({ m });
  return rows;
}
function renderNeedsCount() {
  const n = [...cards.flatMap(matsOf), ...items].filter(m => !m.bought).length;
  $("needs-n").textContent = n; $("needs-n").hidden = !n;
}
function renderShopping() {
  const onlyOpen = $("s-open").checked, all = needRows();
  const rows = all.filter(r => !onlyOpen || !r.m.bought);
  const groups = {};
  for (const r of rows) (groups[r.m.shop || "Nog geen winkel"] ||= []).push(r);
  const total = sumBy(all.filter(r => !r.m.bought), r => (num(r.m.qty) || 1) * (num(r.m.price) || 0));
  $("s-total").textContent = total ? `Nog te kopen: ${fmtE.format(total)}` : "";
  $("shoplist").innerHTML = Object.keys(groups).sort((a, b) => a.localeCompare(b, "nl")).map(g => `<h3 class="sg">${esc(g)}</h3>
    <table class="shop stack"><thead><tr><th>In huis</th><th>Wat</th><th>Art.nr.</th><th>Aantal</th><th>Prijs</th><th>Klus</th><th></th></tr></thead><tbody>
    ${groups[g].map(({ c, m, i }) => `<tr class="${m.bought ? "bought" : ""}">
      <td><input type="checkbox" class="s-buy" data-id="${esc(c ? c.id : m.id)}"${c ? ` data-i="${i}"` : ""} ${m.bought ? "checked" : ""} aria-label="${esc(m.name)} in huis"></td>
      <td>${c ? esc(m.name) : `<button class="linkish" data-item="${esc(m.id)}" title="Wijzigen">${esc(m.name)}</button>`}</td><td>${esc(m.artnr || "")}</td><td>${esc(m.qty ?? "")}</td>
      <td>${num(m.price) ? esc(fmtE.format(num(m.price) * (num(m.qty) || 1))) : ""}</td>
      <td>${c ? `<button class="linkish" data-edit="${esc(c.id)}">${esc(c.title)}</button>` : "Los"}</td>
      <td><button class="n-del" data-del="${esc(c ? c.id : m.id)}"${c ? ` data-i="${i}"` : ""} aria-label="${esc(m.name)} verwijderen">×</button></td></tr>`).join("")}
    </tbody></table>`).join("") || `<p class="hint">${all.length ? "Je hebt alles in huis." : "Nog niets op de lijst. Voeg hierboven iets toe, of zet materialen bij een klus."}</p>`;
  const sel = $("n-card"), v = sel.value;
  sel.innerHTML = `<option value="">Los, niet bij een klus</option>` + [...cards].sort((a, b) => String(a.title).localeCompare(b.title, "nl")).map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("");
  sel.value = cards.some(c => c.id === v) ? v : "";
  $("shops").innerHTML = [...new Set([...cards.flatMap(matsOf), ...items].map(m => m.shop).filter(Boolean))].sort().map(x => `<option value="${esc(x)}">`).join("");
}
// Losse spullen bewaren; before/after leeg betekent nieuw/verwijderd.
async function putItem(before, after) {
  const id = (after || before).id;
  items = after ? (items.some(x => x.id === id) ? items.map(x => x.id === id ? after : x) : [...items, after]) : items.filter(x => x.id !== id);
  render();
  try { await (after ? store.saveItem(after) : store.removeItem(id)); } catch (e) { showStatus("Opslaan mislukt. Probeer het opnieuw."); console.error(e); }
}
function changeItem(before, after) { undoStack.push({ item: true, before, after }); $("undo").disabled = false; return putItem(before, after); }
document.addEventListener("change", e => {
  const b = e.target.closest(".s-buy");
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.i === undefined) { const it = items.find(x => x.id === id); if (it) changeItem(it, { ...it, bought: b.checked }); return; }
  const before = cards.find(c => c.id === id);
  if (before) put({ ...before, materials: matsOf(before).map((m, i) => i === Number(b.dataset.i) ? { ...m, bought: b.checked } : m) }, before);
});
let editItem = null;
function resetNeedForm() {
  editItem = null; $("nf").reset();
  $("nf-h").textContent = "Iets toevoegen"; $("nf-ok").textContent = "Toevoegen"; $("nf-x").hidden = true;
}
$("nf-x").addEventListener("click", resetNeedForm);
$("nf").addEventListener("submit", e => {
  e.preventDefault();
  const n = id => $(id).value === "" ? null : Math.max(0, Number($(id).value));
  const old = editItem && items.find(x => x.id === editItem), cardId = $("n-card").value;
  const m = { artnr: "", bought: false, ...old, name: $("n-name").value.trim(), qty: n("n-qty"), price: n("n-price"), shop: $("n-shop").value.trim() };
  if (!m.name || !store) return;
  const c = cardId && cards.find(x => x.id === cardId);
  if (c) {
    if (old) changeItem(old, null);
    const { id, ...rest } = m;
    put({ ...c, materials: [...matsOf(c), rest] }, c);
  } else changeItem(old || null, { ...m, id: old ? old.id : uid() });
  toast(old ? `“${m.name}” gewijzigd` : `“${m.name}” toegevoegd`);
  resetNeedForm(); $("n-card").value = c ? c.id : ""; $("n-name").focus();
});
$("shoplist").addEventListener("click", e => {
  const ed = e.target.closest("[data-item]"), del = e.target.closest("[data-del]");
  if (ed) {
    const m = items.find(x => x.id === ed.dataset.item);
    if (!m) return;
    editItem = m.id;
    $("n-name").value = m.name; $("n-qty").value = m.qty ?? ""; $("n-price").value = m.price ?? ""; $("n-shop").value = m.shop || ""; $("n-card").value = "";
    $("nf-h").textContent = "Wijzigen"; $("nf-ok").textContent = "Opslaan"; $("nf-x").hidden = false;
    $("nf").scrollIntoView({ block: "nearest" }); $("n-name").focus();
  } else if (del) {
    const id = del.dataset.del;
    if (del.dataset.i === undefined) {
      const m = items.find(x => x.id === id);
      if (!m) return;
      if (editItem === id) resetNeedForm();
      changeItem(m, null); toast(`“${m.name}” verwijderd`);
    } else {
      const c = cards.find(x => x.id === id), k = Number(del.dataset.i);
      if (!c) return;
      put({ ...c, materials: matsOf(c).filter((_, i) => i !== k) }, c); toast(`“${matsOf(c)[k].name}” verwijderd`);
    }
  }
});
function shoppingText() {
  return needRows().filter(r => !r.m.bought).map(({ c, m }) => `- ${m.qty ? m.qty + "× " : ""}${m.name}${m.artnr ? " (art. " + m.artnr + ")" : ""}${m.shop ? ", " + m.shop : ""}${c ? ` [${c.title}]` : ""}`).join("\n");
}

function renderLoad() {
  // Eigen uren van zelf- en deels-zelfklussen, gelijk verdeeld over de dagen van de klus.
  const per = new Map();
  const start = monday(KEYS), end = addDays(monday(MOVE), 7);
  for (let d = start; d < end; d = addDays(d, 7)) per.set(+d, 0);
  for (const c of visible()) {
    const h = ownHours(c), a = parse(c.start), b = parse(c.end);
    if (!h || !a || !b || c.status === "done") continue;
    const n = days(a, b) + 1;
    for (let d = a; d <= b; d = addDays(d, 1)) { const w = +monday(d); if (per.has(w)) per.set(w, per.get(w) + h / n); }
  }
  const cap = hoursPerWeek();
  const max = Math.max(cap * 1.5, ...per.values()) || 1;
  $("load").innerHTML = [...per].map(([w, h]) => `<div class="lw"><span class="lwl">${esc(fmtD.format(new Date(w)))}</span>
    <div class="lwb"><i style="width:${(h / max) * 100}%" class="${h > cap ? "over" : ""}"></i><b style="left:${(cap / max) * 100}%"></b></div>
    <span class="lwv ${h > cap ? "over" : ""}">${Math.round(h)} u</span></div>`).join("");
  if (document.activeElement !== $("s-hpw")) $("s-hpw").value = cap;
}

function setView(v) {
  state.view = v;
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-selected", String(b.dataset.view === v));
  $("view-bord").hidden = v !== "bord";
  $("view-tijdlijn").hidden = v !== "tijdlijn";
  $("view-boodschappen").hidden = v !== "boodschappen";
  $("view-logboek").hidden = v !== "logboek";
  for (const f of document.querySelectorAll(".filters select:not(#f-person)")) f.hidden = v === "logboek";
  if (v === "logboek") loadLog();
  if (location.hash !== "#" + v) history.replaceState(null, "", "#" + v);
  render();
}

// ---------- Bewerken ----------
let editing = null;
function openEditor(card, preset = {}) {
  editing = card ? { ...card } : { id: uid(), title: "", rooms: [], phase: "voor", house: "nieuw", status: "todo", start: null, end: null, who: "", material: null, labor: null, notes: "", ...preset, isNew: true };
  $("dlg-title").textContent = card ? "Klus bewerken" : "Nieuwe klus";
  $("e-title").value = editing.title || "";
  $("e-status").innerHTML = STATUSES.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("e-status").value = editing.status || "todo";
  $("e-phase").value = editing.phase || "voor";
  $("e-house").value = editing.house || "nieuw";
  renderRoomPicker(roomsOf(editing));
  $("e-people-f").hidden = !people;
  $("e-people").innerHTML = (people || []).map(p => `<label class="pick"><input type="checkbox" value="${esc(p.user_id)}"${assignedOf(editing).includes(p.user_id) ? " checked" : ""}><span>${esc(p.name)}${p.user_id === me ? " (jij)" : ""}</span></label>`).join("");
  renderLinks(Array.isArray(editing.links) ? editing.links : []);
  $("e-orderby").value = editing.orderBy || "";
  $("e-ordered").checked = !!editing.ordered;
  $("e-hours").value = editing.hours ?? "";
  $("e-helpers").value = (editing.helpers || []).join(", ");
  matEd.render(editing.materials || []);
  expEd.render(editing.expenses || []);
  subEd.render(subsOf(editing));
  syncExtra();
  $("e-who").value = editing.who || "";
  // Oude kaarten zonder uitsplitsing: zet het oude budget bij arbeid zodat er niets verdwijnt.
  const legacy = num(editing.material) === null && num(editing.labor) === null;
  $("e-material").value = legacy ? "" : editing.material ?? "";
  $("e-labor").value = legacy ? editing.budget ?? "" : editing.labor ?? "";
  syncWho();
  $("e-start").value = editing.start || "";
  $("e-end").value = editing.end || "";
  $("e-notes").value = editing.notes || "";
  $("e-del").hidden = !card;
  $("e-photos").hidden = !card || !photos;
  if (card && photos) $("e-photos").textContent = photosOf(card.id).length ? `Foto's bekijken of toevoegen (${photosOf(card.id).length})` : "Foto's toevoegen";
  document.documentElement.classList.add("modal");
  $("dlg").showModal();
  if (!card) $("e-title").focus(); else $("dlg").scrollTop = 0;
}
$("form").addEventListener("submit", e => {
  e.preventDefault();
  if (!editing) return;
  const before = editing.isNew ? null : cards.find(c => c.id === editing.id);
  let start = $("e-start").value || null, end = $("e-end").value || null;
  if (start && !end) end = start;
  if (end && !start) start = end;
  if (start && end && end < start) [start, end] = [end, start];
  const status = $("e-status").value;
  const card = {
    id: editing.id, title: $("e-title").value.trim() || "Naamloze klus", rooms: pickedRooms(), room: pickedRooms().join(", "), links: readLinks(),
    orderBy: $("e-orderby").value || null, ordered: $("e-ordered").checked,
    hours: $("e-hours").value === "" ? null : Math.max(0, Number($("e-hours").value)),
    helpers: $("e-helpers").value.split(",").map(x => x.trim()).filter(Boolean),
    materials: matEd.read().filter(m => m.name), expenses: expEd.read(), subtasks: subEd.read().filter(s => s.title),
    phase: $("e-phase").value, house: $("e-house").value, status, start, end,
    who: $("e-who").value,
    assigned: people ? [...$("e-people").querySelectorAll("input:checked")].map(i => i.value) : assignedOf(editing),
    material: $("e-material").value === "" ? null : Math.max(0, Number($("e-material").value)),
    labor: $("e-labor").value === "" ? null : Math.max(0, Number($("e-labor").value)),
    notes: $("e-notes").value.trim(),
    order: before && before.status === status ? before.order : nextOrder(status),
  };
  // Alleen velden die hier veranderd zijn overnemen, zodat je niet overschrijft wat iemand anders intussen aanpaste.
  if (before) for (const k of Object.keys(card)) if (k !== "id" && k !== "order" && canon(card[k]) === canon(editing[k])) card[k] = before[k];
  if (before) card.order = before.status === card.status ? before.order : nextOrder(card.status);
  const full = before ? { ...before, ...card } : card;
  full.budget = cost(full);
  $("dlg").close(); editing = null;
  put(full, before);
});
// Links per klus: websites, winkels en video's. "gamma.nl" wordt https://gamma.nl; alleen http(s) wordt klikbaar.
const fixUrl = u => { const t = String(u || "").trim(); return /^[\w-]+(\.[\w-]+)+([/?#:]\S*)?$/.test(t) ? "https://" + t : t; };
function safeUrl(u) {
  const t = fixUrl(u);
  if (!/^https?:\/\/\S+$/i.test(t)) return null;
  try { new URL(t); return t; } catch (e) { return null; }
}
const linkLabel = l => l.title || (safeUrl(l.url) ? new URL(safeUrl(l.url)).hostname.replace(/^www\./, "") : l.url);
// Herkent YouTube (ook Shorts) en Vimeo; geeft het adres van de ingesloten speler, anders null.
function embedOf(url) {
  const s = safeUrl(url);
  if (!s) return null;
  let u; try { u = new URL(s); } catch (e) { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, ""), p = u.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? p[0] : p[0] === "watch" ? u.searchParams.get("v") : ["shorts", "embed", "live"].includes(p[0]) ? p[1] : null;
    if (!/^[\w-]{11}$/.test(id || "")) return null;
    const t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get("t") || u.searchParams.get("start") || "");
    const start = t ? (t[1] || 0) * 3600 + (t[2] || 0) * 60 + Number(t[3] || 0) : 0;
    return { src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${start ? `&start=${start}` : ""}`, tall: p[0] === "shorts" };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const i = p.findIndex(x => /^\d+$/.test(x));
    if (i < 0) return null;
    const h = /^[0-9a-f]+$/.test(p[i + 1] || "") ? p[i + 1] : u.searchParams.get("h");
    return { src: `https://player.vimeo.com/video/${p[i]}?autoplay=1&dnt=1${h ? `&h=${encodeURIComponent(h)}` : ""}`, tall: false };
  }
  return null;
}
function openVideo(links, title) {
  const show = i => {
    const l = links[i], em = embedOf(l.url), box = $("v-frame");
    $("v-title").textContent = l.title || title || "Video";
    box.className = em ? (em.tall ? "tall" : "wide") : "";
    if (em) {
      const f = document.createElement("iframe");
      f.src = em.src; f.title = $("v-title").textContent; f.allowFullscreen = true;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.referrerPolicy = "strict-origin-when-cross-origin";   // zonder referrer weigert YouTube (fout 153)
      box.replaceChildren(f);
    } else box.innerHTML = `<p class="hint">Deze link kan niet binnen het bord worden afgespeeld.</p>`;
    const u = safeUrl(l.url), a = $("v-ext");
    a.hidden = !u; if (u) a.href = u; else a.removeAttribute("href");
    $("v-list").innerHTML = links.length > 1 ? links.map((x, n) => `<button type="button" data-v="${n}" aria-pressed="${n === i}">${n + 1}. ${esc(linkLabel(x))}</button>`).join("") : "";
  };
  $("v-list").onclick = e => { const b = e.target.closest("[data-v]"); if (b) show(Number(b.dataset.v)); };
  show(0);
  document.documentElement.classList.add("modal");
  $("vid").showModal();
}
$("v-close").addEventListener("click", () => $("vid").close());
$("vid").addEventListener("click", e => { if (e.target === $("vid")) $("vid").close(); });
$("vid").addEventListener("close", () => { $("v-frame").replaceChildren(); if (!$("dlg").open) document.documentElement.classList.remove("modal"); });
function linkRow(l = { url: "", title: "" }) {
  const row = document.createElement("div");
  row.className = "lrow";
  row.innerHTML = `<input class="l-url" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="bijv. gamma.nl of een YouTube-link" aria-label="Link">
    <input class="l-title" placeholder="Naam (optioneel)" aria-label="Omschrijving" maxlength="100">
    <button type="button" class="l-play">▶ Kijken</button>
    <a class="l-open" target="_blank" rel="noopener noreferrer">Openen</a>
    <button type="button" class="l-del" aria-label="Link verwijderen">×</button>`;
  row.querySelector(".l-url").value = l.url || "";
  row.querySelector(".l-title").value = l.title || "";
  const sync = () => { const u = safeUrl(row.querySelector(".l-url").value); const a = row.querySelector(".l-open"); if (u) { a.href = u; a.hidden = false; } else { a.removeAttribute("href"); a.hidden = true; } const v = !!embedOf(u); row.querySelector(".l-play").hidden = !v; if (v) a.hidden = true; };
  row.querySelector(".l-url").addEventListener("input", sync);
  row.querySelector(".l-play").addEventListener("click", () => openVideo([{ url: row.querySelector(".l-url").value.trim(), title: row.querySelector(".l-title").value.trim() }], $("e-title").value));
  row.querySelector(".l-del").addEventListener("click", () => row.remove());
  sync();
  return row;
}
// Eenvoudige rij-editor voor lijsten (materialen, bonnetjes).
function rowEditor(boxId, addId, fields, onChange) {
  const box = $(boxId);
  const row = (item = {}) => {
    const r = document.createElement("div");
    r.className = "erow";
    r.style.gridTemplateColumns = fields.map(f => f.w).join(" ") + " 44px";
    for (const f of fields) {
      const i = document.createElement("input");
      i.dataset.k = f.k; i.placeholder = f.ph; i.setAttribute("aria-label", f.ph);
      if (f.type) { i.type = f.type; if (f.type === "number") { i.min = "0"; i.step = "any"; i.inputMode = "decimal"; } }
      if (f.type === "checkbox") i.checked = !!item[f.k]; else i.value = item[f.k] ?? "";
      i.addEventListener("input", onChange);
      r.appendChild(i);
    }
    const del = document.createElement("button");
    del.type = "button"; del.className = "l-del"; del.textContent = "×"; del.setAttribute("aria-label", "Regel verwijderen");
    del.addEventListener("click", () => { r.remove(); onChange(); });
    r.appendChild(del);
    return r;
  };
  $(addId).addEventListener("click", () => { const r = row(); box.appendChild(r); r.querySelector("input:not([type=checkbox])").focus(); onChange(); });
  return {
    render(items) { box.replaceChildren(...items.map(row)); },
    read() {
      return [...box.querySelectorAll(".erow")].map(r => {
        const o = {};
        for (const i of r.querySelectorAll("input")) {
          const f = fields.find(x => x.k === i.dataset.k);
          o[i.dataset.k] = f.type === "checkbox" ? i.checked : f.type === "number" ? (i.value === "" ? null : Number(i.value)) : i.value.trim();
        }
        return o;
      }).filter(o => o[fields[0].k] !== "" || o[fields[1].k]);
    },
  };
}
const matEd = rowEditor("e-mats", "e-addmat", [
  { k: "bought", ph: "In huis", type: "checkbox", w: "24px" },
  { k: "name", ph: "Materiaal of gereedschap", w: "minmax(0,2fr)" },
  { k: "artnr", ph: "Art.nr.", w: "minmax(0,1fr)" },
  { k: "qty", ph: "Aantal", type: "number", w: "64px" },
  { k: "price", ph: "€/st", type: "number", w: "72px" },
  { k: "shop", ph: "Winkel", w: "minmax(0,1fr)" },
], () => syncExtra());
const expEd = rowEditor("e-exps", "e-addexp", [
  { k: "desc", ph: "Omschrijving bon", w: "minmax(0,2fr)" },
  { k: "amount", ph: "€", type: "number", w: "90px" },
  { k: "date", ph: "Datum", type: "date", w: "minmax(0,1fr)" },
], () => syncExtra());
const subEd = rowEditor("e-subs", "e-addsub", [
  { k: "done", ph: "Klaar", type: "checkbox", w: "24px" },
  { k: "title", ph: "Subtaak", w: "minmax(0,1fr)" },
], () => {});
for (const [box, add] of [["e-subs", "e-addsub"], ["e-mats", "e-addmat"]]) $(box).addEventListener("keydown", e => {   // Enter: volgende regel in plaats van opslaan
  if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
  e.preventDefault();
  if (e.target.type !== "checkbox" && e.target.value.trim()) $(add).click();
});
function syncExtra() {
  const mats = matEd.read(), exps = expEd.read();
  const mt = sumBy(mats, m => (num(m.qty) || 0) * (num(m.price) || 0));
  $("e-mattotal").textContent = mt ? `Materialenlijst: ${fmtE.format(mt)}` : "";
  const sp = sumBy(exps, e => e.amount);
  const c = { who: $("e-who").value, material: $("e-material").value, labor: $("e-labor").value };
  $("e-spent").textContent = sp ? `Uitgegeven: ${fmtE.format(sp)} van ${fmtE.format(cost(c))} begroot` + (sp > cost(c) ? " (overschreden)" : "") : "";
}

function renderLinks(links) { const box = $("e-links"); box.replaceChildren(...links.map(linkRow)); }
const readLinks = () => [...$("e-links").querySelectorAll(".lrow")].map(r => ({ url: fixUrl(r.querySelector(".l-url").value), title: r.querySelector(".l-title").value.trim() })).filter(l => l.url);
$("e-addlink").addEventListener("click", () => { const r = linkRow(); $("e-links").appendChild(r); r.querySelector(".l-url").focus(); });

function renderRoomPicker(sel) {
  const extra = sel.filter(r => !ALL_ROOMS.includes(r));
  const groups = extra.length ? [...ROOM_GROUPS, ["Overig", extra]] : ROOM_GROUPS;
  $("e-rooms").innerHTML = groups.map(([g, rs]) => `${g ? `<div class="rg">${esc(g)}</div>` : ""}<div class="rp">${rs.map(r =>
    `<label class="pick"><input type="checkbox" value="${esc(r)}"${sel.includes(r) ? " checked" : ""}><span>${esc(r)}</span></label>`).join("")}</div>`).join("");
}
const pickedRooms = () => [...$("e-rooms").querySelectorAll("input:checked")].map(i => i.value);
// Hele huis sluit de losse ruimtes uit, en andersom.
$("e-rooms").addEventListener("change", e => {
  if (!e.target.checked) return;
  for (const i of $("e-rooms").querySelectorAll("input:checked"))
    if (i !== e.target && (i.value === WHOLE) !== (e.target.value === WHOLE)) i.checked = false;
});
function syncWho() {
  const who = $("e-who").value;
  $("e-labor-l").firstChild.textContent = who === "deels" ? "Arbeid uitbesteed deel (€)" : "Arbeid vakman (€)";
  const c = { who, material: $("e-material").value, labor: $("e-labor").value };
  $("e-total").textContent = `Begroot: ${fmtE.format(cost(c))}` + (who === "zelf" && num(c.labor) ? ` (je bespaart ${fmtE.format(num(c.labor))} arbeid)` : "") + (!who ? " (uitgaande van laten doen)" : "");
}
for (const id of ["e-who", "e-material", "e-labor"]) $(id).addEventListener("input", () => { syncWho(); syncExtra(); });
$("dlg").addEventListener("close", () => document.documentElement.classList.remove("modal"));
$("e-cancel").addEventListener("click", () => { $("dlg").close(); editing = null; });
$("e-del").addEventListener("click", () => { const id = editing && editing.id; $("dlg").close(); editing = null; if (id) drop(id); });
const nextOrder = status => Math.max(0, ...cards.filter(c => c.status === status).map(c => c.order || 0)) + 1000;

// ---------- Slepen op het bord ----------
let drag = null;
document.addEventListener("pointerdown", e => {
  const card = e.target.closest(".board .card");
  if (!card || e.button !== 0) return;
  drag = { el: card, id: card.dataset.id, x: e.clientX, y: e.clientY, moving: false };
});
document.addEventListener("pointermove", e => {
  if (!drag || drag.type === "bar") return;
  if (!drag.moving) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moving = true; hideTip();
    const r = drag.el.getBoundingClientRect();
    drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top;
    drag.ghost = drag.el.cloneNode(true);
    drag.ghost.classList.add("ghostcard");
    drag.ghost.style.width = r.width + "px";
    document.body.appendChild(drag.ghost);
    drag.ph = document.createElement("div");
    drag.ph.className = "ph"; drag.ph.style.height = r.height + "px";
    drag.el.replaceWith(drag.ph);
  }
  drag.ghost.style.left = e.clientX - drag.dx + "px";
  drag.ghost.style.top = e.clientY - drag.dy + "px";
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const col = under && under.closest(".col");
  if (!col) return;
  const listEl = col.querySelector(".list");
  const after = [...listEl.querySelectorAll(".card")].find(c => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  if (after) listEl.insertBefore(drag.ph, after); else listEl.appendChild(drag.ph);
  // automatisch zijwaarts scrollen op smalle schermen
  const board = $("view-bord"), br = board.getBoundingClientRect();
  if (e.clientX > br.right - 40) board.scrollLeft += 12; else if (e.clientX < br.left + 40) board.scrollLeft -= 12;
});
document.addEventListener("pointerup", e => {
  if (!drag || drag.type === "bar") return;
  const d = drag; drag = null;
  if (!d.moving) { if (e.target.closest("[data-act]")) return; const c = cards.find(x => x.id === d.id); if (c) openEditor(c); return; }
  d.ghost.remove();
  const col = d.ph.closest(".col");
  if (!col) { render(); return; }
  const status = col.dataset.status;
  const prev = d.ph.previousElementSibling, next = d.ph.nextElementSibling;
  const o = el => { const c = el && el.classList.contains("card") && cards.find(x => x.id === el.dataset.id); return c ? c.order || 0 : null; };
  const po = o(prev), no = o(next);
  const order = po != null && no != null ? (po + no) / 2 : po != null ? po + 1000 : no != null ? no - 1000 : 1000;
  const before = cards.find(x => x.id === d.id);
  if (!before) { render(); return; }
  if (before.status === status && before.order === order) { render(); return; }
  put({ ...before, status, order }, before);
  if (before.status !== status) toast(`“${before.title}” naar ${statusOf(status).name}`);
});
document.addEventListener("pointercancel", () => { if (drag && drag.ghost) drag.ghost.remove(); drag = null; render(); });

// Toetsenbord: Enter opent een kaart.
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key === "z" && !$("dlg").open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); undo(); return; }
  const card = e.target.closest && e.target.closest(".card");
  if (card && e.key === "Enter" && !e.target.closest("[data-act]")) { const c = cards.find(x => x.id === card.dataset.id); if (c) openEditor(c); }
});

// ---------- Slepen in de tijdlijn ----------
document.addEventListener("pointerdown", e => {
  const bar = e.target.closest(".bar-t");
  if (!bar || e.button !== 0) return;
  const c = cards.find(x => x.id === bar.dataset.id);
  if (!c) return;
  e.preventDefault();
  const lane = bar.parentElement;
  drag = { type: "bar", bar, c, resize: e.target.classList.contains("rs"), x: e.clientX, w: lane.getBoundingClientRect().width, moved: 0 };
  bar.setPointerCapture(e.pointerId);
});
document.addEventListener("pointermove", e => {
  if (!drag || drag.type !== "bar") return;
  const total = days(TL_START, TL_END);
  const n = Math.round(((e.clientX - drag.x) / drag.w) * total);
  if (n === drag.moved) return;
  drag.moved = n;
  const a = parse(drag.c.start), b = parse(drag.c.end);
  const na = drag.resize ? a : addDays(a, n);
  const nb = drag.resize ? (addDays(b, n) < a ? a : addDays(b, n)) : addDays(b, n);
  drag.bar.style.left = (days(TL_START, na) / total) * 100 + "%";
  drag.bar.style.width = Math.max(((days(na, nb) + 1) / total) * 100, 0.8) + "%";
  drag.bar.title = `${fmtD.format(na)} – ${fmtD.format(nb)}`;
  const lbl = drag.bar.nextElementSibling;
  if (lbl) { lbl.style.left = drag.bar.style.left.replace("%", "") * 1 + parseFloat(drag.bar.style.width) + "%"; lbl.textContent = +na === +nb ? fmtD.format(na) : `${fmtD.format(na)} – ${fmtD.format(nb)}`; }
  drag.next = { start: iso(na), end: iso(nb) };
});
document.addEventListener("pointerup", () => {
  if (!drag || drag.type !== "bar") return;
  const d = drag; drag = null;
  if (!d.next || (d.next.start === d.c.start && d.next.end === d.c.end)) { if (!d.moved) openEditor(d.c); return; }
  put({ ...d.c, ...d.next }, d.c);
  toast(`“${d.c.title}”: ${fmtD.format(parse(d.next.start))} – ${fmtD.format(parse(d.next.end))}`);
});

// ---------- Knoppen op de kaart: video, notitie, subtaken ----------
function cardAction(el) {
  const id = el.closest(".card").dataset.id, c = cards.find(x => x.id === id);
  if (!c) return;
  if (el.dataset.act === "video") openVideo(videosOf(c), c.title);
  else if (el.dataset.act === "note") showTip(el);
  else if (el.dataset.act === "photos") openPhotos(c);
  else if (el.dataset.act === "list") {
    const k = `${id}/${el.dataset.kind}`;
    openLists.has(k) ? openLists.delete(k) : openLists.add(k);
    render(); refocus(id, `[data-act="list"][data-kind="${el.dataset.kind}"]`);
  }
}
const refocus = (id, sel) => { const el = document.querySelector(`.card[data-id="${CSS.escape(id)}"] ${sel}`); if (el) el.focus({ preventScroll: true }); };
document.addEventListener("change", e => {
  const b = e.target.closest(".s-sub");
  if (!b) return;
  const id = b.closest(".card").dataset.id, before = cards.find(c => c.id === id);
  if (!before) return;
  const kind = b.dataset.kind, L = LISTS[kind];
  put({ ...before, [kind]: L.of(before).map((s, i) => i === Number(b.dataset.i) ? { ...s, [L.flag]: b.checked } : s) }, before);
  refocus(id, `.s-sub[data-kind="${kind}"][data-i="${b.dataset.i}"]`);
});
let tipTimer;
function showTip(btn) {
  clearTimeout(tipTimer);
  const c = cards.find(x => x.id === btn.closest(".card").dataset.id), tip = $("tip");
  if (!c || drag) return;
  // Webadressen in een notitie zijn aanklikbaar.
  tip.innerHTML = String(c.notes).split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/i).map((t, i) => i % 2 && safeUrl(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t)).join("");
  tip.hidden = false;
  const r = btn.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left, innerWidth - t.width - 8)) + "px";
  tip.style.top = (r.bottom + 6 + t.height <= innerHeight ? r.bottom + 6 : Math.max(8, r.top - t.height - 6)) + "px";
}
function hideTip() { clearTimeout(tipTimer); $("tip").hidden = true; }
document.addEventListener("pointerover", e => {
  if (e.pointerType !== "mouse") return;
  const b = e.target.closest('[data-act="note"]');
  if (b) showTip(b);
  else if (e.target.closest("#tip")) clearTimeout(tipTimer);
  else if (!$("tip").hidden) { clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 200); }
});
document.addEventListener("focusin", e => { const b = e.target.closest('[data-act="note"]'); if (b && b.matches(":focus-visible")) showTip(b); });
document.addEventListener("focusout", e => { if (e.target.closest('[data-act="note"]')) hideTip(); });
document.addEventListener("pointerdown", e => { if (!e.target.closest('#tip,[data-act="note"]')) hideTip(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") hideTip(); });
addEventListener("scroll", e => { if (e.target !== $("tip")) hideTip(); }, true);

// ---------- Foto's ----------
const KINDS = { voor: "Voor", tijdens: "Tijdens", na: "Na" };
let pdCard = null, pdBig = null, pdBusy = 0;
const urls = new Map();   // pad -> { url, until }; ondertekende links zijn een uur geldig
async function signed(paths) {
  const need = [...new Set(paths)].filter(p => !(urls.get(p) && urls.get(p).until > Date.now()));
  if (need.length) for (const r of await store.photoUrls(need)) if (r.signedUrl) urls.set(r.path, { url: r.signedUrl, until: Date.now() + 50 * 60000 });
  return p => (urls.get(p) || {}).url || "";
}
const pdMsg = t => { $("pd-msg").textContent = t || ""; $("pd-msg").hidden = !t; };
function openPhotos(c) {
  pdCard = c.id; pdBig = null; pdMsg(pdBusy ? "Foto's uploaden…" : "");
  $("pd-title").textContent = `Foto's: ${c.title}`;
  document.documentElement.classList.add("modal");
  $("pd").showModal(); renderPhotos();
}
async function renderPhotos() {
  const list = Object.keys(KINDS).flatMap(k => photosOf(pdCard).filter(p => p.kind === k));
  const big = list.find(p => p.id === pdBig);
  if (!big) pdBig = null;
  $("pd-grid").hidden = !!big; $("pd-big").hidden = !big;
  if (!big) $("pd-grid").innerHTML = Object.entries(KINDS).map(([k, name]) => `<section><h3>${name}</h3><div class="pg">${
    list.filter(p => p.kind === k).map(p => `<button type="button" data-p="${esc(p.id)}" aria-label="Foto ${name.toLowerCase()} van ${esc(fmtD.format(new Date(p.created_at)))}"><img alt="" data-src="${esc(p.thumb)}"></button>`).join("")
  }<label class="p-add"><input type="file" accept="image/*" multiple data-kind="${k}"><span>+ Foto toevoegen</span></label></div></section>`).join("");
  try {
    const url = await signed(big ? [big.path] : list.map(p => p.thumb));
    if (big) {
      if (pdBig !== big.id) return;
      const i = list.indexOf(big);
      $("pb-img").src = url(big.path); $("pb-img").alt = `${KINDS[big.kind]}: ${$("pd-title").textContent}`;
      $("pb-dl").href = downloadUrl(url(big.path), big);
      $("pb-kind").value = big.kind;
      $("pb-date").textContent = `${new Date(big.created_at).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })} · ${i + 1} van ${list.length}`;
      $("pb-prev").disabled = i === 0; $("pb-next").disabled = i === list.length - 1;
      $("pb-prev").onclick = () => { pdBig = list[i - 1].id; renderPhotos(); };
      $("pb-next").onclick = () => { pdBig = list[i + 1].id; renderPhotos(); };
    } else for (const im of $("pd-grid").querySelectorAll("img[data-src]")) im.src = url(im.dataset.src);
  } catch (e) { pdMsg("Kon de foto's niet laden. Controleer je verbinding."); console.error(e); }
}
// Met download= stuurt de opslag het bestand als download mee, ook al staat het op een ander domein.
function downloadUrl(u, p) {
  const c = cards.find(x => x.id === p.card_id);
  const name = `${c ? c.title : "klus"} ${p.kind} ${iso(new Date(p.created_at))}`.normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").slice(0, 80);
  return `${u}${u.includes("?") ? "&" : "?"}download=${encodeURIComponent(name + ".jpg")}`;
}
// Volledig scherm: knoppen, scrollwiel, dubbelklik of twee vingers om te zoomen; slepen om te verschuiven.
let fsZ = 1;
const fsBox = $("fs-box"), fsImg = $("fs-img"), FS_MAX = 8;
function fsZoom(z, x = fsBox.clientWidth / 2, y = fsBox.clientHeight / 2) {
  if (!fsImg.naturalWidth) return;
  const a = fsImg.getBoundingClientRect(), b = fsBox.getBoundingClientRect();
  const px = a.width ? (x + b.left - a.left) / a.width : .5, py = a.height ? (y + b.top - a.top) / a.height : .5;   // punt dat op zijn plek moet blijven
  fsZ = Math.min(FS_MAX, Math.max(1, z));
  const fit = Math.min(fsBox.clientWidth / fsImg.naturalWidth, fsBox.clientHeight / fsImg.naturalHeight);
  fsImg.style.width = fsImg.naturalWidth * fit * fsZ + "px"; fsImg.style.height = fsImg.naturalHeight * fit * fsZ + "px";
  const n = fsImg.getBoundingClientRect();
  fsBox.scrollLeft += n.left + px * n.width - b.left - x; fsBox.scrollTop += n.top + py * n.height - b.top - y;
  fsBox.classList.toggle("zoomed", fsZ > 1);
  $("fs-out").disabled = fsZ <= 1; $("fs-in").disabled = fsZ >= FS_MAX;
}
function openFull() {
  if (!$("pb-img").src) return;
  fsImg.style.width = fsImg.style.height = "";
  fsImg.src = $("pb-img").src; fsImg.alt = $("pb-img").alt; $("fs-dl").href = $("pb-dl").href;
  $("fs").showModal(); fsZoom(1);
}
fsImg.addEventListener("load", () => fsZoom(1));
addEventListener("resize", () => { if ($("fs").open) fsZoom(fsZ); });
$("pb-open").addEventListener("click", openFull);
$("pb-fs").addEventListener("click", openFull);
$("fs-in").addEventListener("click", () => fsZoom(fsZ * 1.5));
$("fs-out").addEventListener("click", () => fsZoom(fsZ / 1.5));
$("fs-x").addEventListener("click", () => $("fs").close());
$("fs").addEventListener("close", () => fsImg.removeAttribute("src"));
$("fs").addEventListener("keydown", e => { if (e.key === "+" || e.key === "=") fsZoom(fsZ * 1.5); if (e.key === "-") fsZoom(fsZ / 1.5); });
fsBox.addEventListener("dblclick", e => fsZoom(fsZ > 1 ? 1 : 2.5, e.clientX, e.clientY));
fsBox.addEventListener("wheel", e => { e.preventDefault(); fsZoom(fsZ * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .002)), e.clientX, e.clientY); }, { passive: false });
let fsPan = null, fsPinch = null;
fsBox.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button === 0) { fsPan = { x: e.clientX, y: e.clientY }; fsBox.setPointerCapture(e.pointerId); } });
fsBox.addEventListener("pointermove", e => { if (fsPan) { fsBox.scrollLeft -= e.clientX - fsPan.x; fsBox.scrollTop -= e.clientY - fsPan.y; fsPan = { x: e.clientX, y: e.clientY }; } });
for (const t of ["pointerup", "pointercancel"]) fsBox.addEventListener(t, () => { fsPan = null; });
const span = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
fsBox.addEventListener("touchstart", e => { if (e.touches.length === 2) { e.preventDefault(); fsPinch = { d: span(e.touches), z: fsZ }; } }, { passive: false });
fsBox.addEventListener("touchmove", e => {
  if (!fsPinch || e.touches.length !== 2) return;
  e.preventDefault();
  fsZoom(fsPinch.z * span(e.touches) / fsPinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
}, { passive: false });
fsBox.addEventListener("touchend", e => { if (e.touches.length < 2) fsPinch = null; });

// Verkleint in de browser; daarmee verdwijnt ook de locatie die telefoons in foto's opslaan.
// De grens is het aantal pixels, zodat tekst op lange schermafbeeldingen leesbaar blijft.
async function shrink(bmp, pixels, q) {
  const f = Math.min(1, Math.sqrt(pixels / (bmp.width * bmp.height)), 8000 / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * f)); cv.height = Math.max(1, Math.round(bmp.height * f));
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  const b = await new Promise(r => cv.toBlob(r, "image/jpeg", q));
  if (!b) throw new Error("toBlob");
  return b;
}
async function addPhotos(files, card_id, kind) {
  const bad = []; let n = 0;
  pdBusy++;
  for (const f of files) {
    pdMsg(`Foto ${++n} van ${files.length} uploaden…`);
    let bmp;
    try { bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); }
    catch (e) { bad.push(`${f.name} kan deze browser niet lezen (probeer JPG of PNG)`); continue; }
    try {
      const id = crypto.randomUUID(), row = { id, card_id, kind, path: `${card_id}/${id}.jpg`, thumb: `${card_id}/${id}_klein.jpg` };
      await store.addPhoto(row, await shrink(bmp, 5e6, .85), await shrink(bmp, 2e5, .75));
      if (!photos.some(p => p.id === id)) photos = [...photos, { ...row, created_at: new Date().toISOString() }];
      render(); if ($("pd").open) renderPhotos();
    } catch (e) { bad.push(`${f.name} is niet geüpload, probeer het opnieuw`); console.error(e); }
    finally { bmp.close(); }
  }
  pdBusy--;
  pdMsg(bad.length ? `Niet gelukt: ${bad.join("; ")}.` : "");
}
$("pd-grid").addEventListener("change", e => { const i = e.target; if (i.type === "file" && i.files.length) addPhotos([...i.files], pdCard, i.dataset.kind); });
$("pd-grid").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (b) { pdBig = b.dataset.p; renderPhotos(); } });
$("pb-back").addEventListener("click", () => { pdBig = null; renderPhotos(); });
$("pb-kind").addEventListener("change", async e => {
  const id = pdBig, kind = e.target.value;
  try { await store.movePhoto(id, kind); photos = photos.map(p => p.id === id ? { ...p, kind } : p); pdMsg(""); }
  catch (err) { pdMsg("Wijzigen mislukt. Probeer het opnieuw."); console.error(err); }
  renderPhotos();
});
$("pb-del").addEventListener("click", async () => {
  const p = photos.find(x => x.id === pdBig);
  if (!p || !confirm("Deze foto definitief verwijderen?")) return;
  try { await store.removePhoto(p); pdMsg(""); } catch (e) { pdMsg("Verwijderen mislukt. Probeer het opnieuw."); console.error(e); return; }
  photos = photos.filter(x => x.id !== p.id); pdBig = null; render(); renderPhotos();
});
$("pd-close").addEventListener("click", () => $("pd").close());
$("pd").addEventListener("click", e => { if (e.target === $("pd")) $("pd").close(); });
$("pd").addEventListener("keydown", e => { if (pdBig && e.target.tagName !== "SELECT") { if (e.key === "ArrowLeft") $("pb-prev").click(); if (e.key === "ArrowRight") $("pb-next").click(); } });
$("pd").addEventListener("close", () => { pdBig = null; $("pb-img").removeAttribute("src"); if (!$("dlg").open) document.documentElement.classList.remove("modal"); });
$("e-photos").addEventListener("click", () => { const c = editing && cards.find(x => x.id === editing.id); if (c) openPhotos(c); });

// ---------- Logboek ----------
// De database schrijft het logboek zelf; hier vertalen we de regels naar leesbare tekst.
let log = null, logEnd = false, logErr = "";
// Vergelijkbare tekst van een waarde: volgorde van velden en lege waarden tellen niet mee.
function canon(v) {
  const f = x => Array.isArray(x) ? x.map(f) : x && typeof x === "object"
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, f(x[k])]).filter(([, y]) => y !== null && y !== "" && y !== false)) : x;
  const r = f(v);
  return r === undefined || r === null || r === "" || r === false || (Array.isArray(r) && !r.length) ? "" : JSON.stringify(r);
}
const day = v => parse(v) ? fmtD.format(parse(v)) : "", euro = v => num(v) === null ? "" : fmtE.format(num(v));
const plain = v => String(v ?? ""), short = v => { const t = plain(v).replace(/\s+/g, " "); return t.length > 120 ? t.slice(0, 117) + "…" : t; };
const FIELDS = {
  title: ["naam", plain], name: ["naam", plain], status: ["status", v => v ? statusOf(v).name : ""], phase: ["fase", v => PHASES[v] || ""],
  house: ["woning", v => HOUSES[v] || plain(v)], who: ["uitvoering", v => WHO[v || ""] || ""], start: ["start", day], end: ["eind", day],
  orderBy: ["uiterlijk bestellen", day], ordered: ["besteld", v => v ? "ja" : "nee"], bought: ["in huis", v => v ? "ja" : "nee"],
  hours: ["eigen uren", plain], helpers: ["helpers", v => (v || []).join(", ")], material: ["materiaal", euro], labor: ["arbeid", euro],
  assigned: ["voor wie", v => (v || []).map(personName).join(", ")],
  rooms: ["ruimtes", v => (v || []).join(", ")], notes: ["notitie", short], qty: ["aantal", plain], price: ["prijs", euro], shop: ["winkel", plain], artnr: ["artikelnummer", plain],
  hoursPerWeek: ["beschikbare uren per week", plain],
};
const LISTF = { subtasks: ["subtaak", s => s.title, "done", "afgevinkt", "weer open"], materials: ["materiaal", s => s.name, "bought", "in huis", "weer nodig"], expenses: ["bon", s => s.desc || euro(s.amount)], links: ["link", s => s.title || s.url] };
function listDiff(k, o, n) {
  const [name, key, flag, on, off] = LISTF[k], out = [], rest = [...(o || [])];
  for (const x of n || []) {
    const i = rest.findIndex(y => key(y) === key(x));
    if (i < 0) { out.push(`${name} “${short(key(x))}” toegevoegd`); continue; }
    const [y] = rest.splice(i, 1);
    if (flag && !!x[flag] !== !!y[flag]) out.push(`${name} “${short(key(x))}” ${x[flag] ? on : off}`);
    if (canon({ ...x, [flag]: 0 }) !== canon({ ...y, [flag]: 0 })) out.push(`${name} “${short(key(x))}” gewijzigd`);
  }
  for (const y of rest) out.push(`${name} “${short(key(y))}” verwijderd`);
  return out;
}
function describe(e) {
  const ch = e.changes || {};
  if (e.kind === "photo") {
    const k = v => (KINDS[v] || "").toLowerCase(), [o, n] = ch.kind || [];
    return [e.action === "insert" ? `foto toegevoegd (${k(n)})` : e.action === "delete" ? `foto verwijderd (${k(o)})` : `foto verplaatst van ${k(o)} naar ${k(n)}`];
  }
  if (e.action !== "update" && e.kind !== "settings") return [(e.kind === "item" ? "los item " : "klus ") + (e.action === "insert" ? "toegevoegd" : "verwijderd")];
  return Object.entries(ch).flatMap(([k, [o, n]]) => {
    if (canon(o) === canon(n)) return [];
    if (LISTF[k]) return listDiff(k, o, n);
    const [name, f] = FIELDS[k] || [k, short], a = f(o), b = f(n);
    return [b === "" ? `${name} leeggemaakt (was ${a})` : a === "" ? `${name}: ${b}` : `${name}: ${a} → ${b}`];
  });
}
let logBusy = false, logAgain = false;
async function loadLog(older) {
  if (!store || !store.log) return;
  if (logBusy) { logAgain = true; return; }
  logBusy = true;
  try {
    const rows = await store.log(older && log && log.length ? log[log.length - 1].id : null);
    if (older || !log || !log.length) { log = [...(older && log || []), ...rows]; logEnd = rows.length < LOG_PAGE; }
    else {   // nieuwste regels bovenaan toevoegen, eerder geladen oudere regels bewaren
      const last = rows.length ? rows[rows.length - 1].id : 0;
      if (last > log[0].id) { log = rows; logEnd = rows.length < LOG_PAGE; }
      else log = [...rows, ...log.filter(x => x.id < last)];
    }
    logErr = "";
  } catch (e) {
    console.error(e);
    logErr = e.code === "PGRST205" || e.code === "42P01" ? "Het logboek is nog niet ingeschakeld. Voer eerst het nieuwe script uit in Supabase." : "Kon het logboek niet laden. Controleer je verbinding.";
  } finally { logBusy = false; }
  if (state.view === "logboek") renderLog();
  if (logAgain) { logAgain = false; loadLog(); }
}
function renderLog() {
  if (logErr || !log) { $("lg").innerHTML = `<p class="hint">${esc(logErr || "Logboek laden…")}</p>`; $("lg-more").hidden = true; return; }
  const sel = $("lg-who"), who = sel.value, q = state.q.trim().toLowerCase();
  const names = [...new Set([...log.map(e => e.who), ...(who ? [who] : [])])].sort();
  sel.innerHTML = `<option value="">Iedereen</option>` + names.map(n => `<option>${esc(n)}</option>`).join(""); sel.value = who;
  let html = "", prev = "";
  for (const e of log) {
    if (who && e.who !== who) continue;
    const what = describe(e), at = new Date(e.at);
    if (!what.length) continue;
    const title = e.title || (e.kind === "settings" ? "Instellingen" : e.kind === "photo" ? "Verwijderde klus" : "Naamloos");
    if (q && !`${title} ${e.who} ${what.join(" ")}`.toLowerCase().includes(q)) continue;
    const d = at.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (d !== prev) { html += `${prev ? "</ul>" : ""}<h3 class="sg">${esc(d)}</h3><ul class="lg-l">`; prev = d; }
    const id = (e.kind === "card" || e.kind === "photo") && cards.some(c => c.id === e.ref) ? e.ref : null;
    html += `<li><time>${esc(at.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }))}</time><div><b>${esc(e.who)}</b> · ${id ? `<button class="linkish" data-edit="${esc(id)}">${esc(title)}</button>` : esc(title)}${what.map(w => `<div class="lg-w">${esc(w)}</div>`).join("")}</div></li>`;
  }
  $("lg").innerHTML = prev ? html + "</ul>" : `<p class="hint">${log.length ? "Geen wijzigingen gevonden met dit filter." : "Nog geen wijzigingen. Alles wat jullie vanaf nu aanpassen, verschijnt hier."}</p>`;
  $("lg-more").hidden = logEnd;
}
$("lg-who").addEventListener("change", renderLog);
$("lg-more").addEventListener("click", () => loadLog(true));

// ---------- Overige knoppen ----------
document.addEventListener("click", e => {
  const add = e.target.closest("[data-add]");
  if (add) openEditor(null, { status: add.dataset.add });
  const ed = e.target.closest("[data-edit]");
  if (ed) { const c = cards.find(x => x.id === ed.dataset.edit); if (c) openEditor(c); }
  const act = e.target.closest(".card [data-act]");
  const un = e.target.closest(".unplanned .card");
  if (act) cardAction(act);
  else if (un) { const c = cards.find(x => x.id === un.dataset.id); if (c) openEditor(c); }
});
$("needs").addEventListener("click", () => { setView("boodschappen"); $("view-boodschappen").scrollIntoView({ block: "start" }); });
$("add").addEventListener("click", () => openEditor(null));
$("undo").addEventListener("click", undo);
$("toast-undo").addEventListener("click", undo);
for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => setView(b.dataset.view));
$("f-phase").addEventListener("change", e => { state.phase = e.target.value; render(); });
$("f-house").addEventListener("change", e => { state.house = e.target.value; render(); });
$("f-room").addEventListener("change", e => { state.room = e.target.value; render(); });
$("f-who").addEventListener("change", e => { state.who = e.target.value; render(); });
$("f-person").addEventListener("change", e => { state.person = e.target.value; render(); });
$("mine").addEventListener("click", () => {
  state.person = state.person === me ? "" : me;
  if (state.person && !["bord", "tijdlijn"].includes(state.view)) setView("bord"); else render();
});
$("f-q").addEventListener("input", e => { state.q = e.target.value; render(); });
addEventListener("hashchange", () => { const v = location.hash.slice(1); if (["bord", "tijdlijn", "boodschappen", "logboek"].includes(v)) setView(v); });
$("s-open").addEventListener("change", render);
$("s-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(shoppingText() || "Niets meer te kopen."); toast("Lijst gekopieerd"); }
  catch (e) { toast("Kopiëren lukte niet"); }
});
$("s-hpw").addEventListener("change", e => {
  const v = Math.max(0, Number(e.target.value) || 0);
  settings = { ...settings, hoursPerWeek: v }; render();
  store.saveSettings(settings).catch(console.error);
});

let toastTimer;
function toast(msg) {
  $("toast-msg").textContent = msg; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}
function showStatus(msg) { const s = $("status"); s.textContent = msg; s.hidden = !msg; }

function countdown() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const k = days(today, KEYS), m = days(today, MOVE);
  $("countdown").textContent = k > 0 ? `nog ${k} dagen tot de sleutels` : m > 0 ? `nog ${m} dagen tot 1 juni` : "verhuisd";
}

// ---------- Start ----------
function onData(list, fromCache) {
  cards = list;
  if (state.view === "logboek") loadLog();
  if (store.shared) showStatus(cards.length || fromCache ? "" : "Het bord is nog leeg. Voeg je eerste klus toe.");
  render();
}
async function bootSupabase(cfg) {
  const sb = window.supabase.createClient(cfg.url, cfg.key);
  const lock = msg => {
    document.body.classList.add("locked"); $("login").hidden = false;
    $("l-err").textContent = msg || ""; $("l-err").hidden = !msg;
  };
  const enter = async () => {
    const { data, error } = await sb.from("klusbord_members").select("user_id").maybeSingle();
    if (error) { console.error(error); return lock("Het bord is niet bereikbaar. Is het installatiescript al uitgevoerd in Supabase?"); }
    $("logout").hidden = false;
    if (!data) return lock("Je bent ingelogd, maar dit account heeft nog geen toegang tot het bord.");
    document.body.classList.remove("locked"); $("login").hidden = true;
    showStatus("Klussen laden…");
    store = supaStore(sb); store.start(onData, showStatus);
    store.watchSettings(v => { settings = v; render(); });
    store.watchItems(v => { items = v; render(); });
    store.watchPhotos(v => { photos = v; render(); if ($("pd").open) renderPhotos(); });
    me = data.user_id;
    store.watchPeople(v => { people = v; render(); });
    $("tab-logboek").hidden = false;
    if (state.view === "logboek") loadLog();
  };
  $("logout").onclick = async () => { await sb.auth.signOut({ scope: "local" }); location.reload(); };
  $("login").onsubmit = async e => {
    e.preventDefault();
    const btn = $("login").querySelector("button"); btn.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: $("l-email").value.trim(), password: $("l-pass").value });
      if (error) lock(error.code === "invalid_credentials" ? "E-mailadres of wachtwoord klopt niet." : "Inloggen lukt nu niet. Probeer het zo nog eens.");
      else { $("l-pass").value = ""; await enter(); }
    } finally { btn.disabled = false; }
  };
  lock();
  const { data } = await sb.auth.getSession();
  if (data.session) await enter();
}
async function boot() {
  countdown();
  const h = location.hash.slice(1);
  if (h === "logboek" && window.KLUS_SUPABASE) state.view = h;
  setView(["tijdlijn", "boodschappen"].includes(h) || state.view === h ? h : "bord");
  if (window.KLUS_SUPABASE) return bootSupabase(window.KLUS_SUPABASE);
  store = localStore; localStore.watchItems(v => { items = v; }); localStore.watchSettings(v => { settings = v; }); localStore.start(list => { cards = list; render(); });
}
boot();
}
