/* LiftLog 12 — program-driven lifting & throws log.
   Single-file vanilla JS so it runs as a static, offline, installable web app. */
(() => {
  "use strict";
  const D = window.LL_DATA;
  const KEY = "liftlog_v12";
  const OLD_KEYS = ["liftlog_v2_data", "liftlog_data_v1"];
  const VERSION = "12.2.0";

  /* ---------- small utilities ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id" + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (v = "") => String(v ?? "").replace(/[&<>'"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);
  const keyOf = name => String(name || "").trim().toLowerCase();
  const pad = n => String(n).padStart(2, "0");
  const ds = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pd = s => { if (!s) return new Date(); const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
  const today = () => ds();
  const weekStart = s => { const d = pd(s); d.setDate(d.getDate() - d.getDay()); return ds(d); };
  const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 86400000);
  const fmtDate = (s, o = { weekday: "short", month: "short", day: "numeric" }) => pd(s).toLocaleDateString(undefined, o);
  const fmtDur = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; };
  const fmtNum = v => Math.round(num(v)).toLocaleString();
  const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAYLONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /* ---------- strength math ---------- */
  // The rep-max chart carried over from V11: % of max for a given rep target.
  const REP_TABLE = [[1, 1], [2, .90], [3, .85], [4, .83], [5, .80], [6, .78], [8, .75], [10, .70], [12, .65]];
  function pctFor(reps) {
    const r = clamp(Math.round(num(reps)) || 5, 1, 15);
    if (r >= 12) return Math.max(.55, .65 - (r - 12) * .025);
    for (let i = 1; i < REP_TABLE.length; i++) {
      const [r1, p1] = REP_TABLE[i - 1], [r2, p2] = REP_TABLE[i];
      if (r <= r2) return p1 + (p2 - p1) * (r - r1) / (r2 - r1);
    }
    return .65;
  }
  // Estimated 1RM from a logged set, using the same chart so suggestions and maxes stay consistent.
  const e1rm = (w, r) => { w = num(w); r = Math.round(num(r)); if (!w || !r) return 0; if (r > 12) return 0; return w / pctFor(r); };
  const firstNum = s => { const m = String(s || "").match(/\d+(\.\d+)?/); return m ? num(m[0]) : 0; };
  const toUnit = (v, from) => { v = num(v); const to = S.settings.unit; if (!v || !from || from === to) return v; return from === "kg" ? v * 2.20462 : v / 2.20462; };
  const step = () => num(S.settings.rounding) || (S.settings.unit === "kg" ? 2.5 : 5);
  const roundW = (v, st = step()) => Math.max(0, Math.round(num(v) / st) * st);
  const U = () => S.settings.unit;

  /* ---------- state ---------- */
  let S = null;
  const R = { tab: "today", session: null, timer: null, rest: null, calMonth: null, wFilter: "All", wQuery: "", progLift: "", picker: null, guide: null, deferredPrompt: null };

  function defaults() {
    return {
      version: 12, createdAt: new Date().toISOString(),
      settings: { unit: "lb", rounding: 5, rest: 120, autoMax: true, warmupSets: true, periodize: true, theme: "dark", markUnit: "ft", name: "" },
      maxes: {}, custom: { exercises: [], workouts: [] }, hidden: [],
      week: D.week.map(w => w.workout), schedule: {},
      block: { start: weekStart(today()), length: 4 },
      sessions: [], readiness: {}, goals: [], draft: null, migratedFrom: null, lastBackup: null
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return { ...defaults(), ...JSON.parse(raw), settings: { ...defaults().settings, ...JSON.parse(raw).settings } };
      for (const k of OLD_KEYS) {
        const old = localStorage.getItem(k);
        if (old) { const st = migrateOld(JSON.parse(old)); st.migratedFrom = k; setTimeout(() => toast(`Brought over ${st.sessions.length} sessions and ${Object.keys(st.maxes).length} maxes from your old LiftLog.`, 5000), 600); return st; }
      }
    } catch (e) { console.error(e); }
    return defaults();
  }
  let saveTimer = null;
  function save(now = false) {
    clearTimeout(saveTimer);
    const go = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Storage is full. Export a backup in Settings."); } };
    now ? go() : (saveTimer = setTimeout(go, 250));
  }

  /* ---------- migration from LiftLog V2–V11 ---------- */
  function migrateOld(old) {
    const st = defaults();
    if (old.settings?.unit) st.settings.unit = old.settings.unit === "kg" ? "kg" : "lb";
    if (old.settings?.defaultRestSeconds) st.settings.rest = num(old.settings.defaultRestSeconds) || 120;
    if (old.settings?.theme === "light") st.settings.theme = "light";
    const exById = {};
    (old.exercises || []).forEach(e => { exById[e.id] = e; });
    const builtInNames = new Set(D.exercises.map(e => keyOf(e[0])));
    (old.exercises || []).filter(e => e.custom && !builtInNames.has(keyOf(e.name))).forEach(e => st.custom.exercises.push({ name: e.name, category: e.category || "Custom", equipment: e.equipment || "Other" }));
    const effortMap = { easy: "easy", medium: "good", heavy: "hard", struggle: "hard", fail: "fail" };
    const conv = w => {
      const base = { id: w.id || uid(), name: w.name || "Workout", date: w.date || today(), startedAt: w.startedAt || "", finishedAt: w.finishedAt || "", duration: num(w.durationSec), unit: st.settings.unit, notes: w.notes || "", bodyWeight: w.bodyWeight || "", readiness: w.readinessScore ?? "", imported: true };
      if (w.sessionType === "throws" || Array.isArray(w.blocks)) {
        return { ...base, type: "throws", implement: w.implement || "", markUnit: w.markUnit || "ft", blocks: (w.blocks || []).map(b => ({ id: b.id || uid(), name: b.name, implement: b.implement || w.implement || "", min: num(b.targetMin) || 4, max: num(b.targetMax) || 8, cue: b.cue || "", attempts: (b.attempts || []).map(a => ({ id: a.id || uid(), mark: a.mark ?? "", foul: a.result === "foul", done: !!a.done })) })) };
      }
      return { ...base, type: "lift", exercises: (w.exercises || []).map(x => {
        const name = x.name || exById[x.exerciseId]?.name || "Exercise";
        return { id: x.id || uid(), name, key: keyOf(name), reps: "", rest: num(x.restSeconds) || 120, notes: x.notes || "", kind: "load", label: "",
          sets: (x.sets || []).map(s => ({ id: s.id || uid(), type: s.type === "warmup" ? "warmup" : "work", tw: "", tr: s.targetReps || "", w: s.weight ?? "", r: s.reps ?? "", done: !!s.done || (String(s.reps ?? "").trim() !== "" && s.done !== false), effort: effortMap[s.difficulty] || "" })) };
      }) };
    };
    st.sessions = (old.workouts || []).map(conv).sort((a, b) => (b.date + (b.finishedAt || "")).localeCompare(a.date + (a.finishedAt || "")));
    // Maxes: saved maxes first, then fill from logged history.
    Object.entries(old.strengthMaxes || {}).forEach(([id, m]) => {
      const name = m.exerciseName || exById[id]?.name; if (!name || !num(m.value)) return;
      st.maxes[keyOf(name)] = { name, value: num(m.value), unit: m.unit || "lb", date: (m.updatedAt || "").slice(0, 10) || today(), source: "tested", history: [{ value: num(m.value), date: (m.updatedAt || "").slice(0, 10) || today(), source: "tested" }] };
    });
    S = st; // needed by helpers below
    st.sessions.slice().reverse().forEach(s => { if (s.type === "lift") updateMaxesFromSession(s, true); });
    // Readiness logs
    (old.readinessLogs || []).forEach(l => { if (l.date && st.readiness[l.date] == null) st.readiness[l.date] = { score: num(l.score), sleep: l.sleep, energy: l.energy, soreness: l.soreness, stress: l.stress, work: l.workHours }; });
    st.goals = (old.goals || []).map(g => ({ id: g.id || uid(), title: g.title || "Goal", current: g.current || "", target: g.target || "", unit: g.unit || "", deadline: g.deadline || "", done: !!g.done }));
    // Custom plans
    (old.templates || []).filter(t => !t.builtIn).forEach(t => {
      const w = { id: "c-" + (t.id || uid()), name: t.name || "My workout", category: t.category || "Custom", type: t.sessionType === "throws" ? "throws" : "lift", description: t.description || "", duration: num(t.duration) || 60, tags: [] };
      if (w.type === "throws") { w.implement = t.implement || ""; w.blocks = (t.blocks || []).map(b => ({ name: b.name, implement: b.implement || t.implement || "", min: num(b.targetMin) || 4, max: num(b.targetMax) || 8, cue: b.cue || "" })); }
      else w.items = (t.exercises || []).map(x => ({ name: x.exerciseName || x.name, sets: num(x.sets) || 3, reps: String(x.reps || "8"), rest: num(x.restSeconds) || 120, notes: x.notes || "", group: x.pairGroup || "", cue: x.pairCue || "", subs: x.substitutes || [] }));
      st.custom.workouts.push(w);
    });
    // Weekly schedule from the old custom week
    if (old.settings?.customScheduleEnabled && Array.isArray(old.settings.customWeek)) {
      old.settings.customWeek.forEach((d, i) => { const w = allWorkouts().find(x => keyOf(x.name) === keyOf(d.templateName)); if (w) st.week[i] = w.id; });
    }
    if (old.draft) st.draft = null; // old drafts are not resumable in the new format
    return st;
  }

  /* ---------- library ---------- */
  function exerciseList() {
    const list = D.exercises.map(([name, category, equipment]) => ({ name, category, equipment }));
    S.custom.exercises.forEach(e => { if (!list.some(x => keyOf(x.name) === keyOf(e.name))) list.push({ ...e, custom: true }); });
    return list;
  }
  let exIndex = null;
  function exInfo(name) {
    if (!exIndex) { exIndex = {}; exerciseList().forEach(e => exIndex[keyOf(e.name)] = e); }
    return exIndex[keyOf(name)] || { name, category: "Custom", equipment: "Other" };
  }
  function allWorkouts() {
    const custom = S.custom.workouts;
    return [...custom, ...D.workouts.filter(w => !custom.some(c => c.id === w.id) && !S.hidden.includes(w.id))];
  }
  const workoutById = id => allWorkouts().find(w => w.id === id) || null;

  // What kind of logging an exercise needs.
  function kindOf(name, reps) {
    const info = exInfo(name);
    if (/(min|sec|yd|yard|meter|\d\s*m\b)/i.test(String(reps))) return "time";
    if (["Bodyweight", "Band", "Foam Roller", "Cardio", "Running", "Ab Wheel"].includes(info.equipment) || /Mobility|Recovery/.test(info.category)) return "bw";
    return "load";
  }
  const isBarbell = name => ["Barbell", "Trap Bar"].includes(exInfo(name).equipment);
  const isLower = name => /Lower|Leg|Glute|Hamstring|Quad|Posterior/i.test(exInfo(name).category) || /squat|deadlift|lunge|leg press|hip thrust|rdl|clean|snatch/i.test(name);

  /* ---------- maxes ---------- */
  function getMax(name) { const m = S.maxes[keyOf(name)]; return m ? { ...m, value: toUnit(m.value, m.unit) } : null; }
  function setMax(name, value, source = "tested", date = today()) {
    const k = keyOf(name); value = num(value);
    const m = S.maxes[k] || { name, history: [] };
    m.name = exInfo(name).name || name; m.value = value; m.unit = U(); m.date = date; m.source = source;
    m.history = [...(m.history || []), { value, unit: U(), date, source }].slice(-60);
    S.maxes[k] = m;
  }
  function bestSet(ex) {
    let best = null;
    (ex.sets || []).forEach(s => { if (s.type === "warmup" || !s.done) return; const v = e1rm(s.w, s.r); if (v && (!best || v > best.e1)) best = { w: num(s.w), r: num(s.r), e1: v }; });
    return best;
  }
  // Returns list of PRs found and raises maxes when a logged set beats them (a "working max").
  function updateMaxesFromSession(sess, silent = false) {
    const prs = [];
    (sess.exercises || []).forEach(ex => {
      if (ex.kind && ex.kind !== "load") return;
      const b = bestSet(ex); if (!b) return;
      const unitFix = sess.unit && sess.unit !== U() ? toUnit(b.e1, sess.unit) : b.e1;
      const cur = getMax(ex.name);
      if (!cur || unitFix > cur.value + 0.01) {
        if (cur) prs.push({ name: ex.name, from: cur.value, to: unitFix, set: `${b.w} × ${b.r}` });
        if (S.settings.autoMax || !cur) setMax(ex.name, Math.round(unitFix * 10) / 10, "estimated", sess.date);
      }
    });
    return prs;
  }
  // Best e1RM per session for one lift, for charts.
  function liftSeries(name) {
    const k = keyOf(name), out = [];
    S.sessions.filter(s => s.type === "lift").forEach(s => {
      let best = 0, top = "";
      (s.exercises || []).filter(x => x.key === k || keyOf(x.name) === k).forEach(x => { const b = bestSet(x); if (b && b.e1 > best) { best = b.e1; top = `${b.w} × ${b.r}`; } });
      if (best) out.push({ date: s.date, value: toUnit(best, s.unit), top });
    });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  function lastPerformance(name) {
    const k = keyOf(name);
    for (const s of S.sessions) {
      if (s.type !== "lift") continue;
      const x = (s.exercises || []).find(e => e.key === k || keyOf(e.name) === k);
      if (x && x.sets.some(t => t.done)) return { session: s, ex: x };
    }
    return null;
  }

  /* ---------- training block & readiness ---------- */
  const PHASES = [
    { name: "Base", f: .95, sets: 1, note: "Smooth, crisp reps. Leave 2–3 in the tank." },
    { name: "Build", f: 1.0, sets: 1, note: "Normal working loads. Leave 1–2 in the tank." },
    { name: "Peak", f: 1.04, sets: 1, note: "Heaviest week. Fast bar speed still matters." },
    { name: "Deload", f: .85, sets: .6, note: "Lighter and fewer sets so you recover and come back stronger." }
  ];
  function phaseFor(date = today()) {
    if (!S.settings.periodize) return null;
    const len = S.block.length || 4;
    if (date < S.block.start) return null;
    const w = Math.floor(daysBetween(S.block.start, date) / 7);
    const idx = ((w % len) + len) % len;
    const ph = PHASES[Math.min(idx, PHASES.length - 1)];
    return { ...ph, week: idx + 1, of: len };
  }
  function readinessScore(r) {
    if (!r) return null;
    let sc = 70;
    const sl = num(r.sleep);
    sc += sl >= 8.5 ? 14 : sl >= 7.5 ? 9 : sl >= 6.5 ? 2 : sl >= 5.5 ? -8 : sl > 0 ? -18 : 0;
    sc += ({ 1: -16, 2: -8, 3: 0, 4: 6, 5: 10 })[num(r.energy)] || 0;
    sc += ({ 1: 4, 2: 1, 3: -5, 4: -11, 5: -17 })[num(r.soreness)] || 0;
    sc += ({ 1: 4, 2: 1, 3: -5, 4: -10, 5: -15 })[num(r.stress)] || 0;
    const wk = num(r.work); sc += wk > 10 ? -12 : wk > 8 ? -7 : wk > 6 ? -3 : 0;
    return clamp(Math.round(sc), 0, 100);
  }
  function readinessBand(score) {
    if (score == null) return null;
    if (score >= 80) return { label: "Ready", cls: "good", f: 1.0, msg: "Green light. Train the plan as written." };
    if (score >= 62) return { label: "Solid", cls: "ok", f: .97, msg: "Loads trimmed 3%. Skip any grinders." };
    if (score >= 45) return { label: "Limited", cls: "warn", f: .93, msg: "Loads trimmed 7%. Hit the main lift, keep accessories light." };
    return { label: "Recovery", cls: "bad", f: .88, msg: "Loads trimmed 12%. Think about swapping to recovery or technique." };
  }
  const todaysReadiness = () => { const r = S.readiness[today()]; if (!r) return null; const score = r.score ?? readinessScore(r); return { ...r, score, band: readinessBand(score) }; };

  /* ---------- scheduling ---------- */
  function scheduledFor(date) {
    if (Object.prototype.hasOwnProperty.call(S.schedule, date)) return S.schedule[date] ? workoutById(S.schedule[date]) : null;
    const id = S.week[pd(date).getDay()];
    return id ? workoutById(id) : null;
  }
  const sessionsOn = date => S.sessions.filter(s => s.date === date);

  /* ---------- prescription engine ---------- */
  // Works out the target load for one exercise at a rep target, explaining where it came from.
  function prescribe(name, reps, opts = {}) {
    const r = firstNum(reps);
    const kind = kindOf(name, reps);
    if (kind !== "load" || !r) return { w: "", why: "", pct: 0 };
    const ph = opts.phase === undefined ? phaseFor(opts.date || today()) : opts.phase;
    const rd = opts.readiness === undefined ? todaysReadiness() : opts.readiness;
    const pf = (ph?.f || 1) * (rd?.band?.f || 1);
    const basePct = opts.pct ? num(opts.pct) / 100 : pctFor(r);
    const max = getMax(name);
    if (max && max.value) {
      const w = roundW(max.value * basePct * pf);
      return { w, pct: Math.round(basePct * pf * 100), why: `${Math.round(basePct * pf * 100)}% of ${fmtNum(max.value)} max`, src: "max" };
    }
    const last = lastPerformance(name);
    if (last) {
      const b = bestSet(last.ex);
      if (b) {
        const est = toUnit(b.e1, last.session.unit);
        const w = roundW(est * basePct * pf);
        return { w, pct: 0, why: `From last time (${b.w}×${b.r})`, src: "history" };
      }
    }
    return { w: "", pct: 0, why: "Log a set to calibrate", src: "none" };
  }

  function warmupRamp(work) {
    const bar = U() === "kg" ? 20 : 45;
    if (work < bar * 2) return [];
    const ramp = [[.4, 5], [.6, 3], [.8, 2]];
    if (work >= bar * 5) ramp.splice(2, 0, [.7, 2]);
    return ramp.map(([p, r]) => ({ w: Math.max(bar, roundW(work * p)), r })).filter((s, i, a) => i === 0 || s.w > a[i - 1].w);
  }

  function letterLabels(items) {
    let letter = 64, prevGroup = null, idx = 0;
    return items.map(it => {
      const g = it.group || "";
      if (g && g === prevGroup) idx++; else { letter++; idx = 1; }
      prevGroup = g || null;
      const sameGroupCount = g ? items.filter(x => x.group === g).length : 1;
      return String.fromCharCode(letter) + (sameGroupCount > 1 ? idx : "");
    });
  }

  function buildSession(w, date = today()) {
    const ph = w.type === "lift" ? phaseFor(date) : null;
    const rd = todaysReadiness();
    const sess = { id: uid(), workoutId: w.id, name: w.name, type: w.type, date, startedAt: new Date().toISOString(), finishedAt: "", duration: 0, unit: U(), phase: ph ? `${ph.name} (wk ${ph.week})` : "", readiness: rd?.score ?? "", notes: "", bodyWeight: "" };
    if (w.type === "throws") {
      sess.implement = w.implement || ""; sess.markUnit = S.settings.markUnit;
      sess.blocks = (w.blocks || []).map(b => ({ id: uid(), name: b.name, implement: b.implement || w.implement || "", min: b.min || 4, max: b.max || 8, cue: b.cue || "", attempts: Array.from({ length: b.min || 4 }, () => ({ id: uid(), mark: "", foul: false, done: false })) }));
      return sess;
    }
    const labels = letterLabels(w.items || []);
    sess.exercises = (w.items || []).map((it, i) => makeExercise(it, labels[i], ph, rd, date));
    return sess;
  }
  function makeExercise(it, label, ph = phaseFor(), rd = todaysReadiness(), date = today()) {
    const kind = kindOf(it.name, it.reps);
    const nSets = Math.max(1, Math.round((num(it.sets) || 3) * (ph && kind === "load" ? ph.sets : 1)));
    const p = prescribe(it.name, it.reps, { phase: ph, readiness: rd, pct: it.pct, date });
    const tr = String(it.reps || "");
    const sets = [];
    if (kind === "load" && S.settings.warmupSets && isBarbell(it.name) && p.w && label && /^[A-B]/.test(label)) {
      warmupRamp(p.w).forEach(s => sets.push({ id: uid(), type: "warmup", tw: s.w, tr: String(s.r), w: s.w, r: "", done: false, effort: "" }));
    }
    for (let i = 0; i < nSets; i++) sets.push({ id: uid(), type: "work", tw: p.w, tr, w: p.w, r: "", done: false, effort: "" });
    const last = lastPerformance(it.name);
    const lastTxt = last ? last.ex.sets.filter(s => s.done && s.type !== "warmup").map(s => kind === "load" && s.w ? `${s.w}×${s.r}` : s.r).slice(0, 6).join(", ") : "";
    return { id: uid(), name: it.name, key: keyOf(it.name), label: label || "", reps: tr, pct: it.pct || "", rest: num(it.rest) || S.settings.rest, notes: it.notes || "", cue: it.cue || "", subs: substitutesFor(it), kind, why: p.why, last: lastTxt, lastDate: last?.session.date || "", sets };
  }
  function substitutesFor(it) {
    const list = [...(it.subs || []), ...(D.subs[it.name] || [])];
    if (!list.length) {
      const info = exInfo(it.name);
      exerciseList().filter(e => e.category === info.category && e.equipment === info.equipment && keyOf(e.name) !== keyOf(it.name)).slice(0, 4).forEach(e => list.push(e.name));
    }
    return [...new Set(list)].filter(n => keyOf(n) !== keyOf(it.name)).slice(0, 8);
  }

  /* ---------- icons ---------- */
  const SV = (d, extra = "") => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
  const ICONS = {
    lift: SV('<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>'),
    throws: SV('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
    power: SV('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
    plyo: SV('<path d="M4 20h16M7 16l3-8 4 5 3-7"/>'),
    recovery: SV('<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>'),
    core: SV('<rect x="7" y="3" width="10" height="18" rx="4"/><path d="M7 9h10M7 15h10M12 3v18"/>'),
    cardio: SV('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
    play: SV('<path d="M7 4l13 8-13 8z" fill="currentColor"/>')
  };
  function catStyle(w) {
    const c = keyOf(w.category || ""), t = w.type;
    if (t === "throws" || c === "throws") return { icon: ICONS.throws, hue: "violet" };
    if (/power|olympic/.test(c)) return { icon: ICONS.power, hue: "orange" };
    if (/plyo/.test(c)) return { icon: ICONS.plyo, hue: "teal" };
    if (/hypertrophy|bodybuild/.test(c)) return { icon: ICONS.lift, hue: "pink" };
    if (/recovery|mobility/.test(c)) return { icon: ICONS.recovery, hue: "green" };
    if (/core/.test(c)) return { icon: ICONS.core, hue: "amber" };
    if (/condition/.test(c)) return { icon: ICONS.cardio, hue: "green" };
    return { icon: ICONS.lift, hue: "blue" };
  }
  const tile = w => { const st = catStyle(w); return `<span class="tile h-${st.hue}">${st.icon}</span>`; };

  /* ---------- rendering helpers ---------- */
  function setTop(eyebrow, title) { $("#topEyebrow").textContent = eyebrow; $("#topTitle").textContent = title; }
  function toast(msg, ms = 2600) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => t.hidden = true, ms); }
  function openSheet(html) { $("#sheetContent").innerHTML = html; $("#sheetBackdrop").hidden = false; document.body.classList.add("locked"); }
  function closeSheet() { $("#sheetBackdrop").hidden = true; document.body.classList.remove("locked"); R.picker = null; if (R.guide) stopGuide(); }
  const empty = (title, text) => `<div class="empty"><div class="empty-ic">${ICONS.lift}</div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
  function buzz(p = 30) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } }

  function render() {
    exIndex = null;
    document.documentElement.dataset.theme = S.settings.theme;
    $$("#tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === R.tab));
    const v = $("#view");
    ({ today: renderToday, calendar: renderCalendar, workouts: renderWorkouts, progress: renderProgress, history: renderProfile })[R.tab](v);
  }

  /* ---------- TODAY ---------- */
  function workoutPreview(w, date = today()) {
    if (!w) return "";
    if (w.type === "throws") return `<ul class="preview">${w.blocks.map(b => `<li><span>${esc(b.name)}</span><b>${b.min}–${b.max} throws</b></li>`).join("")}</ul>`;
    const ph = phaseFor(date), rd = date === today() ? todaysReadiness() : null;
    const labels = letterLabels(w.items);
    return `<ul class="preview">${w.items.map((it, i) => {
      const p = prescribe(it.name, it.reps, { phase: ph, readiness: rd, pct: it.pct, date });
      const sets = kindOf(it.name, it.reps) === "load" && ph ? Math.max(1, Math.round(it.sets * ph.sets)) : it.sets;
      return `<li><span><i class="lbl">${labels[i]}</i>${esc(it.name)}</span><b>${sets}×${esc(it.reps)}${p.w ? ` · ${p.w}` : ""}</b></li>`;
    }).join("")}</ul>`;
  }

  function renderToday(v) {
    const d = today(), w = scheduledFor(d), done = sessionsOn(d), ph = phaseFor(d), rd = todaysReadiness();
    setTop(fmtDate(d, { weekday: "long", month: "long", day: "numeric" }).toUpperCase(), S.settings.name ? `Let's work, ${S.settings.name}` : "Today");
    let html = "";
    if (S.draft) {
      html += `<div class="card draft"><div><div class="eyebrow">IN PROGRESS</div><h3>${esc(S.draft.name)}</h3><p class="muted">${completedSets(S.draft)} sets logged · started ${new Date(S.draft.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p></div><button class="btn primary" data-act="resume">Resume</button></div>`;
    }
    // Readiness
    if (!rd) html += `<button class="card checkin" data-act="readiness"><div><div class="eyebrow">DAILY CHECK-IN</div><h3>How are you feeling?</h3><p class="muted">20 seconds. Today's weights adjust to it.</p></div><span class="chev">›</span></button>`;
    else html += `<button class="card readiness ${rd.band.cls}" data-act="readiness"><div class="score" style="--p:${rd.score}"><span>${rd.score}</span></div><div><div class="eyebrow">READINESS · ${rd.band.label.toUpperCase()}</div><p>${esc(rd.band.msg)}</p></div></button>`;
    // Today's workout
    if (w) {
      html += `<div class="card hero"><div class="row between"><div><div class="eyebrow">${ph && w.type === "lift" ? `WEEK ${ph.week} OF ${ph.of} · ${ph.name.toUpperCase()}` : esc((w.category || "").toUpperCase())}</div><h2>${esc(w.name)}</h2></div><span class="pill">${w.duration || 60} min</span></div>
        ${ph && w.type === "lift" ? `<p class="muted small">${esc(ph.note)}</p>` : ""}
        ${workoutPreview(w, d)}
        <div class="row gap">${done.some(s => s.workoutId === w.id) ? `<span class="pill good">✓ Completed</span>` : ""}<button class="btn primary grow" data-act="start" data-id="${w.id}">${ICONS.play}${done.some(s => s.workoutId === w.id) ? "Do it again" : "Start workout"}</button><button class="btn ghost" data-act="day" data-date="${d}">Change</button></div></div>`;
    } else {
      html += `<div class="card hero"><div class="eyebrow">REST DAY</div><h2>Nothing scheduled</h2><p class="muted">Recover, or pick something to do.</p><div class="row gap"><button class="btn primary grow" data-act="day" data-date="${d}">Pick a workout</button><button class="btn ghost" data-act="start-empty">Empty workout</button></div></div>`;
    }
    done.forEach(s => html += sessionCard(s));
    html += miniCalendar(R.homeMonth || d.slice(0, 7));
    html += musclesCard(R.musDays || 7);
    // Recent PRs
    const prs = recentPRs(5);
    if (prs.length) html += `<h4 class="section">Recent PRs</h4><div class="card list">${prs.map(p => `<div class="li"><div><b>${esc(p.name)}</b><div class="muted small">${fmtDate(p.date)} · ${esc(p.set)}</div></div><span class="pill good">${fmtNum(p.to)} ${U()}</span></div>`).join("")}</div>`;
    html += `<div class="row gap mt"><button class="btn ghost grow" data-act="tab" data-tab="workouts">Browse workouts</button><button class="btn ghost grow" data-act="guide-pick">Warm-ups</button></div>`;
    if (!S.lastBackup || daysBetween(S.lastBackup, d) > 14) html += `<button class="card subtle" data-act="export"><div><b>Back up your data</b><p class="muted small">${S.lastBackup ? `Last backup ${fmtDate(S.lastBackup)}` : "You haven't made a backup yet"}. Tap to save a file.</p></div><span class="chev">›</span></button>`;
    v.innerHTML = html;
  }
  const shortName = w => w.name.replace(/Bodybuilding|Contrast|Technique|Practice|Workout/gi, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");
  const completedSets = s => s.type === "throws" ? (s.blocks || []).reduce((a, b) => a + b.attempts.filter(x => x.done).length, 0) : (s.exercises || []).reduce((a, x) => a + x.sets.filter(t => t.done && t.type !== "warmup").length, 0);
  const volume = s => (s.exercises || []).reduce((a, x) => a + x.sets.filter(t => t.done && t.type !== "warmup").reduce((b, t) => b + toUnit(t.w, s.unit) * num(t.r), 0), 0);
  function recentPRs(n) { const out = []; S.sessions.forEach(s => (s.prs || []).forEach(p => out.push({ ...p, date: s.date }))); return out.slice(0, n); }
  function sessionCard(s) {
    const w = workoutById(s.workoutId) || { category: s.type === "throws" ? "Throws" : "Strength", type: s.type };
    return `<button class="card session-card" data-act="view-session" data-id="${s.id}">${tile(w)}<div class="grow"><b>${esc(s.name)}</b><div class="muted small">${fmtDate(s.date)}${s.duration ? ` · ${fmtDur(s.duration)}` : ""}</div><div class="meta">${s.type === "throws" ? `<span>${completedSets(s)} throw${completedSets(s) === 1 ? "" : "s"}</span>${bestMark(s) ? `<span>Best ${bestMark(s)} ${esc(s.markUnit)}</span>` : ""}` : `<span>${completedSets(s)} sets</span><span>${fmtNum(volume(s))} ${U()}</span>`}${(s.prs || []).length ? `<span class="pr">🏆 ${s.prs.length} PR</span>` : ""}</div></div><span class="chev">›</span></button>`;
  }
  const bestMark = s => Math.max(0, ...(s.blocks || []).flatMap(b => b.attempts.filter(a => a.done && !a.foul).map(a => num(a.mark)))) || 0;

  /* ---------- readiness sheet ---------- */
  function openReadiness() {
    const r = S.readiness[today()] || {};
    const scale = (key, label, lo, hi) => `<div class="field"><label>${label}</label><div class="seg" data-seg="${key}">${[1, 2, 3, 4, 5].map(n => `<button class="${num(r[key]) === n ? "on" : ""}" data-val="${n}">${n}</button>`).join("")}</div><div class="seg-legend"><span>${lo}</span><span>${hi}</span></div></div>`;
    openSheet(`<h3>Daily check-in</h3><p class="muted small">Your answers set how heavy today's suggested weights are.</p>
      <div class="field"><label>Hours of sleep</label><input id="rdSleep" type="number" inputmode="decimal" step="0.5" value="${esc(r.sleep ?? "")}" placeholder="8"></div>
      ${scale("energy", "Energy", "Drained", "Great")}${scale("soreness", "Soreness", "Fresh", "Very sore")}${scale("stress", "Stress", "Calm", "Maxed out")}
      <div class="field"><label>Hours of physical work today</label><input id="rdWork" type="number" inputmode="decimal" step="0.5" value="${esc(r.work ?? "")}" placeholder="0"></div>
      <div class="row gap mt"><button class="btn primary grow" data-act="save-readiness">Save</button>${S.readiness[today()] ? `<button class="btn ghost" data-act="clear-readiness">Clear</button>` : ""}</div>`);
  }
  function saveReadiness() {
    const r = { sleep: $("#rdSleep").value, work: $("#rdWork").value };
    $$("[data-seg]").forEach(g => { const on = $(".on", g); r[g.dataset.seg] = on ? num(on.dataset.val) : 3; });
    r.score = readinessScore(r);
    S.readiness[today()] = r; save(); closeSheet(); render();
    toast(`Readiness ${r.score}: ${readinessBand(r.score).label}`);
  }

  /* ---------- CALENDAR ---------- */
  function renderCalendar(v) {
    const m = R.calMonth || today().slice(0, 7);
    R.calMonth = m;
    const first = pd(m + "-01"), start = addDays(m + "-01", -first.getDay());
    setTop("SCHEDULE", first.toLocaleDateString(undefined, { month: "long", year: "numeric" }));
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), w = scheduledFor(d), did = sessionsOn(d), out = d.slice(0, 7) !== m;
      const ph = phaseFor(d);
      const past = d < today();
      cells += `<button class="cell ${out ? "out" : ""} ${d === today() ? "today" : ""} ${ph && ph.name === "Deload" ? "deload" : ""}" data-act="day" data-date="${d}"><b>${pd(d).getDate()}</b>${did.length ? `<i class="dot done"></i>` : w ? `<i class="dot ${past ? "missed" : w.type}"></i>` : "<i></i>"}<small>${did.length ? esc(shortName(workoutById(did[0].workoutId) || did[0])) : w && !past ? esc(shortName(w)) : ""}</small></button>`;
    }
    const ph = phaseFor(today());
    v.innerHTML = `<div class="row between mb"><button class="btn ghost sm" data-act="cal-move" data-n="-1" aria-label="Previous month">‹</button><button class="btn ghost sm" data-act="cal-today">Jump to today</button><button class="btn ghost sm" data-act="cal-move" data-n="1" aria-label="Next month">›</button></div>
      <div class="cal"><div class="cal-head">${DAY.map(x => `<span>${x[0]}</span>`).join("")}</div><div class="cal-grid">${cells}</div></div>
      <div class="legend"><span><i class="dot lift"></i>Lift</span><span><i class="dot throws"></i>Throws</span><span><i class="dot done"></i>Done</span><span><i class="dot missed"></i>Missed</span>${S.settings.periodize ? `<span><i class="sq deload"></i>Deload week</span>` : ""}</div>
      <h4 class="section">Weekly plan</h4>
      <div class="card list">${DAYLONG.map((n, i) => { const w = workoutById(S.week[i]); return `<button class="li" data-act="week-day" data-i="${i}"><div><b>${n}</b><div class="muted small">${w ? esc(w.name) : "Rest"}</div></div><span class="chev">›</span></button>`; }).join("")}</div>
      <h4 class="section">Training block</h4>
      <div class="card"><div class="row between"><div><b>${S.settings.periodize ? `Week ${ph.week} of ${ph.of} · ${ph.name}` : "Periodization off"}</b><p class="muted small">${S.settings.periodize ? `A ${S.block.length}-week wave: Base 95% → Build 100% → Peak 104% → Deload 85%. Started ${fmtDate(S.block.start)}.` : "Every week uses the same loads."}</p></div></div>
      <div class="row gap mt"><button class="btn ghost grow" data-act="block-restart">Start new block this week</button><button class="btn ghost" data-act="toggle-periodize">${S.settings.periodize ? "Turn off" : "Turn on"}</button></div></div>`;
  }
  function openDay(date) {
    const w = scheduledFor(date), did = sessionsOn(date), override = Object.prototype.hasOwnProperty.call(S.schedule, date);
    const ph = phaseFor(date);
    openSheet(`<div class="eyebrow">${fmtDate(date, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}${ph ? ` · WEEK ${ph.week} ${ph.name.toUpperCase()}` : ""}</div>
      <h3>${w ? esc(w.name) : "Rest day"}</h3>${override ? `<p class="muted small">Changed from your weekly plan.</p>` : ""}
      ${w ? workoutPreview(w, date) : ""}
      ${did.map(sessionCard).join("")}
      <div class="stack mt">${w && date <= today() ? `<button class="btn primary" data-act="start" data-id="${w.id}" data-date="${date}">Start ${date === today() ? "" : "(log for this day)"}</button>` : ""}
      <button class="btn ghost" data-act="pick-for-day" data-date="${date}">${w ? "Swap workout" : "Schedule a workout"}</button>
      ${w ? `<button class="btn ghost" data-act="set-rest" data-date="${date}">Make it a rest day</button>` : ""}
      ${override ? `<button class="btn ghost" data-act="reset-day" data-date="${date}">Back to weekly plan</button>` : ""}
      ${date <= today() ? `<button class="btn ghost" data-act="start-empty" data-date="${date}">Log an empty workout</button>` : ""}</div>`);
  }
  function openWorkoutPicker(onPick, title = "Choose a workout", allowRest = false) {
    R.picker = { onPick, q: "", cat: "All", allowRest, title };
    renderPicker();
  }
  function renderPicker() {
    const p = R.picker; if (!p) return;
    const cats = ["All", ...new Set(allWorkouts().map(w => w.category))];
    const list = allWorkouts().filter(w => (p.cat === "All" || w.category === p.cat) && (!p.q || keyOf(w.name + " " + w.description).includes(keyOf(p.q))));
    const body = `<h3>${esc(p.title)}</h3><input class="search" id="pickQ" placeholder="Search workouts" value="${esc(p.q)}"><div class="chips">${cats.map(c => `<button class="chip ${c === p.cat ? "on" : ""}" data-act="pick-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      <div class="list" id="pickList">${p.allowRest ? `<button class="li" data-act="pick-w" data-id=""><b>Rest</b></button>` : ""}${list.map(w => `<button class="li" data-act="pick-w" data-id="${w.id}"><div><b>${esc(w.name)}</b><div class="muted small">${esc(w.category)} · ${w.duration || 60} min${w.type === "throws" ? " · throws" : ""}</div></div></button>`).join("")}</div>`;
    if ($("#pickQ")) { $("#pickList").outerHTML = `<div class="list" id="pickList">${body.split('id="pickList">')[1]}`; $$(".chip", $("#sheetContent")).forEach(c => c.classList.toggle("on", c.dataset.cat === p.cat)); }
    else openSheet(body);
  }

  /* ---------- WORKOUTS ---------- */
  function renderWorkouts(v) {
    setTop("LIBRARY", "Workouts");
    const cats = ["All", "Mine", ...new Set(allWorkouts().map(w => w.category))];
    const list = allWorkouts().filter(w => (R.wFilter === "All" || (R.wFilter === "Mine" ? !w.builtIn : w.category === R.wFilter)) && (!R.wQuery || keyOf(w.name + " " + w.description + " " + (w.items || []).map(i => i.name).join(" ")).includes(keyOf(R.wQuery))));
    v.innerHTML = `<div class="row gap"><input class="search grow" id="wQ" placeholder="Search workouts or exercises" value="${esc(R.wQuery)}"><button class="btn primary" data-act="new-workout">+ New</button></div>
      <div class="chips">${cats.map(c => `<button class="chip ${c === R.wFilter ? "on" : ""}" data-act="w-filter" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      <div id="wList">${list.length ? list.map(w => `<button class="card wcard" data-act="open-workout" data-id="${w.id}">${tile(w)}<div class="grow"><b>${esc(w.name)}</b><p class="muted small clamp2">${esc(w.description || (w.items || w.blocks || []).map(x => x.name).slice(0, 4).join(", "))}</p><div class="meta"><span>${esc(w.category)}</span><span>${w.duration || 60} min</span><span>${(w.items || w.blocks || []).length} ${w.type === "throws" ? "blocks" : "exercises"}</span>${w.builtIn ? "" : `<span class="mine">Mine</span>`}</div></div></button>`).join("") : empty("No matches", "Try a different search.")}</div>`;
  }
  function openWorkout(id) {
    const w = workoutById(id); if (!w) return;
    const days = S.week.map((x, i) => x === id ? DAY[i] : null).filter(Boolean);
    openSheet(`<div class="eyebrow">${esc(w.category)} · ${w.duration || 60} MIN</div><h3>${esc(w.name)}</h3><p class="muted small">${esc(w.description || "")}</p>
      ${workoutPreview(w)}${days.length ? `<p class="muted small">On your weekly plan: ${days.join(", ")}</p>` : ""}
      <div class="stack mt"><button class="btn primary" data-act="start" data-id="${w.id}">Start now</button>
      <button class="btn ghost" data-act="schedule-workout" data-id="${w.id}">Put on a day…</button>
      <button class="btn ghost" data-act="edit-workout" data-id="${w.id}">${w.builtIn ? "Customize (makes your own copy)" : "Edit"}</button>
      ${w.builtIn ? `<button class="btn ghost danger" data-act="hide-workout" data-id="${w.id}">Hide from library</button>` : `<button class="btn ghost danger" data-act="delete-workout" data-id="${w.id}">Delete</button>`}</div>`);
  }
  function openScheduleWorkout(id) {
    const w = workoutById(id);
    openSheet(`<h3>Schedule ${esc(w.name)}</h3><p class="muted small">Add it to your weekly plan (repeats every week), or just one date.</p>
      <div class="field"><label>Every week on</label><div class="seg multi" id="weekPick">${DAY.map((d, i) => `<button class="${S.week[i] === id ? "on" : ""}" data-val="${i}">${d}</button>`).join("")}</div></div>
      <div class="field"><label>Or one date</label><input type="date" id="oneDate" value="${today()}"></div>
      <div class="row gap mt"><button class="btn primary grow" data-act="save-schedule-workout" data-id="${id}">Save</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
  }

  /* ---------- workout editor ---------- */
  let draftW = null;
  function editWorkout(id) {
    const src = id ? workoutById(id) : null;
    draftW = src ? JSON.parse(JSON.stringify(src)) : { id: "c-" + uid(), name: "", category: "Custom", type: "lift", description: "", duration: 60, items: [], tags: [] };
    if (src?.builtIn) { draftW.id = "c-" + uid(); draftW.builtIn = false; draftW.name = src.name + " (mine)"; draftW.replaces = src.id; }
    renderEditor();
  }
  function renderEditor() {
    const w = draftW;
    const rows = w.type === "throws"
      ? (w.blocks || []).map((b, i) => `<div class="ed-row"><div class="row between"><b>${esc(b.name)}</b><span class="row gap-s"><button class="icon-sm" data-act="ed-move" data-i="${i}" data-n="-1">↑</button><button class="icon-sm" data-act="ed-move" data-i="${i}" data-n="1">↓</button><button class="icon-sm" data-act="ed-del" data-i="${i}">✕</button></span></div>
          <div class="grid3"><label>Name<input data-ed="name" data-i="${i}" value="${esc(b.name)}"></label><label>Min<input type="number" data-ed="min" data-i="${i}" value="${b.min}"></label><label>Max<input type="number" data-ed="max" data-i="${i}" value="${b.max}"></label></div><label>Cue<input data-ed="cue" data-i="${i}" value="${esc(b.cue || "")}"></label></div>`).join("")
      : (w.items || []).map((it, i) => `<div class="ed-row"><div class="row between"><b>${esc(it.name)}</b><span class="row gap-s"><button class="icon-sm" data-act="ed-move" data-i="${i}" data-n="-1">↑</button><button class="icon-sm" data-act="ed-move" data-i="${i}" data-n="1">↓</button><button class="icon-sm" data-act="ed-del" data-i="${i}">✕</button></span></div>
          <div class="grid5"><label>Sets<input type="number" inputmode="numeric" data-ed="sets" data-i="${i}" value="${it.sets}"></label><label>Reps<input data-ed="reps" data-i="${i}" value="${esc(it.reps)}"></label><label>% max<input type="number" inputmode="numeric" data-ed="pct" data-i="${i}" value="${esc(it.pct || "")}" placeholder="auto"></label><label>Rest s<input type="number" inputmode="numeric" data-ed="rest" data-i="${i}" value="${it.rest || ""}"></label><label>Pair<input data-ed="group" data-i="${i}" value="${esc(it.group || "")}" placeholder="—" maxlength="2"></label></div>
          <label>Notes<input data-ed="notes" data-i="${i}" value="${esc(it.notes || "")}"></label></div>`).join("");
    openSheet(`<h3>${w.name ? "Edit workout" : "New workout"}</h3>
      <label>Name<input id="edName" value="${esc(w.name)}" placeholder="Upper Strength"></label>
      <div class="grid3"><label>Type<select id="edType"><option value="lift" ${w.type === "lift" ? "selected" : ""}>Lift</option><option value="throws" ${w.type === "throws" ? "selected" : ""}>Throws</option></select></label><label>Category<input id="edCat" value="${esc(w.category || "")}"></label><label>Minutes<input id="edDur" type="number" value="${w.duration || 60}"></label></div>
      <label>Description<input id="edDesc" value="${esc(w.description || "")}"></label>
      <p class="muted small">Leave “% max” blank and LiftLog picks the % from the rep target. Give two exercises the same Pair letter to superset them.</p>
      <div id="edRows">${rows || `<p class="muted">No ${w.type === "throws" ? "blocks" : "exercises"} yet.</p>`}</div>
      <button class="btn ghost full" data-act="${w.type === "throws" ? "ed-add-block" : "ed-add-ex"}">+ Add ${w.type === "throws" ? "practice block" : "exercise"}</button>
      <div class="row gap mt"><button class="btn primary grow" data-act="ed-save">Save workout</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
  }
  function syncEditor() {
    const w = draftW; if (!w || !$("#edName")) return;
    w.name = $("#edName").value.trim(); w.category = $("#edCat").value.trim() || "Custom"; w.duration = num($("#edDur").value) || 60; w.description = $("#edDesc").value;
    const t = $("#edType").value;
    if (t !== w.type) { w.type = t; if (t === "throws") w.blocks = w.blocks || []; else w.items = w.items || []; }
    $$("[data-ed]").forEach(inp => {
      const list = w.type === "throws" ? w.blocks : w.items; const it = list[num(inp.dataset.i)]; if (!it) return;
      const f = inp.dataset.ed; let val = inp.value;
      if (["sets", "rest", "min", "max"].includes(f)) val = num(val);
      if (f === "pct") val = val ? num(val) : "";
      if (f === "group") val = val.trim().toUpperCase();
      it[f] = val;
    });
  }

  /* ---------- exercise picker ---------- */
  function openExercisePicker(onPick) {
    R.exPick = { onPick, q: "", cat: "All" };
    renderExPicker(true);
  }
  function renderExPicker(first) {
    const p = R.exPick;
    const cats = ["All", ...new Set(exerciseList().map(e => e.category))];
    const list = exerciseList().filter(e => (p.cat === "All" || e.category === p.cat) && (!p.q || keyOf(e.name + " " + e.equipment).includes(keyOf(p.q)))).slice(0, 80);
    const rows = list.map(e => `<button class="li" data-act="ex-pick" data-name="${esc(e.name)}"><div><b>${esc(e.name)}</b><div class="muted small">${esc(e.category)} · ${esc(e.equipment)}${getMax(e.name) ? ` · max ${fmtNum(getMax(e.name).value)}` : ""}</div></div><span class="add">+</span></button>`).join("") + (p.q && !list.some(e => keyOf(e.name) === keyOf(p.q)) ? `<button class="li" data-act="ex-create" data-name="${esc(p.q)}"><div><b>Create “${esc(p.q)}”</b><div class="muted small">Add as a custom exercise</div></div><span class="add">+</span></button>` : "");
    if (!first && $("#exList")) { $("#exList").innerHTML = rows; $$(".chip", $("#sheetContent")).forEach(c => c.classList.toggle("on", c.dataset.cat === p.cat)); return; }
    openSheet(`<h3>Add exercise</h3><input class="search" id="exQ" placeholder="Search ${exerciseList().length} exercises" value="${esc(p.q)}"><div class="chips">${cats.map(c => `<button class="chip ${c === p.cat ? "on" : ""}" data-act="ex-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div><div class="list" id="exList">${rows}</div>`);
  }

  /* ---------- ACTIVE SESSION ---------- */
  function startWorkout(id, date = today()) {
    if (S.draft && !confirm(`You have "${S.draft.name}" in progress. Replace it?`)) return;
    const w = id ? workoutById(id) : { id: "", name: "Workout", type: "lift", items: [] };
    S.draft = buildSession(w, date); R.exIdx = 0; R.scrollTop0 = true;
    save(true); closeSheet(); openSession();
  }
  function openSession() {
    if (!S.draft) return;
    $("#session").hidden = false; document.body.classList.add("in-session");
    renderSession();
    clearInterval(R.timer); R.timer = setInterval(tickClock, 1000);
  }
  function closeSessionView() { $("#session").hidden = true; document.body.classList.remove("in-session"); clearInterval(R.timer); render(); }
  function tickClock() { const el = $("#sessClock"); if (el && S.draft) el.textContent = fmtDur((Date.now() - new Date(S.draft.startedAt)) / 1000); }

  function renderSession() {
    const s = S.draft; if (!s) return;
    const el = $("#session");
    const total = s.type === "throws" ? s.blocks.reduce((a, b) => a + b.attempts.length, 0) : s.exercises.reduce((a, x) => a + x.sets.filter(t => t.type !== "warmup").length, 0);
    const doneN = completedSets(s);
    const scroll = el.scrollTop;
    const focus = s.type === "lift" && R.sessMode !== "list" && s.exercises.length;
    if (focus) R.exIdx = clamp(R.exIdx ?? firstOpenIdx(s), 0, s.exercises.length - 1);
    const top = `<header class="sess-top"><button class="btn ghost sm" data-act="sess-min">‹ Hide</button><div class="center"><b>${esc(s.name)}</b><div class="muted small"><span id="sessClock">0:00</span> · ${doneN}/${total} ${s.type === "throws" ? "throws" : "sets"}</div></div><button class="btn primary sm" data-act="sess-finish">Finish</button></header>
      <div class="progressbar"><i style="width:${total ? Math.round(doneN / total * 100) : 0}%"></i></div>`;
    const extras = `<div class="field mt"><label>Body weight (${U()})</label><input type="number" inputmode="decimal" data-sf="bodyWeight" value="${esc(s.bodyWeight)}"></div>
        <div class="field"><label>Session notes</label><textarea data-sf="notes" rows="2" placeholder="How did it go?">${esc(s.notes)}</textarea></div>
        <div class="row gap mt"><button class="btn primary grow" data-act="sess-finish">Finish workout</button><button class="btn ghost danger" data-act="sess-discard">Discard</button></div>`;
    if (focus) {
      const x = s.exercises[R.exIdx];
      el.innerHTML = top + `<div class="ex-strip">${s.exercises.map((e, i) => { const w = e.sets.filter(t => t.type !== "warmup"); const st = w.length && w.every(t => t.done) ? "done" : w.some(t => t.done) ? "part" : ""; return `<button class="strip-chip ${i === R.exIdx ? "on" : ""} ${st} ${e.skipped ? "skipped" : ""}" data-act="ex-go" data-i="${i}">${esc(e.label || String(i + 1))}</button>`; }).join("")}<button class="strip-chip add" data-act="sess-add-ex" aria-label="Add exercise">+</button><button class="strip-chip list" data-act="sess-mode" data-mode="list">All</button></div>
        <div class="sess-body focus">${renderFocus(x, s)}
        ${R.exIdx === s.exercises.length - 1 ? extras : ""}</div>
        <nav class="sess-nav"><button data-act="ex-step" data-n="-1" ${R.exIdx === 0 ? "disabled" : ""} aria-label="Previous exercise">←</button><button data-act="sess-min" aria-label="Close">✕</button><button data-act="ex-step" data-n="1" ${R.exIdx === s.exercises.length - 1 ? "disabled" : ""} aria-label="Next exercise">→</button></nav>`;
      el.classList.add("has-nav");
    } else {
      el.classList.remove("has-nav");
      el.innerHTML = top + `<div class="sess-body">
        <div class="row gap wrap mb">${s.phase ? `<span class="pill">${esc(s.phase)}</span>` : ""}${s.readiness !== "" && s.readiness != null ? `<span class="pill">Readiness ${s.readiness}</span>` : ""}<button class="pill btnpill" data-act="guide-pick">▶ Warm-up</button><button class="pill btnpill" data-act="plate-calc">Plate math</button>${s.type === "lift" ? `<button class="pill btnpill" data-act="sess-mode" data-mode="focus">One at a time</button>` : ""}</div>
        ${s.type === "throws" ? renderThrowBlocks(s) : s.exercises.map(renderExercise).join("")}
        ${s.type === "lift" ? `<button class="btn ghost full" data-act="sess-add-ex">+ Add exercise</button>` : `<button class="btn ghost full" data-act="sess-add-block">+ Add practice block</button>`}
        ${extras}</div>`;
    }
    el.scrollTop = focus && R.scrollTop0 ? 0 : scroll; R.scrollTop0 = false;
    tickClock();
  }
  function firstOpenIdx(s) { const i = s.exercises.findIndex(x => !x.skipped && x.sets.some(t => t.type === "work" && !t.done)); return i < 0 ? 0 : i; }
  function renderFocus(x, s) {
    const max = x.kind === "load" ? getMax(x.name) : null;
    const work = x.sets.filter(t => t.type !== "warmup");
    const pct = work.length ? Math.round(work.filter(t => t.done).length / work.length * 100) : 0;
    const pair = x.label && /\d$/.test(x.label) ? s.exercises.filter(e => e.label && e.label[0] === x.label[0]) : [];
    return `<div class="ex-hero">
        <div class="row between"><span class="lbl big">${esc(x.label || "")}</span><button class="icon-btn light" data-act="ex-menu" data-ex="${x.id}" aria-label="Exercise options">⋯</button></div>
        <h2>${esc(x.name)}</h2>
        <div class="hero-meta">${max ? `<span>Max: <b>${fmtNum(max.value)}</b></span>` : `<span>No max yet</span>`}<span>${work.length} × ${esc(x.reps || "—")}</span>${x.why && x.why !== "Log a set to calibrate" ? `<span>${esc(x.why)}</span>` : ""}</div>
        ${pair.length > 1 ? `<p class="pair-note">Superset: ${pair.map(e => `<b class="${e === x ? "cur" : ""}">${esc(e.label)} ${esc(e.name)}</b>`).join(" → ")}</p>` : ""}
        <div class="hero-bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="action-row">
        <button class="act-chip ${x.skipped ? "on" : ""}" data-act="ex-skip" data-ex="${x.id}">⦸ ${x.skipped ? "Skipped" : "Skip"}</button>
        <button class="act-chip ${x.journal ? "on" : ""}" data-act="ex-journal" data-ex="${x.id}">✎ Notes</button>
        <button class="act-chip" data-act="ex-history" data-name="${esc(x.name)}">↗ History</button>
        ${x.subs.length ? `<button class="act-chip" data-act="ex-menu" data-ex="${x.id}">⇄ Swap</button>` : ""}
      </div>
      ${x.cue || x.notes ? `<p class="cue">${esc(x.cue || x.notes)}</p>` : ""}
      ${x.journal ? `<p class="cue journal">📝 ${esc(x.journal)}</p>` : ""}
      ${x.last ? `<p class="muted small last">Last time (${fmtDate(x.lastDate, { month: "short", day: "numeric" })}): ${esc(x.last)}</p>` : ""}
      ${renderExercise(x, true)}`;
  }
  function renderExercise(x, bare = false) {
    const max = x.kind === "load" ? getMax(x.name) : null;
    const work = x.sets.filter(t => t.type !== "warmup");
    const allDone = work.length && work.every(t => t.done);
    let warmIdx = 0, workIdx = 0;
    const lastDone = [...x.sets].reverse().find(t => t.done && t.type === "work");
    return `<article class="ex ${allDone ? "complete" : ""} ${bare ? "bare" : ""} ${x.skipped ? "skipped" : ""}" data-ex="${x.id}">
      ${bare ? "" : `<div class="ex-head"><div class="ex-title">${x.label ? `<span class="lbl big">${esc(x.label)}</span>` : ""}<div><b>${esc(x.name)}</b><div class="muted small">${work.length} × ${esc(x.reps || "—")}${x.why ? ` · ${esc(x.why)}` : ""}</div></div></div><button class="icon-btn" data-act="ex-menu" data-ex="${x.id}" aria-label="Exercise options">⋯</button></div>
      ${x.cue ? `<p class="cue">${esc(x.cue)}</p>` : x.notes ? `<p class="cue">${esc(x.notes)}</p>` : ""}
      ${x.last ? `<p class="muted small last">Last (${fmtDate(x.lastDate, { month: "short", day: "numeric" })}): ${esc(x.last)}</p>` : ""}`}
      <div class="sets ${x.kind}">
        <div class="set-h"><span>Set</span><span>Target</span>${x.kind === "load" ? `<span>Weight</span>` : ""}<span>${x.kind === "time" ? "Done" : "Reps"}</span><span></span></div>
        ${x.sets.map(t => {
          const lab = t.type === "warmup" ? `W${++warmIdx}` : String(++workIdx);
          const target = x.kind === "load" ? `${t.tw ? t.tw + "×" : ""}${esc(t.tr)}` : esc(t.tr);
          return `<div class="set ${t.done ? "done" : ""} ${t.type} ${t.done && t.effort && t.effort !== "good" ? "e-" + t.effort : ""}" data-set="${t.id}">
            <span class="sn">${lab}</span><span class="tg">${target || "—"}</span>
            ${x.kind === "load" ? `<input type="number" inputmode="decimal" step="any" data-f="w" value="${esc(t.w)}" placeholder="${esc(t.tw || "")}">` : ""}
            <input type="${x.kind === "time" ? "text" : "number"}" inputmode="${x.kind === "time" ? "text" : "numeric"}" data-f="r" value="${esc(t.r)}" placeholder="${esc(firstNum(t.tr) || t.tr || "")}">
            <button class="check ${t.done ? "on" : ""}" data-act="set-done" data-ex="${x.id}" data-set="${t.id}" aria-label="Complete set">✓</button>
            ${t === lastDone && x.kind === "load" ? `<div class="effort">${["easy", "good", "hard", "fail"].map(e => `<button class="${t.effort === e ? "on " + e : ""}" data-act="effort" data-ex="${x.id}" data-set="${t.id}" data-e="${e}">${({ easy: "Easy", good: "Solid", hard: "Grind", fail: "Missed" })[e]}</button>`).join("")}</div>` : ""}
          </div>`;
        }).join("")}
      </div>
      <div class="row gap-s ex-foot"><button class="btn ghost sm" data-act="add-set" data-ex="${x.id}">+ Set</button><button class="btn ghost sm" data-act="rm-set" data-ex="${x.id}">− Set</button>${max ? `<span class="muted small grow right">Max ${fmtNum(max.value)} ${U()}</span>` : ""}</div>
    </article>`;
  }
  function renderThrowBlocks(s) {
    return s.blocks.map(b => {
      const marks = b.attempts.filter(a => a.done && !a.foul).map(a => num(a.mark)).filter(Boolean);
      return `<article class="ex" data-block="${b.id}"><div class="ex-head"><div><b>${esc(b.name)}</b><div class="muted small">${esc(b.implement)} · ${b.min}–${b.max} throws${marks.length ? ` · best ${Math.max(...marks)} ${esc(s.markUnit)}` : ""}</div></div><button class="icon-btn" data-act="block-menu" data-block="${b.id}">⋯</button></div>
        ${b.cue ? `<p class="cue">${esc(b.cue)}</p>` : ""}
        <div class="throws">${b.attempts.map((a, i) => `<div class="set ${a.done ? "done" : ""}" data-att="${a.id}"><span class="sn">${i + 1}</span><input type="number" inputmode="decimal" step="any" data-af="mark" value="${esc(a.mark)}" placeholder="${esc(s.markUnit)}"><button class="foul ${a.foul ? "on" : ""}" data-act="foul" data-block="${b.id}" data-att="${a.id}">Foul</button><button class="check ${a.done ? "on" : ""}" data-act="att-done" data-block="${b.id}" data-att="${a.id}">✓</button></div>`).join("")}</div>
        <div class="row gap-s ex-foot"><button class="btn ghost sm" data-act="add-att" data-block="${b.id}" ${b.attempts.length >= Math.max(b.max, 12) ? "disabled" : ""}>+ Throw</button><button class="btn ghost sm" data-act="rm-att" data-block="${b.id}">− Throw</button></div></article>`;
    }).join("");
  }
  const findEx = id => S.draft?.exercises?.find(x => x.id === id);
  const findBlock = id => S.draft?.blocks?.find(b => b.id === id);

  function toggleSet(exId, setId) {
    const x = findEx(exId), t = x?.sets.find(q => q.id === setId); if (!t) return;
    const row = $(`[data-set="${setId}"]`);
    if (!t.done) {
      if (row) { const wi = $('[data-f="w"]', row), ri = $('[data-f="r"]', row); if (wi) t.w = wi.value; if (ri) t.r = ri.value; }
      if (x.kind === "load" && t.w === "" && t.tw !== "") t.w = t.tw;
      if (String(t.r).trim() === "") t.r = x.kind === "time" ? (t.tr || "✓") : (firstNum(t.tr) || "");
      t.done = true; t.effort = t.effort || (t.type === "work" && x.kind === "load" ? "good" : "");
      if (t.type === "work" && x.kind === "load" && firstNum(t.tr) && num(t.r) < firstNum(t.tr)) { t.effort = "fail"; autoregulate(x, t); }
      buzz(25);
      checkLivePR(x, t);
      if (t.type === "work" || x.sets.indexOf(t) === x.sets.length - 1) startRest(nextRestFor(x, t));
      if (t.type === "work") autoAdvance(x);
    } else { t.done = false; t.effort = ""; }
    save(); renderSession();
  }
  // In one-at-a-time mode, move to the superset partner, or to the next exercise once this one is done.
  function autoAdvance(x) {
    if (R.sessMode === "list") return;
    const list = S.draft.exercises, i = list.indexOf(x);
    const open = e => !e.skipped && e.sets.some(t => t.type === "work" && !t.done);
    let next = -1;
    if (x.label && /\d$/.test(x.label)) {
      const group = list.filter(e => e.label && e.label[0] === x.label[0]);
      const gi = group.indexOf(x);
      for (let k = 1; k <= group.length; k++) { const cand = group[(gi + k) % group.length]; if (cand !== x && open(cand)) { next = list.indexOf(cand); break; } }
      if (next < 0 && open(x)) return;
    }
    if (next < 0 && !open(x)) next = list.findIndex((e, j) => j > i && open(e));
    if (next < 0 && !open(x)) next = list.findIndex(open);
    if (next >= 0 && next !== i) setTimeout(() => { R.exIdx = next; R.scrollTop0 = true; renderSession(); }, 450);
  }
  // Pairs (A1/A2) rest briefly between the two movements and fully after the second.
  function nextRestFor(x, t) {
    if (x.label && /\d$/.test(x.label)) {
      const letter = x.label[0], group = S.draft.exercises.filter(e => e.label && e.label[0] === letter);
      if (group.length > 1 && group[group.length - 1] !== x) return Math.min(75, x.rest);
    }
    return t.type === "warmup" ? 60 : x.rest || S.settings.rest;
  }
  // Effort on one set nudges the remaining sets of that exercise.
  function autoregulate(x, t) {
    const idx = x.sets.indexOf(t), rest = x.sets.slice(idx + 1).filter(q => !q.done && q.type === "work");
    if (!rest.length) return;
    const base = num(t.w) || num(t.tw); if (!base) return;
    let factor = 1;
    if (t.effort === "easy") factor = 1.025; else if (t.effort === "hard") factor = 1; else if (t.effort === "fail") factor = .95; else return;
    const nw = roundW(base * factor);
    const st = step();
    const finalW = t.effort === "easy" && nw <= base ? base + st : nw;
    rest.forEach(q => { q.w = finalW; q.tw = finalW; });
    if (factor !== 1) toast(t.effort === "easy" ? `Felt easy. Next sets bumped to ${finalW} ${U()}.` : `Dropped next sets to ${finalW} ${U()}.`);
  }
  function checkLivePR(x, t) {
    if (x.kind !== "load" || t.type !== "work") return;
    const v = e1rm(t.w, t.r), max = getMax(x.name);
    if (v && max && v > max.value + 0.01) { toast(`🔥 PR pace on ${x.name}: est. max ${fmtNum(v)} ${U()}`, 3200); buzz([40, 60, 40]); }
  }

  /* ---------- rest timer ---------- */
  function startRest(sec) {
    if (!sec) return;
    R.rest = { end: Date.now() + sec * 1000, total: sec };
    tickRest(); clearInterval(R.restInt); R.restInt = setInterval(tickRest, 250);
  }
  function tickRest() {
    const bar = $("#restbar");
    if (!R.rest) { bar.hidden = true; clearInterval(R.restInt); return; }
    const left = Math.ceil((R.rest.end - Date.now()) / 1000);
    if (left <= 0) { bar.hidden = true; R.rest = null; clearInterval(R.restInt); buzz([200, 100, 200]); toast("Rest's up. Next set."); beep(); return; }
    bar.hidden = false;
    bar.innerHTML = `<div class="rest-fill" style="width:${100 - left / R.rest.total * 100}%"></div><span class="rest-lbl">Rest</span><b>${fmtDur(left)}</b><button data-act="rest-add" data-n="-15">−15</button><button data-act="rest-add" data-n="30">+30</button><button data-act="rest-skip">Skip</button>`;
  }
  function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = .08; o.start(); o.stop(c.currentTime + .25); } catch (e) { } }

  /* ---------- finishing ---------- */
  function finishSession() {
    const s = S.draft; if (!s) return;
    collectInputs();
    if (!completedSets(s) && !confirm("No sets are checked off. Save anyway?")) return;
    s.finishedAt = new Date().toISOString();
    s.duration = Math.round((new Date(s.finishedAt) - new Date(s.startedAt)) / 1000);
    if (s.type === "lift") {
      s.exercises.forEach(x => x.sets = x.sets.filter(t => t.done || (t.type === "work" && !x.skipped)));
      s.prs = updateMaxesFromSession(s);
    } else {
      s.prs = throwPRs(s);
    }
    S.sessions.unshift(s); S.sessions.sort((a, b) => b.date.localeCompare(a.date) || (b.finishedAt || "").localeCompare(a.finishedAt || ""));
    S.draft = null; R.rest = null; save(true);
    $("#session").hidden = true; document.body.classList.remove("in-session"); clearInterval(R.timer);
    render(); showSummary(s);
  }
  function throwPRs(s) {
    const out = [];
    const best = {};
    S.sessions.filter(x => x.type === "throws" && x.markUnit === s.markUnit).forEach(x => (x.blocks || []).forEach(b => b.attempts.forEach(a => { if (a.done && !a.foul && num(a.mark)) best[keyOf(b.implement)] = Math.max(best[keyOf(b.implement)] || 0, num(a.mark)); })));
    const now = {};
    s.blocks.forEach(b => b.attempts.forEach(a => { if (a.done && !a.foul && num(a.mark)) now[keyOf(b.implement)] = Math.max(now[keyOf(b.implement)] || 0, num(a.mark)); }));
    Object.entries(now).forEach(([k, v]) => { if (best[k] && v > best[k]) out.push({ name: k.replace(/\b\w/g, c => c.toUpperCase()), from: best[k], to: v, set: `${v} ${s.markUnit}` }); });
    return out;
  }
  function showSummary(s) {
    const prs = s.prs || [];
    openSheet(`<div class="summary"><div class="big-emoji">${prs.length ? "🏆" : "💪"}</div><h3>${prs.length ? `${prs.length} new PR${prs.length > 1 ? "s" : ""}!` : "Workout saved"}</h3><p class="muted">${esc(s.name)} · ${fmtDur(s.duration)}</p>
      <div class="stats"><div><b>${completedSets(s)}</b><span>${s.type === "throws" ? "Throws" : "Sets"}</span></div>${s.type === "lift" ? `<div><b>${fmtNum(volume(s))}</b><span>${U()} volume</span></div>` : `<div><b>${bestMark(s) || "—"}</b><span>Best ${esc(s.markUnit)}</span></div>`}<div><b>${fmtDur(s.duration)}</b><span>Time</span></div></div>
      ${prs.length ? `<div class="list">${prs.map(p => `<div class="li"><div><b>${esc(p.name)}</b><div class="muted small">${esc(p.set)}</div></div><span class="pill good">${fmtNum(p.from)} → ${fmtNum(p.to)}</span></div>`).join("")}</div>${s.type === "lift" && S.settings.autoMax ? `<p class="muted small">Your maxes were raised, so next week's weights go up automatically.</p>` : ""}` : ""}
      <div class="stack mt"><button class="btn primary" data-act="guide-pick" data-kind="cooldown">Start a cooldown</button><button class="btn ghost" data-act="close">Done</button></div></div>`);
  }
  function collectInputs() {
    const s = S.draft; if (!s) return;
    $$("#session [data-set]").forEach(row => {
      const exEl = row.closest("[data-ex]"); const x = findEx(exEl?.dataset.ex); const t = x?.sets.find(q => q.id === row.dataset.set); if (!t) return;
      const wi = $('[data-f="w"]', row), ri = $('[data-f="r"]', row); if (wi) t.w = wi.value; if (ri) t.r = ri.value;
    });
    $$("#session [data-att]").forEach(row => { const b = findBlock(row.closest("[data-block]")?.dataset.block); const a = b?.attempts.find(q => q.id === row.dataset.att); const mi = $('[data-af="mark"]', row); if (a && mi) a.mark = mi.value; });
    $$("#session [data-sf]").forEach(i => s[i.dataset.sf] = i.value);
  }

  function exerciseMenu(exId) {
    const x = findEx(exId); if (!x) return;
    const max = getMax(x.name);
    openSheet(`<div class="eyebrow">${esc(x.label || "EXERCISE")}</div><h3>${esc(x.name)}</h3>
      ${x.subs.length ? `<h4 class="section">Swap for</h4><div class="chips">${x.subs.map(n => `<button class="chip" data-act="swap" data-ex="${x.id}" data-name="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
      ${x.kind === "load" ? `<h4 class="section">Max</h4><div class="row gap"><input type="number" inputmode="decimal" id="exMax" value="${max ? Math.round(max.value) : ""}" placeholder="1-rep max (${U()})"><button class="btn primary" data-act="ex-set-max" data-ex="${x.id}">Save &amp; reload weights</button></div>${max ? `<p class="muted small">${max.source === "tested" ? "Tested" : "Estimated from your sets"} · ${fmtDate(max.date)}</p>` : `<p class="muted small">No max yet. Enter one, or LiftLog will estimate it after you log this lift.</p>`}` : ""}
      <div class="stack mt"><button class="btn ghost" data-act="ex-reload" data-ex="${x.id}">Recalculate weights</button><button class="btn ghost" data-act="ex-history" data-name="${esc(x.name)}">View history &amp; chart</button><button class="btn ghost" data-act="ex-up" data-ex="${x.id}">Move up</button><button class="btn ghost danger" data-act="ex-remove" data-ex="${x.id}">Remove from workout</button></div>`);
  }
  function reloadExercise(x) {
    const p = prescribe(x.name, x.reps, { pct: x.pct });
    x.why = p.why;
    x.sets.forEach(t => { if (!t.done && t.type === "work") { t.tw = p.w; t.w = p.w; } });
    const work = x.sets.filter(t => t.type === "work");
    if (S.settings.warmupSets && x.kind === "load" && isBarbell(x.name) && p.w && !x.sets.some(t => t.type === "warmup" && t.done)) {
      x.sets = [...warmupRamp(p.w).map(s => ({ id: uid(), type: "warmup", tw: s.w, tr: String(s.r), w: s.w, r: "", done: false, effort: "" })), ...work];
      if (!/^[A-B]/.test(x.label || "")) x.sets = work;
    }
  }

  /* ---------- PROGRESS ---------- */
  function renderProgress(v) {
    setTop("PERFORMANCE", "Progress");
    const maxes = Object.values(S.maxes).sort((a, b) => toUnit(b.value, b.unit) - toUnit(a.value, a.unit));
    const weeks = weeklyVolume(12);
    const lift4 = S.sessions.filter(s => daysBetween(s.date, today()) < 28);
    const throwsBest = throwBests();
    v.innerHTML = `<div class="stats tiles"><div><b>${lift4.length}</b><span>Sessions · 4 wk</span></div><div><b>${streakWeeks()}</b><span>Week streak</span></div><div><b>${recentPRs(999).filter(p => daysBetween(p.date, today()) < 28).length}</b><span>PRs · 4 wk</span></div></div>
      <h4 class="section row between"><span>Max board</span><button class="btn ghost sm" data-act="add-max">+ Add max</button></h4>
      ${maxes.length ? `<div class="card list">${maxes.map(m => { const s = liftSeries(m.name); const prev = (m.history || []).length > 1 ? toUnit(m.history[m.history.length - 2].value, m.history[m.history.length - 2].unit || m.unit) : null; const cur = toUnit(m.value, m.unit); return `<button class="li" data-act="ex-history" data-name="${esc(m.name)}"><div><b>${esc(m.name)}</b><div class="muted small">${m.source === "tested" ? "Tested" : "Estimated"} · ${fmtDate(m.date, { month: "short", day: "numeric", year: "numeric" })}</div></div><div class="right">${sparkline(s.map(p => p.value))}<b class="maxval">${fmtNum(cur)}</b>${prev && cur > prev ? `<div class="goodtxt small">+${fmtNum(cur - prev)}</div>` : ""}</div></button>`; }).join("")}</div>` : empty("No maxes yet", "Add a max, or finish a workout and LiftLog will estimate them from your sets.")}
      <h4 class="section">Weekly volume (${U()})</h4><div class="card">${barChart(weeks)}</div>
      ${throwsBest.length ? `<h4 class="section">Throws bests</h4><div class="card list">${throwsBest.map(t => `<button class="li" data-act="throw-history" data-impl="${esc(t.impl)}"><div><b>${esc(t.impl)}</b><div class="muted small">${fmtDate(t.date)}</div></div><b class="maxval">${t.mark} ${esc(t.unit)}</b></button>`).join("")}</div>` : ""}
      <h4 class="section row between"><span>Goals</span><button class="btn ghost sm" data-act="goal-edit">+ Goal</button></h4>
      ${S.goals.length ? `<div class="card list">${S.goals.map(g => { const pct = num(g.target) ? clamp(num(g.current) / num(g.target) * 100, 0, 100) : 0; return `<button class="li" data-act="goal-edit" data-id="${g.id}"><div class="grow"><b>${g.done ? "✓ " : ""}${esc(g.title)}</b><div class="muted small">${esc(g.current)} / ${esc(g.target)} ${esc(g.unit)}${g.deadline ? ` · by ${fmtDate(g.deadline)}` : ""}</div><div class="minibar"><i style="width:${pct}%"></i></div></div></button>`; }).join("")}</div>` : `<p class="muted small">Set a target like “Bench 315” or “Discus 150 ft”.</p>`}
      <h4 class="section">Rep-max chart</h4><div class="card"><p class="muted small">How LiftLog turns a max into working weights.</p><div class="pcts">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map(r => `<div><b>${r}</b><span>${Math.round(pctFor(r) * 100)}%</span></div>`).join("")}</div></div>`;
  }
  function sparkline(vals) {
    if (vals.length < 2) return "";
    const v = vals.slice(-10), mn = Math.min(...v), mx = Math.max(...v), w = 60, h = 20;
    const pts = v.map((y, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (mx === mn ? .5 : (y - mn) / (mx - mn)) * (h - 4)).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function weeklyVolume(n) {
    const out = [], ws = weekStart(today());
    for (let i = n - 1; i >= 0; i--) { const st = addDays(ws, -7 * i), en = addDays(st, 7); out.push({ label: fmtDate(st, { month: "numeric", day: "numeric" }), value: S.sessions.filter(s => s.type === "lift" && s.date >= st && s.date < en).reduce((a, s) => a + volume(s), 0) }); }
    return out;
  }
  function barChart(data) {
    const mx = Math.max(1, ...data.map(d => d.value)), W = 320, H = 140, pad = 18, bw = (W - 8) / data.length;
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H + pad}" class="chart" role="img" aria-label="Weekly volume">
      <line x1="0" x2="${W}" y1="${H}" y2="${H}" class="axis"/>
      ${data.map((d, i) => { const h = d.value / mx * (H - 16); const x = 4 + i * bw + 2; return `<g class="bar" data-tip="${esc(d.label)}: ${fmtNum(d.value)} ${U()}"><rect x="${x - 2}" y="0" width="${bw}" height="${H}" fill="transparent"/>${h > 0 ? `<path d="M${x},${H} v${-Math.max(h - 4, 0)} q0,-4 4,-4 h${bw - 12} q4,0 4,4 v${Math.max(h - 4, 0)} z" class="barfill"/>` : ""}${i % 3 === 2 || i === data.length - 1 ? `<text x="${x + (bw - 4) / 2}" y="${H + 13}" text-anchor="middle">${d.label}</text>` : ""}</g>`; }).join("")}
    </svg><div class="tip" hidden></div></div>`;
  }
  function lineChart(points, unit) {
    if (points.length < 2) return `<p class="muted small">Log this lift a couple more times to see a trend.</p>`;
    const W = 320, H = 150, P = 28, vals = points.map(p => p.value), mn = Math.min(...vals) * .97, mx = Math.max(...vals) * 1.02;
    const x = i => P + i / (points.length - 1) * (W - P - 8), y = v => 8 + (1 - (v - mn) / (mx - mn || 1)) * (H - 16);
    const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    const ticks = [mn, (mn + mx) / 2, mx];
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H + 18}" class="chart" role="img" aria-label="Estimated max over time">
      ${ticks.map(t => `<line x1="${P}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P - 4}" y="${y(t) + 4}" text-anchor="end">${fmtNum(t)}</text>`).join("")}
      <path d="${d}" class="line"/>
      ${points.map((p, i) => `<g class="pt" data-tip="${fmtDate(p.date, { month: "short", day: "numeric", year: "2-digit" })}: ${fmtNum(p.value)} ${unit}${p.top ? ` (${p.top})` : ""}"><circle cx="${x(i)}" cy="${y(p.value)}" r="12" fill="transparent"/><circle cx="${x(i)}" cy="${y(p.value)}" r="4" class="dotm"/></g>`).join("")}
      <text x="${P}" y="${H + 14}">${fmtDate(points[0].date, { month: "short", day: "numeric" })}</text><text x="${W}" y="${H + 14}" text-anchor="end">${fmtDate(points.at(-1).date, { month: "short", day: "numeric" })}</text>
    </svg><div class="tip" hidden></div></div>`;
  }
  function streakWeeks() {
    let n = 0, ws = weekStart(today());
    if (!S.sessions.some(s => s.date >= ws)) ws = addDays(ws, -7);
    while (S.sessions.some(s => s.date >= ws && s.date < addDays(ws, 7))) { n++; ws = addDays(ws, -7); }
    return n;
  }
  function throwBests() {
    const best = {};
    S.sessions.filter(s => s.type === "throws").forEach(s => (s.blocks || []).forEach(b => b.attempts.forEach(a => { const k = b.implement || s.implement || "Throws"; if (a.done && !a.foul && num(a.mark) && (!best[k] || num(a.mark) > best[k].mark)) best[k] = { impl: k, mark: num(a.mark), unit: s.markUnit, date: s.date }; })));
    return Object.values(best);
  }
  function openLiftHistory(name, range = R.histRange || "10") {
    R.histRange = range;
    const max = getMax(name), all = liftSeries(name);
    const series = range === "10" ? all.slice(-10) : all;
    const bestV = Math.max(0, ...all.map(p => p.value));
    const rows = all.slice().reverse();
    openSheet(`<div class="hist-head"><h3>${esc(exInfo(name).name || name)}</h3>${max ? `<span class="max-badge">Current max: ${fmtNum(max.value)}</span>` : ""}</div>
      <div class="tabs"><button class="${range === "10" ? "on" : ""}" data-act="hist-range" data-name="${esc(name)}" data-r="10">Last 10</button><button class="${range === "all" ? "on" : ""}" data-act="hist-range" data-name="${esc(name)}" data-r="all">All</button></div>
      <div class="card flat">${lineChart(series, U())}</div>
      <div class="results"><div class="res-h"><span>Result</span><span>Top set</span><span>Date</span></div>
      ${rows.length ? rows.map(p => `<div class="res ${p.value === bestV ? "best" : ""}"><span>${p.value === bestV ? "★ " : ""}<b>${fmtNum(p.value)}</b></span><span class="muted">${esc(p.top)}</span><span class="muted">${fmtDate(p.date, { month: "short", day: "numeric", year: "numeric" })}</span></div>`).join("") : `<p class="muted small">Not logged yet. Results show up after your first session.</p>`}</div>
      <p class="muted small">Result = estimated max from your best set that day.</p>
      <h4 class="section">Set your max</h4>
      <div class="row gap"><input type="number" inputmode="decimal" id="histMax" value="${max ? Math.round(max.value) : ""}" placeholder="Max (${U()})"><button class="btn primary" data-act="save-max" data-name="${esc(name)}">Save max</button></div>
      <p class="muted small">${max ? `${max.source === "tested" ? "Tested" : "Estimated"} ${fmtDate(max.date)}` : "No max saved"}</p>
      ${max ? `<div class="pcts">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map(r => `<div><b>${roundW(max.value * pctFor(r))}</b><span>${r} rep${r > 1 ? "s" : ""}</span></div>`).join("")}</div>` : ""}
      ${max ? `<button class="btn ghost danger full mt" data-act="del-max" data-name="${esc(name)}">Delete max</button>` : ""}`);
  }
  function openThrowHistory(impl) {
    const pts = [];
    S.sessions.filter(s => s.type === "throws").forEach(s => { let b = 0; (s.blocks || []).forEach(bl => { if ((bl.implement || s.implement) === impl) bl.attempts.forEach(a => { if (a.done && !a.foul) b = Math.max(b, num(a.mark)); }); }); if (b) pts.push({ date: s.date, value: b, unit: s.markUnit }); });
    pts.sort((a, b) => a.date.localeCompare(b.date));
    openSheet(`<div class="eyebrow">THROWS</div><h3>${esc(impl)}</h3><h4 class="section">Best mark per session</h4>${lineChart(pts, pts[0]?.unit || "")}`);
  }
  function openGoal(id) {
    const g = S.goals.find(x => x.id === id) || { id: uid(), title: "", current: "", target: "", unit: "", deadline: "", done: false, isNew: true };
    openSheet(`<h3>${g.isNew ? "New goal" : "Edit goal"}</h3><label>Goal<input id="gTitle" value="${esc(g.title)}" placeholder="Bench 315"></label><div class="grid3"><label>Current<input id="gCur" value="${esc(g.current)}"></label><label>Target<input id="gTar" value="${esc(g.target)}"></label><label>Unit<input id="gUnit" value="${esc(g.unit)}" placeholder="lb / ft"></label></div><label>Deadline<input type="date" id="gDate" value="${esc(g.deadline)}"></label><label class="toggle"><input type="checkbox" id="gDone" ${g.done ? "checked" : ""}> Achieved</label>
      <div class="row gap mt"><button class="btn primary grow" data-act="goal-save" data-id="${g.id}">Save</button>${g.isNew ? "" : `<button class="btn ghost danger" data-act="goal-del" data-id="${g.id}">Delete</button>`}</div>`);
  }

  /* ---------- muscles worked ---------- */
  const MUSCLE_NAMES = { chest: "Chest", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms", abs: "Abs", obliques: "Obliques", quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", lats: "Lats / upper back", traps: "Traps", lowerback: "Lower back" };
  function musclesFor(name) {
    const n = keyOf(name), cat = exInfo(name).category || "", m = {};
    const add = (k, v) => m[k] = Math.max(m[k] || 0, v);
    if (/bench|chest|push-up|pushup|fly|dip|pec|chest pass/.test(n)) { add("chest", 1); add("triceps", .5); add("shoulders", .4); }
    if (/overhead press|shoulder press|push press|jerk|lateral raise|delt|military|arnold|landmine press/.test(n)) { add("shoulders", 1); add("triceps", .5); }
    if (/rear delt|face pull|reverse pec|pull-apart/.test(n)) { add("shoulders", .8); add("traps", .5); }
    if (/row|pulldown|pull-up|pullup|chin|pullover|straight-arm|preacher pull|lat /.test(n)) { add("lats", 1); add("biceps", .5); add("traps", .3); }
    if (/curl/.test(n) && !/leg|hamstring|nordic/.test(n) || cat === "Biceps") { add("biceps", 1); add("forearms", .3); }
    if (/pushdown|triceps|skull|jm press|close-grip|kickback/.test(n) || cat === "Triceps") add("triceps", 1);
    if (/squat|leg press|lunge|step-up|leg extension|hack|pendulum|sissy/.test(n)) { add("quads", 1); add("glutes", .6); }
    if (/deadlift|rdl|romanian|good morning|hip thrust|hamstring|nordic|glute|swing|back extension|pull-through/.test(n)) { add("hamstrings", 1); add("glutes", 1); add("lowerback", .5); }
    if (/clean|snatch|high pull/.test(n)) { add("quads", .6); add("glutes", .7); add("hamstrings", .6); add("traps", .8); add("shoulders", .3); }
    if (/jump|bound|pogo|hop|sprint|skater/.test(n)) { add("quads", .7); add("glutes", .6); add("calves", .6); }
    if (/calf/.test(n)) add("calves", 1);
    if (/plank|rollout|leg raise|dead bug|crunch|sit-up|hollow|bird dog|ab /.test(n)) add("abs", 1);
    if (/pallof|chop|lift|rotation|rotational|landmine|oblique|side plank|copenhagen|suitcase/.test(n) && !/deadlift/.test(n)) { add("obliques", 1); add("abs", .5); }
    if (/carry|shrug/.test(n)) { add("traps", 1); add("forearms", .8); }
    if (/throw|toss|slam|discus|shot|hammer/.test(n)) { add("obliques", .7); add("shoulders", .5); add("chest", .3); add("glutes", .3); }
    if (!Object.keys(m).length) { if (/Lower/.test(cat)) { add("quads", .7); add("glutes", .7); } else if (/Upper/.test(cat)) { add("chest", .5); add("lats", .5); } else if (cat === "Shoulders") add("shoulders", 1); else if (cat === "Core") add("abs", 1); }
    return m;
  }
  function muscleLoad(days = 7) {
    const from = addDays(today(), -(days - 1)), load = {};
    S.sessions.filter(s => s.date >= from && s.type === "lift").forEach(s => (s.exercises || []).forEach(x => {
      const n = x.sets.filter(t => t.done && t.type !== "warmup").length; if (!n) return;
      Object.entries(musclesFor(x.name)).forEach(([k, v]) => load[k] = (load[k] || 0) + n * v);
    }));
    return load;
  }
  function bodyMap(load) {
    const lvl = v => !v ? 0 : v >= 10 ? 4 : v >= 6 ? 3 : v >= 3 ? 2 : 1;
    const part = (k, shape) => `<g class="mus l${lvl(load[k])}" data-tip="${MUSCLE_NAMES[k]}: ${load[k] ? Math.round(load[k] * 10) / 10 + " sets" : "not trained"}">${shape}</g>`;
    const E = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
    const Rr = (x, y, w, h, r = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
    const base = `<g class="body-base"><circle cx="60" cy="18" r="12"/>${Rr(54, 28, 12, 10, 3)}${E(19, 138, 5, 7)}${E(101, 138, 5, 7)}${E(47, 228, 8, 5)}${E(73, 228, 8, 5)}</g>`;
    const front = `<svg viewBox="0 0 120 240" class="body" aria-label="Front">${base}
      ${part("shoulders", E(34, 52, 11, 10) + E(86, 52, 11, 10))}${part("chest", Rr(40, 46, 19, 24, 7) + Rr(61, 46, 19, 24, 7))}
      ${part("biceps", E(27, 80, 7, 15) + E(93, 80, 7, 15))}${part("forearms", E(22, 112, 6, 16) + E(98, 112, 6, 16))}
      ${part("abs", Rr(49, 73, 22, 42, 7))}${part("obliques", E(42, 95, 5, 17) + E(78, 95, 5, 17))}
      ${part("quads", E(49, 152, 11, 30) + E(71, 152, 11, 30))}${part("calves", E(48, 202, 7, 20) + E(72, 202, 7, 20))}</svg>`;
    const back = `<svg viewBox="0 0 120 240" class="body" aria-label="Back">${base}
      ${part("traps", `<path d="M44 44 L60 32 L76 44 L68 58 L52 58 Z"/>`)}${part("shoulders", E(34, 52, 11, 10) + E(86, 52, 11, 10))}
      ${part("lats", `<path d="M42 56 Q38 80 50 98 L58 92 L56 60 Z"/><path d="M78 56 Q82 80 70 98 L62 92 L64 60 Z"/>`)}
      ${part("triceps", E(27, 80, 7, 15) + E(93, 80, 7, 15))}${part("forearms", E(22, 112, 6, 16) + E(98, 112, 6, 16))}
      ${part("lowerback", Rr(50, 96, 20, 18, 6))}${part("glutes", E(50, 126, 11, 11) + E(70, 126, 11, 11))}
      ${part("hamstrings", E(49, 162, 10, 24) + E(71, 162, 10, 24))}${part("calves", E(48, 204, 8, 18) + E(72, 204, 8, 18))}</svg>`;
    return `<div class="chart-wrap bodymap">${front}${back}<div class="tip" hidden></div></div>`;
  }
  function musclesCard(days) {
    const load = muscleLoad(days);
    const top = Object.entries(load).sort((a, b) => b[1] - a[1]);
    return `<div class="card"><div class="row between"><b>Muscles worked</b><div class="tabs sm">${[7, 30].map(d => `<button class="${days === d ? "on" : ""}" data-act="mus-range" data-d="${d}">${d} days</button>`).join("")}</div></div>
      ${bodyMap(days === 30 ? Object.fromEntries(Object.entries(load).map(([k, v]) => [k, v / 4])) : load)}
      <div class="mus-legend"><span>Fewer sets</span><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>10+ / wk</span></div>
      ${top.length ? `<p class="muted small">${top.slice(0, 5).map(([k, v]) => `${MUSCLE_NAMES[k]} ${Math.round(v)}`).join(" · ")} sets</p>` : `<p class="muted small">Finish a lift and the worked muscles light up here.</p>`}</div>`;
  }
  function miniCalendar(m) {
    const first = pd(m + "-01"), start = addDays(m + "-01", -first.getDay());
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i); if (i >= 35 && d.slice(0, 7) !== m) break;
      const w = scheduledFor(d), did = sessionsOn(d).length, out = d.slice(0, 7) !== m;
      const dot = did ? "done" : w && d >= today() ? w.type : w ? "missed" : "";
      cells += `<button class="mc ${out ? "out" : ""} ${d === today() ? "today" : ""}" data-act="day" data-date="${d}"><span>${pd(d).getDate()}</span>${dot ? `<i class="dot ${dot}"></i>` : "<i></i>"}</button>`;
    }
    return `<div class="card mini-cal"><div class="row between"><button class="icon-btn" data-act="home-month" data-n="-1" aria-label="Previous month">‹</button><b>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button class="icon-btn" data-act="home-month" data-n="1" aria-label="Next month">›</button></div>
      <div class="mc-head">${DAY.map(x => `<span>${x.toUpperCase()}</span>`).join("")}</div><div class="mc-grid">${cells}</div>
      <div class="legend"><span><i class="dot done"></i>Done</span><span><i class="dot lift"></i>Lift</span><span><i class="dot throws"></i>Throws</span><span><i class="dot missed"></i>Missed</span></div></div>`;
  }

  /* ---------- PROFILE ---------- */
  function renderProfile(v) {
    const range = R.statRange || "latest";
    setTop(`${S.sessions.length} SESSIONS`, S.settings.name || "Profile");
    let list;
    if (range === "latest") list = S.sessions.slice(0, 1);
    else list = S.sessions.filter(s => daysBetween(s.date, today()) < (range === "7" ? 7 : 30));
    const lifts = list.filter(s => s.type === "lift");
    const sets = list.reduce((a, s) => a + completedSets(s), 0);
    const reps = lifts.reduce((a, s) => a + s.exercises.reduce((b, x) => b + x.sets.filter(t => t.done && t.type !== "warmup").reduce((c, t) => c + num(t.r), 0), 0), 0);
    const ton = lifts.reduce((a, s) => a + volume(s), 0);
    const dur = list.reduce((a, s) => a + num(s.duration), 0);
    const prs = list.flatMap(s => (s.prs || []).map(p => ({ ...p, date: s.date })));
    let html = `<div class="tabs">${[["latest", "Latest session"], ["7", "Last 7 days"], ["30", "Last 30 days"]].map(([k, l]) => `<button class="${range === k ? "on" : ""}" data-act="stat-range" data-r="${k}">${l}</button>`).join("")}</div>
      ${range === "latest" && list[0] ? `<p class="muted small">${esc(list[0].name)} · ${fmtDate(list[0].date)}</p>` : ""}
      <div class="stat-grid">
        <div class="stat"><span>Sets completed</span><b>${fmtNum(sets)}</b></div>
        <div class="stat"><span>Total reps</span><b>${fmtNum(reps)}</b></div>
        <div class="stat"><span>Tonnage</span><b>${fmtNum(ton)}</b><em>${U()} total</em></div>
        <div class="stat"><span>${range === "latest" ? "Session duration" : "Time training"}</span><b>${fmtDur(dur)}</b>${range !== "latest" ? `<em>${list.length} session${list.length === 1 ? "" : "s"}</em>` : ""}</div>
      </div>
      <h4 class="section">🏆 New PRs</h4>
      ${prs.length ? prs.map(p => `<div class="pr-bar"><span>${esc(p.name)}</span><b>${fmtNum(p.to)}</b></div>`).join("") : `<p class="muted small">No new PRs in this window.</p>`}
      <h4 class="section">History</h4>`;
    if (!S.sessions.length) html += empty("No sessions yet", "Finish a workout and it shows up here. You can also import a backup from Settings.");
    let month = "";
    S.sessions.slice(0, 300).forEach(s => { const m = s.date.slice(0, 7); if (m !== month) { month = m; html += `<div class="eyebrow mtop">${pd(m + "-01").toLocaleDateString(undefined, { month: "long", year: "numeric" }).toUpperCase()}</div>`; } html += sessionCard(s); });
    v.innerHTML = html;
  }

  /* ---------- HISTORY ---------- */
  function renderHistory(v) {
    setTop(`${S.sessions.length} SESSIONS`, "History");
    if (!S.sessions.length) { v.innerHTML = empty("No sessions yet", "Finish a workout and it shows up here. You can also import a backup from Settings."); return; }
    let html = "", month = "";
    S.sessions.slice(0, 300).forEach(s => { const m = s.date.slice(0, 7); if (m !== month) { month = m; html += `<h4 class="section">${pd(m + "-01").toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h4>`; } html += sessionCard(s); });
    v.innerHTML = html;
  }
  function viewSession(id) {
    const s = S.sessions.find(x => x.id === id); if (!s) return;
    const body = s.type === "throws"
      ? s.blocks.map(b => `<div class="detail"><b>${esc(b.name)}</b><div class="muted small">${b.attempts.filter(a => a.done).map((a, i) => `${i + 1}. ${a.foul ? "foul" : esc(a.mark || "✓")}`).join(" · ") || "—"}</div></div>`).join("")
      : s.exercises.map(x => `<div class="detail"><b>${x.label ? `<i class="lbl">${esc(x.label)}</i>` : ""}${esc(x.name)}</b><div class="muted small">${x.sets.filter(t => t.done).map(t => `${t.type === "warmup" ? "W " : ""}${t.w ? `${t.w}×` : ""}${esc(t.r)}${t.effort && t.effort !== "good" ? ` (${t.effort})` : ""}`).join(" · ") || "—"}</div></div>`).join("");
    openSheet(`<div class="eyebrow">${fmtDate(s.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase()}</div><h3>${esc(s.name)}</h3>
      <div class="stats"><div><b>${completedSets(s)}</b><span>${s.type === "throws" ? "Throws" : "Sets"}</span></div>${s.type === "lift" ? `<div><b>${fmtNum(volume(s))}</b><span>${U()}</span></div>` : `<div><b>${bestMark(s) || "—"}</b><span>Best</span></div>`}<div><b>${s.duration ? fmtDur(s.duration) : "—"}</b><span>Time</span></div></div>
      ${(s.prs || []).length ? `<p class="goodtxt">🏆 ${s.prs.map(p => `${esc(p.name)} ${fmtNum(p.to)}`).join(", ")}</p>` : ""}
      ${body}${s.notes ? `<p class="cue">${esc(s.notes)}</p>` : ""}
      <div class="stack mt"><button class="btn primary" data-act="repeat-session" data-id="${s.id}">Do this workout again</button><button class="btn ghost" data-act="edit-session-date" data-id="${s.id}">Change date</button><button class="btn ghost danger" data-act="delete-session" data-id="${s.id}">Delete session</button></div>`);
  }
  function repeatSession(id) {
    const src = S.sessions.find(x => x.id === id); if (!src) return;
    const w = src.workoutId && workoutById(src.workoutId);
    if (w) return startWorkout(w.id);
    const items = src.type === "throws" ? null : src.exercises.map(x => ({ name: x.name, sets: x.sets.filter(t => t.type !== "warmup").length || 3, reps: x.reps || String(x.sets.find(t => t.r)?.r || 8), rest: x.rest }));
    const tmp = src.type === "throws" ? { id: "", name: src.name, type: "throws", blocks: src.blocks.map(b => ({ name: b.name, implement: b.implement, min: b.min, max: b.max, cue: b.cue })) } : { id: "", name: src.name, type: "lift", items };
    if (S.draft && !confirm(`Replace "${S.draft.name}" in progress?`)) return;
    S.draft = buildSession(tmp); save(true); closeSheet(); openSession();
  }

  /* ---------- warm-up / cooldown guide ---------- */
  function guidePick(kind) {
    const recommend = () => { const n = keyOf(S.draft?.name || scheduledFor(today())?.name || ""); if (kind === "cooldown") return null; if (/throw|discus|shot|hammer|weight/.test(n)) return D.prep.warmup.find(p => /throw/i.test(p.title))?.id; if (/lower|squat|leg/.test(n)) return D.prep.warmup.find(p => /lower/i.test(p.title))?.id; if (/upper|bench|press|back|chest/.test(n)) return D.prep.warmup.find(p => /upper/i.test(p.title))?.id; return null; };
    const rec = recommend();
    const list = (kind === "cooldown" ? D.prep.cooldown : [...D.prep.warmup, ...D.prep.cooldown]);
    openSheet(`<h3>${kind === "cooldown" ? "Cooldowns" : "Warm-ups & cooldowns"}</h3><div class="list">${list.map(p => `<button class="li" data-act="guide-start" data-id="${p.id}"><div><b>${p.id === rec ? "★ " : ""}${esc(p.title)}</b><div class="muted small">${p.steps.length} steps · ~${Math.round(p.steps.reduce((a, s) => a + num(s.duration), 0) / 60)} min${p.id === rec ? " · recommended" : ""}</div></div><span class="chev">›</span></button>`).join("")}</div>`);
  }
  function guideStart(id) {
    const p = [...D.prep.warmup, ...D.prep.cooldown].find(x => x.id === id); if (!p) return;
    R.guide = { p, i: 0, end: Date.now() + num(p.steps[0].duration) * 1000, paused: false, left: 0 };
    clearInterval(R.guideInt); R.guideInt = setInterval(guideTick, 250); guideRender();
  }
  function guideRender() {
    const g = R.guide; if (!g) return; const st = g.p.steps[g.i];
    const left = g.paused ? g.left : Math.max(0, Math.ceil((g.end - Date.now()) / 1000));
    $("#sheetContent").innerHTML = `<div class="guide"><div class="eyebrow">${esc(g.p.title.toUpperCase())} · ${g.i + 1}/${g.p.steps.length}</div><h3>${esc(st.name)}</h3>${st.dosage ? `<p class="pill">${esc(st.dosage)}</p>` : ""}<div class="guide-clock" id="gClock">${fmtDur(left)}</div><p class="muted">${esc(st.cue || "")}</p>
      ${g.p.steps[g.i + 1] ? `<p class="muted small">Next: ${esc(g.p.steps[g.i + 1].name)}</p>` : ""}
      <div class="row gap mt"><button class="btn ghost" data-act="guide-prev">‹</button><button class="btn primary grow" data-act="guide-pause">${g.paused ? "Resume" : "Pause"}</button><button class="btn ghost" data-act="guide-next">›</button></div><button class="btn ghost full mt" data-act="close">End</button></div>`;
    $("#sheetBackdrop").hidden = false;
  }
  function guideTick() {
    const g = R.guide; if (!g || g.paused) return;
    const left = Math.ceil((g.end - Date.now()) / 1000);
    if (left <= 0) { buzz(80); guideGo(1); return; }
    const c = $("#gClock"); if (c) c.textContent = fmtDur(left);
  }
  function guideGo(n) {
    const g = R.guide; g.i += n;
    if (g.i >= g.p.steps.length) { stopGuide(); closeSheet(); toast(`${g.p.title} done.`); return; }
    g.i = Math.max(0, g.i); g.end = Date.now() + num(g.p.steps[g.i].duration) * 1000; g.paused = false; guideRender();
  }
  function stopGuide() { clearInterval(R.guideInt); R.guide = null; }

  /* ---------- plate calculator ---------- */
  function plateCalc(weight) {
    const kg = U() === "kg", bar = kg ? 20 : 45, plates = kg ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
    let side = (num(weight) - bar) / 2; const out = [];
    plates.forEach(p => { while (side >= p - 1e-9) { out.push(p); side -= p; } });
    return { out, left: side };
  }
  function openPlateCalc(w = "") {
    const res = w ? plateCalc(w) : null;
    openSheet(`<h3>Plate math</h3><div class="row gap"><input type="number" inputmode="decimal" id="plateW" value="${esc(w)}" placeholder="Total ${U()}"><button class="btn primary" data-act="plate-go">Calculate</button></div>
      ${res ? `<p class="muted small">Per side on a ${U() === "kg" ? 20 : 45} ${U()} bar</p><div class="plates">${res.out.length ? res.out.map(p => `<span class="plate p${String(p).replace(".", "_")}">${p}</span>`).join("") : "<span class='muted'>Just the bar</span>"}</div>${res.left > 0.01 ? `<p class="muted small">${res.left.toFixed(2)} ${U()} per side can't be made with standard plates.</p>` : ""}` : ""}`);
  }

  /* ---------- settings & data ---------- */
  function openSettings() {
    const st = S.settings;
    openSheet(`<h3>Settings</h3>
      <label>Your first name<input id="stName" value="${esc(st.name)}" placeholder="Optional"></label>
      <div class="grid3"><label>Units<select id="stUnit"><option value="lb" ${st.unit === "lb" ? "selected" : ""}>lb</option><option value="kg" ${st.unit === "kg" ? "selected" : ""}>kg</option></select></label><label>Round to<select id="stRound">${(st.unit === "kg" ? [1, 1.25, 2.5, 5] : [2.5, 5, 10]).map(n => `<option ${num(st.rounding) === n ? "selected" : ""}>${n}</option>`).join("")}</select></label><label>Rest (sec)<input id="stRest" type="number" value="${st.rest}"></label></div>
      <div class="grid3"><label>Throw marks<select id="stMark"><option value="ft" ${st.markUnit === "ft" ? "selected" : ""}>feet</option><option value="m" ${st.markUnit === "m" ? "selected" : ""}>meters</option></select></label><label>Theme<select id="stTheme"><option value="dark" ${st.theme === "dark" ? "selected" : ""}>Dark</option><option value="light" ${st.theme === "light" ? "selected" : ""}>Light</option></select></label><label>Block length<select id="stBlock">${[3, 4].map(n => `<option ${S.block.length === n ? "selected" : ""} value="${n}">${n} weeks</option>`).join("")}</select></label></div>
      <label class="toggle"><input type="checkbox" id="stAuto" ${st.autoMax ? "checked" : ""}> Raise my maxes automatically when I beat them</label>
      <label class="toggle"><input type="checkbox" id="stWarm" ${st.warmupSets ? "checked" : ""}> Add warm-up sets before main barbell lifts</label>
      <label class="toggle"><input type="checkbox" id="stPer" ${st.periodize ? "checked" : ""}> Wave loads across a training block</label>
      <button class="btn primary full mt" data-act="save-settings">Save settings</button>
      <h4 class="section">Your data</h4>
      <p class="muted small">Everything is stored on this device. ${S.sessions.length} sessions, ${Object.keys(S.maxes).length} maxes.${S.migratedFrom ? " Imported from your old LiftLog." : ""}</p>
      <div class="stack"><button class="btn ghost" data-act="export">Export backup (.json)</button><button class="btn ghost" data-act="export-csv">Export sets as spreadsheet (.csv)</button><label class="btn ghost filebtn">Import backup (new or old LiftLog)<input type="file" id="importFile" accept=".json,application/json"></label><button class="btn ghost" data-act="add-exercise">Add a custom exercise</button><button class="btn ghost" data-act="install-help">How to install on your phone</button><button class="btn ghost danger" data-act="reset-all">Erase everything</button></div>
      <p class="muted small center mt">LiftLog ${VERSION}</p>`);
  }
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function exportJSON() { S.lastBackup = today(); save(true); download(`liftlog-backup-${today()}.json`, JSON.stringify(S, null, 1), "application/json"); toast("Backup saved to your downloads/Files."); }
  function exportCSV() {
    const rows = [["date", "workout", "exercise", "set", "type", "weight", "reps", "unit", "effort"]];
    S.sessions.slice().reverse().forEach(s => (s.exercises || []).forEach(x => x.sets.filter(t => t.done).forEach((t, i) => rows.push([s.date, s.name, x.name, i + 1, t.type, t.w, t.r, s.unit, t.effort]))));
    download(`liftlog-sets-${today()}.csv`, rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv");
  }
  function importFile(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(rd.result);
        let next;
        if (data.version === 12 && Array.isArray(data.sessions)) next = { ...defaults(), ...data, settings: { ...defaults().settings, ...data.settings } };
        else if (Array.isArray(data.workouts) || data.schemaVersion) { const keep = S; next = migrateOld(data); S = keep; }
        else throw new Error("Not a LiftLog backup");
        const n = next.sessions.length;
        if (!confirm(`Import ${n} sessions and ${Object.keys(next.maxes).length} maxes? This replaces what's on this device.`)) return;
        S = next; S.migratedFrom = S.migratedFrom || "import"; save(true); closeSheet(); render(); toast(`Imported ${n} sessions.`);
      } catch (e) { toast("That file isn't a LiftLog backup."); }
    };
    rd.readAsText(file);
  }
  function installHelp() {
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    openSheet(`<h3>Install LiftLog</h3>${standalone ? `<p class="goodtxt">You're already using the installed app.</p>` : ""}
      ${R.deferredPrompt ? `<button class="btn primary full" data-act="install-now">Install now</button>` : ""}
      <h4 class="section">iPhone (Safari)</h4><ol class="steps"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open LiftLog from the new icon. It runs full screen and works offline.</li></ol>
      <h4 class="section">Android (Chrome)</h4><ol class="steps"><li>Tap the <b>⋮</b> menu.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>
      <p class="muted small">The Home Screen app keeps its own data, separate from the Safari tab. If your history doesn't show up there, export a backup here in Safari and import it in the app.</p>`);
  }

  /* ---------- events ---------- */
  const actions = {
    "tab": b => { R.tab = b.dataset.tab; closeSheet(); render(); window.scrollTo(0, 0); },
    "open-settings": openSettings,
    "close": closeSheet,
    "readiness": openReadiness, "save-readiness": saveReadiness,
    "clear-readiness": () => { delete S.readiness[today()]; save(); closeSheet(); render(); },
    "start": b => startWorkout(b.dataset.id, b.dataset.date || today()),
    "start-empty": b => startWorkout("", b.dataset.date || today()),
    "resume": openSession,
    "day": b => openDay(b.dataset.date),
    "pick-for-day": b => { const d = b.dataset.date; openWorkoutPicker(id => { S.schedule[d] = id; save(); closeSheet(); render(); toast("Scheduled."); }, `Workout for ${fmtDate(d)}`); },
    "set-rest": b => { S.schedule[b.dataset.date] = ""; save(); closeSheet(); render(); },
    "reset-day": b => { delete S.schedule[b.dataset.date]; save(); closeSheet(); render(); },
    "week-day": b => { const i = num(b.dataset.i); openWorkoutPicker(id => { S.week[i] = id || ""; save(); closeSheet(); render(); }, `Every ${DAYLONG[i]}`, true); },
    "pick-cat": b => { R.picker.cat = b.dataset.cat; renderPicker(); },
    "pick-w": b => R.picker?.onPick(b.dataset.id),
    "cal-move": b => { const d = pd(R.calMonth + "-01"); d.setMonth(d.getMonth() + num(b.dataset.n)); R.calMonth = ds(d).slice(0, 7); render(); },
    "cal-today": () => { R.calMonth = today().slice(0, 7); render(); },
    "block-restart": () => { S.block.start = weekStart(today()); S.settings.periodize = true; save(); render(); toast("New block started: week 1 (Base)."); },
    "toggle-periodize": () => { S.settings.periodize = !S.settings.periodize; save(); render(); },
    "w-filter": b => { R.wFilter = b.dataset.cat; render(); },
    "open-workout": b => openWorkout(b.dataset.id),
    "schedule-workout": b => openScheduleWorkout(b.dataset.id),
    "save-schedule-workout": b => {
      const id = b.dataset.id;
      $$("#weekPick button").forEach(x => { const i = num(x.dataset.val); if (x.classList.contains("on")) S.week[i] = id; else if (S.week[i] === id) S.week[i] = ""; });
      const one = $("#oneDate").value; if (one && !$$("#weekPick .on").length) S.schedule[one] = id;
      save(); closeSheet(); render(); toast("Schedule updated.");
    },
    "new-workout": () => editWorkout(null),
    "edit-workout": b => editWorkout(b.dataset.id),
    "hide-workout": b => { if (!confirm("Hide this built-in workout?")) return; S.hidden.push(b.dataset.id); save(); closeSheet(); render(); },
    "delete-workout": b => { if (!confirm("Delete this workout?")) return; S.custom.workouts = S.custom.workouts.filter(w => w.id !== b.dataset.id); S.week = S.week.map(x => x === b.dataset.id ? "" : x); save(); closeSheet(); render(); },
    "ed-add-ex": () => { syncEditor(); const back = draftW; openExercisePicker(name => { draftW = back; const k = kindOf(name, "8"); draftW.items.push({ name, sets: 3, reps: k === "time" ? "30 sec" : "8", rest: S.settings.rest }); renderEditor(); }); },
    "ed-add-block": () => { syncEditor(); draftW.blocks.push({ name: "Full throws", implement: draftW.implement || "Discus", min: 4, max: 8, cue: "" }); renderEditor(); },
    "ed-move": b => { syncEditor(); const l = draftW.type === "throws" ? draftW.blocks : draftW.items, i = num(b.dataset.i), j = i + num(b.dataset.n); if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; renderEditor(); },
    "ed-del": b => { syncEditor(); (draftW.type === "throws" ? draftW.blocks : draftW.items).splice(num(b.dataset.i), 1); renderEditor(); },
    "ed-save": () => {
      syncEditor(); const w = draftW;
      if (!w.name) return toast("Give it a name.");
      if (!(w.type === "throws" ? w.blocks : w.items)?.length) return toast("Add at least one " + (w.type === "throws" ? "block." : "exercise."));
      const i = S.custom.workouts.findIndex(x => x.id === w.id);
      if (i >= 0) S.custom.workouts[i] = w; else S.custom.workouts.unshift(w);
      if (w.replaces) { S.week = S.week.map(x => x === w.replaces ? w.id : x); delete w.replaces; }
      save(); closeSheet(); R.wFilter = "All"; render(); toast("Workout saved.");
    },
    "ex-cat": b => { R.exPick.cat = b.dataset.cat; renderExPicker(); },
    "ex-pick": b => R.exPick?.onPick(b.dataset.name),
    "ex-create": b => { const name = b.dataset.name.trim(); S.custom.exercises.push({ name, category: "Custom", equipment: "Other" }); exIndex = null; save(); R.exPick?.onPick(name); },
    // session
    "sess-min": () => { collectInputs(); save(); closeSessionView(); },
    "sess-finish": finishSession,
    "ex-go": b => { collectInputs(); R.exIdx = num(b.dataset.i); R.scrollTop0 = true; renderSession(); },
    "ex-step": b => { collectInputs(); R.exIdx = clamp((R.exIdx || 0) + num(b.dataset.n), 0, S.draft.exercises.length - 1); R.scrollTop0 = true; save(); renderSession(); },
    "sess-mode": b => { collectInputs(); R.sessMode = b.dataset.mode; R.scrollTop0 = true; renderSession(); },
    "ex-skip": b => { collectInputs(); const x = findEx(b.dataset.ex); x.skipped = !x.skipped; save(); if (x.skipped) autoAdvance(x); renderSession(); },
    "ex-journal": b => { collectInputs(); const x = findEx(b.dataset.ex); const v = prompt(`Notes for ${x.name}`, x.journal || ""); if (v === null) return; x.journal = v.trim(); save(); renderSession(); },
    "sess-discard": () => { if (!confirm("Discard this workout? Nothing will be saved.")) return; S.draft = null; R.rest = null; tickRest(); save(true); closeSessionView(); },
    "set-done": b => { collectInputs(); toggleSet(b.dataset.ex, b.dataset.set); },
    "effort": b => { collectInputs(); const x = findEx(b.dataset.ex), t = x?.sets.find(q => q.id === b.dataset.set); if (!t) return; t.effort = b.dataset.e; autoregulate(x, t); save(); renderSession(); },
    "add-set": b => { collectInputs(); const x = findEx(b.dataset.ex); const last = x.sets.filter(t => t.type === "work").at(-1) || x.sets.at(-1); x.sets.push({ id: uid(), type: "work", tw: last?.tw || "", tr: last?.tr || x.reps, w: last?.w || last?.tw || "", r: "", done: false, effort: "" }); save(); renderSession(); },
    "rm-set": b => { collectInputs(); const x = findEx(b.dataset.ex); const i = x.sets.map(t => !t.done).lastIndexOf(true); if (x.sets.length <= 1 || i < 0) return; x.sets.splice(i, 1); save(); renderSession(); },
    "ex-menu": b => { collectInputs(); exerciseMenu(b.dataset.ex); },
    "swap": b => { const x = findEx(b.dataset.ex); const old = x.name; const fresh = makeExercise({ name: b.dataset.name, sets: x.sets.filter(t => t.type === "work").length, reps: x.reps, rest: x.rest, subs: [old, ...x.subs] }, x.label); Object.assign(x, { ...fresh, id: x.id }); save(); closeSheet(); renderSession(); toast(`Swapped to ${x.name}.`); },
    "ex-set-max": b => { const x = findEx(b.dataset.ex), v = num($("#exMax").value); if (!v) return toast("Enter a max."); setMax(x.name, v, "tested"); reloadExercise(x); save(); closeSheet(); renderSession(); toast("Max saved. Weights updated."); },
    "ex-reload": b => { const x = findEx(b.dataset.ex); reloadExercise(x); save(); closeSheet(); renderSession(); },
    "ex-up": b => { const l = S.draft.exercises, i = l.findIndex(x => x.id === b.dataset.ex); if (i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]]; save(); closeSheet(); renderSession(); },
    "ex-remove": b => { S.draft.exercises = S.draft.exercises.filter(x => x.id !== b.dataset.ex); save(); closeSheet(); renderSession(); },
    "ex-history": b => { collectInputs(); openLiftHistory(b.dataset.name); },
    "hist-range": b => openLiftHistory(b.dataset.name, b.dataset.r),
    "sess-add-ex": () => { collectInputs(); openExercisePicker(name => { const n = S.draft.exercises.length; const label = String.fromCharCode(65 + new Set(S.draft.exercises.map(x => (x.label || "A")[0])).size); S.draft.exercises.push(makeExercise({ name, sets: 3, reps: kindOf(name, "8") === "time" ? "30 sec" : "8", rest: S.settings.rest }, n ? label : "A")); R.exIdx = S.draft.exercises.length - 1; save(); closeSheet(); renderSession(); setTimeout(() => $("#session").scrollTo({ top: $("#session").scrollHeight, behavior: "smooth" }), 50); }); },
    "sess-add-block": () => { collectInputs(); const name = prompt("Block name", "Full throws"); if (!name) return; S.draft.blocks.push({ id: uid(), name, implement: S.draft.implement || "Discus", min: 4, max: 8, cue: "", attempts: Array.from({ length: 4 }, () => ({ id: uid(), mark: "", foul: false, done: false })) }); save(); renderSession(); },
    "att-done": b => { collectInputs(); const bl = findBlock(b.dataset.block), a = bl?.attempts.find(q => q.id === b.dataset.att); if (!a) return; a.done = !a.done; if (a.done) buzz(20); save(); renderSession(); },
    "foul": b => { collectInputs(); const bl = findBlock(b.dataset.block), a = bl?.attempts.find(q => q.id === b.dataset.att); if (!a) return; a.foul = !a.foul; if (a.foul) a.done = true; save(); renderSession(); },
    "add-att": b => { collectInputs(); findBlock(b.dataset.block).attempts.push({ id: uid(), mark: "", foul: false, done: false }); save(); renderSession(); },
    "rm-att": b => { collectInputs(); const bl = findBlock(b.dataset.block); if (bl.attempts.length > 1 && !bl.attempts.at(-1).done) bl.attempts.pop(); save(); renderSession(); },
    "block-menu": b => { collectInputs(); if (confirm("Remove this practice block?")) { S.draft.blocks = S.draft.blocks.filter(x => x.id !== b.dataset.block); save(); renderSession(); } },
    "rest-add": b => { if (!R.rest) return; R.rest.end += num(b.dataset.n) * 1000; R.rest.total = Math.max(R.rest.total, Math.ceil((R.rest.end - Date.now()) / 1000)); tickRest(); },
    "rest-skip": () => { R.rest = null; tickRest(); },
    "plate-calc": () => { collectInputs(); const x = S.draft?.exercises?.find(e => e.sets.some(t => !t.done && t.w)); openPlateCalc(x ? x.sets.find(t => !t.done && t.w).w : ""); },
    "plate-go": () => openPlateCalc($("#plateW").value),
    // progress
    "add-max": () => openExercisePicker(name => openLiftHistory(name)),
    "save-max": b => { const v = num($("#histMax").value); if (!v) return toast("Enter a max."); setMax(b.dataset.name, v, "tested"); save(); toast("Max saved."); openLiftHistory(b.dataset.name); render(); },
    "del-max": b => { if (!confirm("Delete this max?")) return; delete S.maxes[keyOf(b.dataset.name)]; save(); closeSheet(); render(); },
    "throw-history": b => openThrowHistory(b.dataset.impl),
    "goal-edit": b => openGoal(b.dataset.id),
    "goal-save": b => { const g = { id: b.dataset.id, title: $("#gTitle").value.trim() || "Goal", current: $("#gCur").value, target: $("#gTar").value, unit: $("#gUnit").value, deadline: $("#gDate").value, done: $("#gDone").checked }; const i = S.goals.findIndex(x => x.id === g.id); if (i >= 0) S.goals[i] = g; else S.goals.push(g); save(); closeSheet(); render(); },
    "goal-del": b => { S.goals = S.goals.filter(x => x.id !== b.dataset.id); save(); closeSheet(); render(); },
    // history
    "view-session": b => viewSession(b.dataset.id),
    "stat-range": b => { R.statRange = b.dataset.r; render(); },
    "mus-range": b => { R.musDays = num(b.dataset.d); render(); },
    "home-month": b => { const d = pd((R.homeMonth || today().slice(0, 7)) + "-01"); d.setMonth(d.getMonth() + num(b.dataset.n)); R.homeMonth = ds(d).slice(0, 7); render(); },
    "repeat-session": b => repeatSession(b.dataset.id),
    "delete-session": b => { if (!confirm("Delete this session?")) return; S.sessions = S.sessions.filter(s => s.id !== b.dataset.id); save(); closeSheet(); render(); },
    "edit-session-date": b => { const s = S.sessions.find(x => x.id === b.dataset.id); const d = prompt("New date (YYYY-MM-DD)", s.date); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { s.date = d; S.sessions.sort((a, c) => c.date.localeCompare(a.date)); save(); closeSheet(); render(); } },
    // guides
    "guide-pick": b => guidePick(b.dataset.kind),
    "guide-start": b => guideStart(b.dataset.id),
    "guide-next": () => guideGo(1), "guide-prev": () => guideGo(-1),
    "guide-pause": () => { const g = R.guide; if (!g) return; if (g.paused) { g.end = Date.now() + g.left * 1000; g.paused = false; } else { g.left = Math.max(0, Math.ceil((g.end - Date.now()) / 1000)); g.paused = true; } guideRender(); },
    // settings
    "save-settings": () => {
      const st = S.settings, oldUnit = st.unit;
      st.name = $("#stName").value.trim(); st.unit = $("#stUnit").value; st.rounding = num($("#stRound").value) || 5; st.rest = num($("#stRest").value) || 120;
      if (st.unit !== oldUnit) st.rounding = st.unit === "kg" ? 2.5 : 5;
      st.markUnit = $("#stMark").value; st.theme = $("#stTheme").value; st.autoMax = $("#stAuto").checked; st.warmupSets = $("#stWarm").checked; st.periodize = $("#stPer").checked; S.block.length = num($("#stBlock").value) || 4;
      save(true); closeSheet(); render(); toast("Settings saved.");
    },
    "export": exportJSON, "export-csv": exportCSV, "install-help": installHelp,
    "install-now": async () => { if (!R.deferredPrompt) return; R.deferredPrompt.prompt(); await R.deferredPrompt.userChoice; R.deferredPrompt = null; closeSheet(); },
    "add-exercise": () => { const name = prompt("Exercise name"); if (!name) return; if (exerciseList().some(e => keyOf(e.name) === keyOf(name))) return toast("That exercise already exists."); const eq = prompt("Equipment (Barbell, Dumbbell, Machine, Cable, Bodyweight…)", "Barbell") || "Other"; S.custom.exercises.push({ name: name.trim(), category: "Custom", equipment: eq }); exIndex = null; save(); toast("Exercise added."); },
    "reset-all": () => { if (!confirm("Erase all LiftLog data on this device? Export a backup first if you might want it.")) return; if (!confirm("Really erase everything?")) return; S = defaults(); S.migratedFrom = "reset"; save(true); closeSheet(); render(); }
  };

  document.addEventListener("click", e => {
    const tab = e.target.closest("[data-tab]");
    if (tab && tab.closest("#tabbar")) { actions.tab(tab); return; }
    const seg = e.target.closest(".seg button");
    if (seg) { const multi = seg.parentElement.classList.contains("multi"); if (!multi) $$("button", seg.parentElement).forEach(b => b.classList.remove("on")); seg.classList.toggle("on", multi ? !seg.classList.contains("on") : true); return; }
    if (e.target.id === "sheetBackdrop") { closeSheet(); return; }
    const el = e.target.closest("[data-act]");
    if (el && actions[el.dataset.act]) { e.preventDefault(); actions[el.dataset.act](el); }
  });
  document.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "wQ") { R.wQuery = t.value; const pos = t.selectionStart; renderWorkouts($("#view")); const n = $("#wQ"); n.focus(); n.setSelectionRange(pos, pos); }
    if (t.id === "pickQ") { R.picker.q = t.value; renderPicker(); }
    if (t.id === "exQ") { R.exPick.q = t.value; renderExPicker(); }
    if (t.closest("#session")) { clearTimeout(R.inT); R.inT = setTimeout(() => { collectInputs(); save(); }, 400); }
  });
  document.addEventListener("change", e => { if (e.target.id === "importFile" && e.target.files[0]) importFile(e.target.files[0]); });
  // Chart tooltips (tap or hover)
  const showTip = e => {
    const g = e.target.closest("[data-tip]"); const wrap = e.target.closest(".chart-wrap"); if (!wrap) return;
    const tip = $(".tip", wrap); if (!g) { tip.hidden = true; return; }
    const r = wrap.getBoundingClientRect(), gr = g.getBoundingClientRect();
    tip.textContent = g.dataset.tip; tip.hidden = false;
    tip.style.left = clamp(gr.left - r.left + gr.width / 2, 50, r.width - 50) + "px"; tip.style.top = Math.max(0, gr.top - r.top - 8) + "px";
  };
  document.addEventListener("pointerover", showTip);
  document.addEventListener("pointerdown", showTip);
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.draft) { collectInputs(); save(true); } else { tickRest(); } });
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); R.deferredPrompt = e; });

  /* ---------- boot ---------- */
  S = load();
  save(true);
  try { navigator.storage?.persist?.(); } catch (e) { }
  render();
  if (S.draft) openSession();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").then(reg => {
      reg.addEventListener("updatefound", () => { const nw = reg.installing; nw?.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) toast("LiftLog updated. Reopen the app to load it.", 4000); }); });
    }).catch(() => { });
  }
  window.LiftLog = { get state() { return S; }, prescribe, pctFor, e1rm, phaseFor }; // handy for debugging
})();
