// Julequiz 2026 – API for Netlify Functions.
// Quizen går av seg selv: serveren styrer tiden, rett svar og poeng.
// Fasiten ligger bare her på serveren og sendes aldri til deltakerne før svaret vises.
// Quizlederen bruker PIN-koden i miljøvariabelen LEADER_PIN.
import { getStore } from "@netlify/blobs";

const N = 20; // antall spørsmål
const EST = new Set([19]); // gjettespørsmål (nærmest vinner)
const DUR = 30000; // tid per spørsmål (ms)
const DUR_EST = 40000; // tid på gjettespørsmålet
const REV = 10000; // hvor lenge svaret vises før neste spørsmål
const qdur = (qi) => (EST.has(qi) ? DUR_EST : DUR);

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const cleanId = (s) => (typeof s === "string" && /^[a-f0-9]{8,64}$/.test(s) ? s : null);
const keysComplete = (k) =>
  Array.isArray(k) && k.length === N && k.every((v, i) => Number.isFinite(v) && (EST.has(i) ? v >= 0 : v >= 0 && v <= 3));

async function allPlayers(store, sid) {
  const list = await store.list({ prefix: "p/" });
  const out = {};
  await Promise.all(
    list.blobs.map(async (b) => {
      const d = await store.get(b.key, { type: "json" });
      if (d && d.sid === sid) out[b.key.slice(2)] = d;
    })
  );
  return out;
}

function pointsFor(id, p, qi, r) {
  const a = p.a ? p.a[qi] : null;
  if (a == null || !r) return 0;
  if (EST.has(qi)) return (r.w || []).includes(id) ? 1000 : 0;
  if (a !== r.k) return 0;
  const t = Math.min(qdur(qi), Number(p.t && p.t[qi]) || qdur(qi));
  return Math.round(1000 - (500 * t) / qdur(qi));
}

async function reveal(store, st, now) {
  const cfg = await store.get("config", { type: "json" });
  const keys = (cfg && cfg.keys) || [];
  const qi = st.qi;
  const k = keys[qi];
  const P = await allPlayers(store, st.sid);
  const r = { k };
  if (EST.has(qi)) {
    const g = Object.entries(P)
      .filter(([, p]) => p.a && typeof p.a[qi] === "number")
      .map(([id, p]) => ({ id, n: p.n, g: p.a[qi], d: Math.abs(p.a[qi] - k) }))
      .sort((a, b) => a.d - b.d);
    r.w = g.length ? g.filter((x) => x.d === g[0].d).map((x) => x.id) : [];
    r.top = g.slice(0, 5).map((x) => ({ n: x.n, g: x.g, d: x.d, w: x.d === g[0].d }));
    r.nl = r.w.length;
  } else {
    r.dist = [0, 0, 0, 0];
    for (const p of Object.values(P)) {
      const a = p.a && p.a[qi];
      if (a >= 0 && a < 4) r.dist[a]++;
    }
    r.nl = r.dist[k] || 0;
  }
  const revealed = { ...(st.revealed || {}), [qi]: r };
  const rows = Object.entries(P)
    .map(([id, p]) => {
      let s = 0, l = 0, last = 0;
      for (const q in revealed) {
        const pts = pointsFor(id, p, +q, revealed[q]);
        s += pts;
        if (pts > 0) l++;
        if (+q === qi) last = pts;
      }
      return { id, n: p.n, s, l, last };
    })
    .sort((a, b) => b.s - a.s);
  let place = 0, prev = null;
  rows.forEach((x, i) => {
    if (x.s !== prev) { place = i + 1; prev = x.s; }
    x.p = place;
  });
  const ranks = {};
  rows.forEach((x) => (ranks[x.id] = [x.p, x.s, x.l, x.last]));
  await store.setJSON("ranks", { sid: st.sid, ranks });
  const ns = {
    ...st,
    phase: "reveal",
    t0: now,
    revealed,
    lights: Object.values(revealed).reduce((a, x) => a + (x.nl || 0), 0),
    board: rows.slice(0, 10).map((x) => ({ n: x.n, s: x.s, p: x.p })),
    count: rows.length,
  };
  await store.setJSON("state", ns);
  return ns;
}

// Flytter quizen videre når tiden er ute. Kalles ved hver forespørsel.
async function tick(store, st, force) {
  if (!st) return st;
  const now = Date.now();
  if (st.phase === "q" && (force || now - st.t0 >= qdur(st.qi))) return reveal(store, st, now);
  if (st.phase === "reveal" && (force || now - st.t0 >= REV)) {
    const ns = st.qi + 1 < N ? { ...st, phase: "q", qi: st.qi + 1, t0: now } : { ...st, phase: "final", t0: now };
    await store.setJSON("state", ns);
    return ns;
  }
  return st;
}

const remaining = (st) => {
  if (!st) return 0;
  const now = Date.now();
  if (st.phase === "q") return Math.max(0, qdur(st.qi) - (now - st.t0));
  if (st.phase === "reveal") return Math.max(0, REV - (now - st.t0));
  return 0;
};
const pub = (st) =>
  st && { sid: st.sid, round: st.round || 0, phase: st.phase, qi: st.qi, remaining: remaining(st), lights: st.lights || 0, revealed: st.revealed || {}, board: st.board || [], count: st.count || 0 };

export default async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op");
  const store = getStore({ name: "julequiz", consistency: "strong" });
  const pin = process.env.LEADER_PIN;
  const isLeader = () => !!pin && req.headers.get("x-leader-pin") === pin;

  try {
    // Deltaker: hent status og egne resultater
    if (req.method === "GET" && op === "state") {
      let st = await store.get("state", { type: "json" });
      st = await tick(store, st);
      const pid = cleanId(url.searchParams.get("pid"));
      let me = null;
      if (pid && st) {
        const d = await store.get("p/" + pid, { type: "json" });
        if (d && d.sid === st.sid) {
          me = { n: d.n, a: d.a || {} };
          if (st.phase === "reveal" || st.phase === "final") {
            const rk = await store.get("ranks", { type: "json" });
            if (rk && rk.sid === st.sid && rk.ranks[pid]) me.rank = rk.ranks[pid];
          }
        }
      }
      return json({ state: pub(st), me });
    }

    // Deltaker: bli med eller svar
    if (req.method === "POST" && op === "player") {
      const b = await req.json();
      const pid = cleanId(b.pid);
      if (!pid) return json({ error: "Ugyldig deltaker-id" }, 400);
      let st = await store.get("state", { type: "json" });
      st = await tick(store, st);
      if (!st || st.phase === "final") return json({ error: "Ingen åpen quiz" }, 409);
      const prev = await store.get("p/" + pid, { type: "json" });
      let doc = prev && prev.sid === st.sid ? prev : null;
      if (b.join) {
        const n = String(b.n || "").trim().slice(0, 18);
        if (!n) return json({ error: "Mangler kallenavn" }, 400);
        doc = doc || { sid: st.sid, a: {}, t: {} };
        doc.n = n;
        await store.setJSON("p/" + pid, doc);
        return json({ me: { n: doc.n, a: doc.a } });
      }
      if (b.answer) {
        if (!doc) return json({ error: "Bli med først" }, 409);
        const { qi, v } = b.answer;
        const t = Date.now() - st.t0;
        const val = Number(v);
        const ok =
          st.phase === "q" && qi === st.qi && doc.a[qi] == null && t <= qdur(qi) + 1000 && Number.isFinite(val) &&
          (EST.has(qi) ? val >= 0 && val <= 1e9 : val >= 0 && val <= 3);
        if (!ok) return json({ error: "Svaret kom for sent" }, 409);
        doc.a[qi] = Math.round(val);
        doc.t[qi] = Math.max(0, t);
        await store.setJSON("p/" + pid, doc);
        return json({ me: { n: doc.n, a: doc.a } });
      }
      return json({ error: "Ukjent forespørsel" }, 400);
    }

    // Quizleder
    if (op === "leader") {
      if (!pin) return json({ error: "LEADER_PIN er ikke satt" }, 503);
      if (!isLeader()) return json({ error: "Feil PIN" }, 401);

      if (req.method === "GET") {
        let st = await store.get("state", { type: "json" });
        st = await tick(store, st);
        const cfg = await store.get("config", { type: "json" });
        const players = {};
        if (st) {
          const P = await allPlayers(store, st.sid);
          for (const [id, p] of Object.entries(P)) players[id] = { n: p.n, answered: !!(p.a && p.a[st.qi] != null) };
        }
        return json({ state: pub(st), players, keys: (cfg && cfg.keys) || null });
      }

      if (req.method === "POST") {
        const b = await req.json();
        const delPrefix = async (prefix) => {
          const list = await store.list({ prefix });
          await Promise.all(list.blobs.map((x) => store.delete(x.key)));
        };
        if (Array.isArray(b.keys)) {
          const cur = await store.get("state", { type: "json" });
          if (cur && (cur.phase === "q" || cur.phase === "reveal")) return json({ error: "Fasiten kan ikke endres mens quizen pågår" }, 409);
          const k = b.keys.slice(0, N).map((v) => (v === null || v === "" ? null : Number(v)));
          await store.setJSON("config", { keys: k });
          return json({ ok: true });
        }
        if (b.open) {
          await delPrefix("p/");
          await store.delete("ranks");
          await store.setJSON("state", { sid: Math.random().toString(36).slice(2, 10), phase: "lobby", qi: 0, t0: Date.now(), revealed: {}, lights: 0, board: [], count: 0 });
          return json({ ok: true });
        }
        let st = await store.get("state", { type: "json" });
        if (b.start) {
          const cfg = await store.get("config", { type: "json" });
          if (!keysComplete(cfg && cfg.keys)) return json({ error: "Fasiten er ikke fylt ut for alle spørsmål" }, 409);
          if (!st || st.phase !== "lobby") return json({ error: "Åpne lobbyen først" }, 409);
          await store.setJSON("state", { ...st, phase: "q", qi: 0, t0: Date.now() });
          return json({ ok: true });
        }
        if (b.restart) {
          // Start samme quiz på nytt fra spørsmål 1: deltakerne beholdes, svar og poeng nullstilles
          if (!st) return json({ error: "Åpne lobbyen først" }, 409);
          const P = await allPlayers(store, st.sid);
          await Promise.all(Object.keys(P).map((id) => store.setJSON("p/" + id, { ...P[id], a: {}, t: {} })));
          await store.delete("ranks");
          await store.setJSON("state", { ...st, phase: "lobby", qi: 0, t0: Date.now(), revealed: {}, lights: 0, board: [], count: 0, round: (st.round || 0) + 1 });
          return json({ ok: true });
        }
        if (b.advance) {
          await tick(store, st, true);
          return json({ ok: true });
        }
        if (b.wipe) {
          await delPrefix("p/");
          await store.delete("ranks");
          await store.delete("state");
          return json({ ok: true });
        }
      }
    }
    return json({ error: "Ukjent forespørsel" }, 404);
  } catch (e) {
    return json({ error: "Serverfeil" }, 500);
  }
};

export const config = { path: "/api" };
