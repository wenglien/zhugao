// Contract baseline and change orders for 築稿: what changed on the drawings since the client last signed,
// in which order to price it, and what it does to the schedule. Pure functions only.
import { PHASES, schedule, toDate } from './pm.js';

const J = v => JSON.stringify(v ?? null), copy = v => JSON.parse(J(v));
// what a signed baseline keeps of a sheet: everything that is built or priced, none of the notes
export const KEEP = ['walls', 'openings', 'rooms', 'items', 'mep', 'pipes'], KEEP_META = ['no', 'title', 'level', 'extras', 'estOff'];
export function snapshot(sh) {
  const o = { id: sh.id }; for (const k of KEEP_META) if (sh[k] != null) o[k] = copy(sh[k]); for (const k of KEEP) o[k] = copy(sh[k] || []); return o;
}

const GEO = { walls: ['x1', 'y1', 'x2', 'y2', 't', 'h', 'arc'], rooms: ['x', 'y', 'w', 'h', 'pts'] };
const same = (a, b, ks) => ks.every(k => J(a[k]) === J(b[k]));
const strip = (o, ks) => Object.fromEntries(Object.entries(o).filter(([k]) => !ks.includes(k)));
const setIn = (list, id, v) => { const i = list.findIndex(o => o.id === id); if (v == null) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = copy(v); else list.push(copy(v)); };

// Steps that turn sheet a into sheet b, ordered so each can be priced on its own: openings that go away, then the layout
// (walls and room outlines move together), then finishes, openings, furniture, points, pipes and custom lines.
// Each step is { key, kind: 'add'|'rem'|'chg', col, o, old, apply(sheet), revert(sheet) }; applying all of them to a gives b.
export function steps(a, b) {
  const out = [], map = l => new Map((l || []).map(o => [o.id, o]));
  const one = (col, id, old, o) => out.push({ key: `${b.id}/${col}/${id}`, col, kind: !old ? 'add' : !o ? 'rem' : 'chg', o: o || old, old, apply: s => setIn(s[col] || (s[col] = []), id, o), revert: s => setIn(s[col] || (s[col] = []), id, old) });
  const oa = map(a.openings), ob = map(b.openings);
  for (const [id, o] of oa) if (!ob.has(id)) one('openings', id, o, null);

  const wa = map(a.walls), wb = map(b.walls), ra = map(a.rooms), rb = map(b.rooms);
  const moved = (ma, mb, ks) => [...new Set([...ma.keys(), ...mb.keys()])].filter(id => !ma.has(id) || !mb.has(id) || !same(ma.get(id), mb.get(id), ks));
  const gw = moved(wa, wb, GEO.walls), gr = moved(ra, rb, GEO.rooms);
  if (gw.length || gr.length) {
    // moves the outline only; finishes keep whatever the sheet has at that point
    const shape = (s, col, ids, from, ks) => { for (const id of ids) { const t = from.get(id), cur = s[col].find(o => o.id === id); if (t && cur) { for (const k of ks) if (t[k] === undefined) delete cur[k]; else cur[k] = copy(t[k]); } else setIn(s[col], id, t || null); } };
    const go = (s, w, r) => { shape(s, 'walls', gw, w, GEO.walls); shape(s, 'rooms', gr, r, GEO.rooms); };
    out.push({ key: `${b.id}/layout`, col: 'layout', kind: 'chg', walls: gw.map(id => ({ old: wa.get(id), o: wb.get(id) })), rooms: gr.map(id => ({ old: ra.get(id), o: rb.get(id) })),
      apply: s => go(s, wb, rb), revert: s => { go(s, wa, ra); const has = new Set(s.walls.map(w => w.id)); s.openings = s.openings.filter(o => has.has(o.wallId)); } });
  }
  for (const [col, ma, mb] of [['rooms', ra, rb], ['walls', wa, wb]]) for (const [id, o] of mb) {
    const old = ma.get(id); if (!old || J(strip(old, GEO[col])) === J(strip(o, GEO[col]))) continue;
    const put = (s, src) => { const cur = s[col].find(x => x.id === id); if (!cur) return; for (const k of Object.keys(cur)) if (!GEO[col].includes(k)) delete cur[k]; Object.assign(cur, copy(strip(src, GEO[col]))); };
    out.push({ key: `${b.id}/${col}/${id}`, col, kind: 'chg', o, old, apply: s => put(s, o), revert: s => put(s, old) });
  }
  for (const [id, o] of ob) if (J(oa.get(id)) !== J(o)) one('openings', id, oa.get(id), o);
  for (const col of ['items', 'mep']) { const ma = map(a[col]), mb = map(b[col]); for (const [id, o] of mb) if (J(ma.get(id)) !== J(o)) one(col, id, ma.get(id), o); for (const [id, o] of ma) if (!mb.has(id)) one(col, id, o, null); }
  const whole = (key, col, k) => { if (J(a[k]) !== J(b[k]) && (J(a[k]) !== 'null' || (b[k] && Object.keys(b[k]).length))) out.push({ key: `${b.id}/${key}`, col, kind: 'chg', o: b[k], old: a[k], apply: s => { s[k] = copy(b[k]); }, revert: s => { if (a[k] == null) delete s[k]; else s[k] = copy(a[k]); } }); };
  whole('pipes', 'pipes', 'pipes');
  { const ma = map(a.extras), mb = map(b.extras); for (const [id, o] of mb) if (J(ma.get(id)) !== J(o)) one('extras', id, ma.get(id), o); for (const [id, o] of ma) if (!mb.has(id)) one('extras', id, o, null); }
  whole('off', 'estOff', 'estOff');
  return out;
}

// which part of the works an estimate line belongs to
export function phaseOf(key) {
  const [g, k] = key.split('.');
  if (key === 'mep.ac') return 'ac'; if (g === 'mep' || g === 'pipe') return 'mep'; if (g === 'fx') return 'fit';
  if (g === 'floor') return ['tile', 'stone', 'slate', 'terrazzo'].includes(k) ? 'wet' : 'floor';
  if (g === 'wall') return k === 'tile' || k === 'stone' ? 'wet' : 'paint';
  if (g === 'furn') return ['toilet', 'vanity', 'bathtub', 'shower'].includes(k) ? 'fit' : k === 'stair' ? 'wood' : 'clean';
  return { ceil: 'wood', paint: 'paint', skirting: 'floor', cab: 'cab', door: 'wood', win: 'wood' }[g] || null;
}

const need = (p, s) => !p.when || p.when(s), daysOf = (p, s) => p.fixed + p.per * s.ping + (p.perBath || 0) * s.baths + (p.perCab || 0) * s.cabs;
// Works out the schedule after a change. was/now are the design figures before and after, touched the phases the change reaches,
// set the days typed in by hand ({ rowKey: days }). A phase that is already finished gets a separate redo task, because its work is on site.
export function impact(plan, was, now, touched, set = {}, no = '', newId = () => Math.random().toString(36).slice(2, 10)) {
  const next = copy(plan), rows = [], byKey = new Map(next.tasks.filter(t => t.key && !t.co).map(t => [t.key, t]));
  const open = next.tasks.filter(t => !t.done), done = next.tasks.filter(t => t.done), isDone = new Set(done.map(t => t.id)), added = [];
  for (const p of PHASES) {
    const t = byKey.get(p.key), diff = Math.round((need(p, now) ? daysOf(p, now) : 0) - (need(p, was) ? daysOf(p, was) : 0));
    if (t && t.done) {
      if (!touched.has(p.key)) continue;
      const k = 'redo:' + p.key, days = Math.max(0, set[k] ?? Math.max(1, diff)); rows.push({ k, name: `${t.name}拆改`, from: 0, to: days, redo: true });
      if (days) added.push({ id: newId(), co: no, name: `${no} ${t.name}拆改`.trim(), days, after: [], crew: t.crew || '', phone: t.phone || '', done: false, checks: [{ id: newId(), text: '拆改範圍依變更單施作', ok: false }] });
    } else if (t) {
      const to = Math.max(1, set[p.key] ?? t.days + diff); if (to === t.days && set[p.key] == null) continue;
      rows.push({ k: p.key, name: t.name, from: t.days, to }); t.days = to;
    } else if (need(p, now) && !need(p, was)) {
      // new kind of work, slotted in where the usual sequence puts it
      const up = k => byKey.has(k) ? [byKey.get(k).id] : (PHASES.find(q => q.key === k)?.after || []).flatMap(up), days = Math.max(1, set[p.key] ?? Math.round(daysOf(p, now)));
      const n = { id: newId(), key: p.key, name: p.name, days, after: [...new Set(p.after.flatMap(up))], crew: '', phone: '', done: false, checks: p.checks.map(text => ({ id: newId(), text, ok: false })) };
      next.tasks.push(n); byKey.set(p.key, n); rows.push({ k: p.key, name: p.name, from: 0, to: days, fresh: true });
      for (const q of PHASES) if (q.after.includes(p.key)) { const s = byKey.get(q.key); if (s && !s.done && !s.after.includes(n.id)) s.after.push(n.id); }
    }
  }
  if (added.length) {
    // redo work starts after everything finished so far, and whatever was about to start waits for it
    for (const n of added) n.after = done.map(t => t.id);
    for (const t of open) if (t.after.every(id => isDone.has(id))) t.after.push(...added.map(n => n.id));
    const at = next.tasks.reduce((m, t, i) => t.done ? i + 1 : m, 0); next.tasks.splice(at, 0, ...added);
  }
  const s0 = schedule(plan, !!plan.sundays), s1 = schedule(next, !!plan.sundays);
  return { plan: next, rows, end0: s0.end, end1: s1.end, days: Math.round((toDate(s1.end) - toDate(s0.end)) / 864e5) };
}

// money: the contract is split by percentage, every signed change order is billed on its own, and reductions come off the last unpaid instalments
export function billing(pays, total, cos = []) {
  const pct = pays.reduce((a, p) => a + p.pct, 0), rows = pays.map(p => ({ ...p, full: Math.round(total * p.pct / 100), less: 0 }));
  if (rows.length && Math.abs(pct - 100) < 1e-9) rows.at(-1).full += total - rows.reduce((a, r) => a + r.full, 0);
  for (const c of cos) if (c.net > 0) rows.push({ id: c.id, co: c.no, name: `變更單 ${c.no}`, pct: null, after: '', paid: !!c.paid, paidAt: c.paidAt, paidAmt: c.paidAmt, full: c.net, less: 0 });
  let credit = cos.reduce((a, c) => a + Math.min(0, c.net), 0);
  for (let i = rows.length - 1; i >= 0 && credit < 0; i--) { const r = rows[i]; if (r.paid) continue; const cut = Math.min(r.full, -credit); r.less = cut; credit += cut; }
  // a period that has been paid keeps the amount that was paid, whatever happens to the design later
  for (const r of rows) r.amount = r.paid && r.paidAmt != null ? r.paidAmt : r.full - r.less;
  return { rows, refund: -credit, total: total + cos.reduce((a, c) => a + c.net, 0), paid: rows.reduce((a, r) => a + (r.paid ? r.amount : 0), 0) };
}

const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const digest = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
// a fingerprint of what was signed; payment status is left out because it changes afterwards
export const seal = co => { const { hash, paid, paidAt, paidAmt, ...rest } = co; return digest(JSON.stringify(sorted(JSON.parse(JSON.stringify(rest))))); };
