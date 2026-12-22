/* LiftLog 12 — program-driven lifting & throws log.
   Single-file vanilla JS so it runs as a static, offline, installable web app. */
(() => {
  "use strict";
  const D = window.LL_DATA;
  const KEY = "liftlog_v12";
  const OLD_KEYS = ["liftlog_v2_data", "liftlog_data_v1"];
  const VERSION = "13.3.1";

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
  const R = { tab: "throws", session: null, timer: null, rest: null, calMonth: null, wFilter: "All", wQuery: "", progLift: "", picker: null, guide: null, deferredPrompt: null };

  function defaults() {
    return {
      version: 13, createdAt: new Date().toISOString(),
      settings: { unit: "lb", rounding: 5, rest: 120, autoMax: true, warmupSets: true, periodize: true, theme: "dark", markUnit: "ft", name: "", season: "auto", implements: { discus: "2 kg" }, events: ["discus"], mainEvent: "discus" },
      maxes: {}, custom: { exercises: [], workouts: [] }, hidden: [],
      week: ["", "bi-coach-lift", "", "bi-coach-lift", "", "bi-coach-lift", ""], schedule: {},
      throwWeek: ["", "bi-discus-light", "bi-discus-main", "", "bi-discus-main", "", "bi-discus-medium"], throwSchedule: {},
      block: { start: weekStart(today()), length: 4 },
      sessions: [], meets: [], readiness: {}, goals: [], draft: null, migratedFrom: null, lastBackup: null
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const st = { ...defaults(), ...JSON.parse(raw), settings: { ...defaults().settings, ...JSON.parse(raw).settings } }; return upgrade(st); }
      for (const k of OLD_KEYS) {
        const old = localStorage.getItem(k);
        if (old) { const st = upgrade(migrateOld(JSON.parse(old))); st.migratedFrom = k; setTimeout(() => toast(`Brought over ${st.sessions.length} sessions and ${Object.keys(st.maxes).length} maxes from your old LiftLog.`, 5000), 600); return st; }
      }
    } catch (e) { console.error(e); }
    return defaults();
  }
  // v13: discus-first. Lifts follow the coach on Mon/Wed/Fri; throws get their own weekly plan.
  function upgrade(st) {
    if ((st.version || 12) < 13) {
      st.week = ["", "bi-coach-lift", "", "bi-coach-lift", "", "bi-coach-lift", ""];
      st.throwWeek = defaults().throwWeek; st.throwSchedule = st.throwSchedule || {};
      st.settings.events = ["discus"]; st.settings.mainEvent = "discus";
      st.settings.implements = { discus: "2 kg", ...(st.settings.implements || {}) };
      st.version = 13; setTimeout(() => toast("New discus plan set: lifts Mon/Wed/Fri, throws Tue/Thu + light Mon + optional Sat.", 5000), 800);
    }
    return st;
  }
  // Finds data an older LiftLog left in this app's storage and adds what's missing (keeps everything already here).
  function recoverOld() {
    const found = OLD_KEYS.map(k => ({ k, raw: localStorage.getItem(k) })).filter(x => x.raw);
    if (!found.length) return toast("No old LiftLog data in this copy of the app. Try the other one (Safari vs Home Screen icon), or import a backup file.", 6000);
    const keep = S; let ns = 0, nm = 0, nw = 0;
    try {
      found.forEach(({ raw }) => {
        const old = migrateOld(JSON.parse(raw)); S = keep;
        const ids = new Set(S.sessions.map(x => x.id));
        old.sessions.forEach(x => { if (!ids.has(x.id)) { S.sessions.push(x); ns++; } });
        Object.entries(old.maxes).forEach(([k, m]) => { if (!S.maxes[k]) { S.maxes[k] = m; nm++; } });
        old.custom.workouts.forEach(w => { if (!S.custom.workouts.some(x => x.id === w.id)) { S.custom.workouts.push(w); nw++; } });
        old.custom.exercises.forEach(e => { if (!S.custom.exercises.some(x => keyOf(x.name) === keyOf(e.name))) S.custom.exercises.push(e); });
        old.goals.forEach(g => { if (!S.goals.some(x => x.id === g.id)) S.goals.push(g); });
        Object.entries(old.readiness).forEach(([d, r]) => { if (!S.readiness[d]) S.readiness[d] = r; });
      });
    } catch (e) { S = keep; console.error(e); return toast("Couldn't read the old data."); }
    S.sessions.sort((a, b) => (b.date + (b.finishedAt || "")).localeCompare(a.date + (a.finishedAt || "")));
    save(true); closeSheet(); render();
    toast(ns + nm + nw ? `Recovered ${ns} sessions, ${nm} maxes and ${nw} workouts from your old LiftLog.` : "Your old LiftLog data is already here.", 6000);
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
    return [...custom, ...builtInPlans(), ...D.workouts.filter(w => !custom.some(c => c.id === w.id) && !S.hidden.includes(w.id))];
  }
  // Implement weight helpers: "2 kg" → heavier/lighter by a quarter kilo (or 1 lb).
  function implParts(str) { const m = String(str || "").match(/([\d.]+)\s*(kg|lb)?/i); return m ? { n: num(m[1]), u: (m[2] || "kg").toLowerCase() } : { n: 2, u: "kg" }; }
  function implShift(str, dir) { const p = implParts(str), d = p.u === "kg" ? .25 : 1; return `${Math.round((p.n + dir * d) * 100) / 100} ${p.u}`; }
  // Discus plans that follow the season and your implement weight.
  function builtInPlans() {
    const comp = (S.settings.implements || {}).discus || "2 kg", heavy = implShift(comp, 1), light = implShift(comp, -1), season = typeof currentSeason === "function" ? currentSeason() : "indoor";
    const B = (name, min, max, cue, weight = comp) => ({ name, implement: "Discus", min, max, cue, weight });
    const main = season === "outdoor"
      ? { blocks: [B("Drills: South Africans / half turns", 6, 8, "Rhythm into the middle."), B("Standing throws", 4, 6, "Long arm, finish through the sector."), B(`Full throws (${comp})`, 20, 26, "Competition rhythm. Every throw like a meet throw."), B(`Speed throws (${light})`, 4, 6, "Lighter disc: fast hips, same positions.", light)], desc: "Outdoor main day: mostly competition-weight full throws with a few light ones for speed. About 30 total." }
      : { blocks: [B("Drills: South Africans / half turns", 8, 10, "Rhythm into the middle."), B("Standing throws", 6, 8, "Build from 70% to 90%."), B(`Full throws, heavy (${heavy})`, 8, 10, "Heavy disc builds strength in your positions. Stay patient.", heavy), B(`Full throws (${comp})`, 10, 14, "Competition weight."), B(`Full throws, light (${light})`, 8, 10, "Light disc trains speed. Don't let positions break down.", light)], desc: "Main day: heavy, competition and light discs, 30–40 full throws plus drills. Heavy and light implements are for indoor/off-season; they taper toward competition weight before outdoor." };
    return [
      { id: "bi-discus-main", builtIn: true, type: "throws", category: "Throws", name: "Discus main day", implement: "Discus", duration: 75, description: main.desc, blocks: main.blocks },
      { id: "bi-discus-light", builtIn: true, type: "throws", category: "Throws", name: "Discus light technical", implement: "Discus", duration: 30, description: "15–20 easy throws at 70–80% effort. Do it before you lift.", blocks: [B("Standing throws", 6, 8, "Smooth, 70–80%."), B("South Africans", 4, 6, "One cue only."), B(`Full throws, easy (${comp})`, 4, 6, "Easy rhythm. Stop while it feels good.")] },
      { id: "bi-discus-medium", builtIn: true, type: "throws", category: "Throws", name: "Discus medium (optional)", implement: "Discus", duration: 45, description: "Optional Saturday: drills and 10–15 full throws, or skip throwing and watch video.", blocks: [B("Drills: wheels / South Africans", 8, 10, "Feel the positions."), B(`Full throws (${comp})`, 10, 15, "Medium effort, technique first.")] },
      { id: "bi-coach-lift", builtIn: true, type: "lift", coach: true, category: "Coach", name: "Coach's lift", duration: 60, description: "Your coach's program for today. Import the coach PDF, or start it and add exercises as you go.", items: [] }
    ];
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
  function throwsFor(date) {
    const ov = S.throwSchedule || {};
    if (Object.prototype.hasOwnProperty.call(ov, date)) return ov[date] ? workoutById(ov[date]) : null;
    const id = (S.throwWeek || [])[pd(date).getDay()];
    return id ? workoutById(id) : null;
  }
  // Was there a hard lower-body lift the day before? (Throws after heavy legs tend to be flat.)
  function heavyLiftBefore(date) {
    const y = addDays(date, -1);
    const logged = S.sessions.filter(s => s.date === y && s.type === "lift");
    if (logged.some(s => (s.exercises || []).some(x => /squat|deadlift|clean|snatch|lunge|leg press/i.test(x.name) && x.sets.some(t => t.done)))) return "logged";
    const sch = scheduledFor(y);
    return sch && sch.type === "lift" ? "scheduled" : "";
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
    const ph = w.type === "lift" && !w.coach ? phaseFor(date) : null;
    const rd = todaysReadiness();
    const sess = { id: uid(), workoutId: w.id, name: w.name, type: w.type, date, startedAt: new Date().toISOString(), finishedAt: "", duration: 0, unit: U(), phase: ph ? `${ph.name} (wk ${ph.week})` : "", readiness: rd?.score ?? "", notes: "", bodyWeight: "" };
    if (w.type === "throws") {
      sess.implement = w.implement || ""; sess.markUnit = S.settings.markUnit;
      sess.event = eventOf(w.implement || w.name); sess.season = currentSeason();
      sess.blocks = (w.blocks || []).map(b => ({ id: uid(), name: b.name, kind: blockKind(b.name), weight: b.weight || implFor(eventOf(b.implement || w.implement)), implement: b.implement || w.implement || "", min: b.min || 4, max: b.max || 8, cue: b.cue || "", attempts: Array.from({ length: b.min || 4 }, () => ({ id: uid(), mark: "", foul: false, done: false })) }));
      return sess;
    }
    const labels = letterLabels(w.items || []);
    sess.exercises = (w.items || []).map((it, i) => makeExercise(w.coach ? { ...it, coach: true } : it, labels[i], w.coach ? null : ph, rd, date));
    if (w.coach) sess.phase = "";
    return sess;
  }
  function makeExercise(it, label, ph = phaseFor(), rd = todaysReadiness(), date = today()) {
    const kind = kindOf(it.name, it.reps);
    if (it.coach) ph = null; // coach programs are already periodized
    if (Array.isArray(it.scheme) && it.scheme.length) return schemeExercise(it, label, rd, date, kind);
    const nSets = Math.max(1, Math.round((num(it.sets) || 3) * (ph && kind === "load" ? ph.sets : 1)));
    const p = prescribe(it.name, it.reps, { phase: ph, readiness: rd, pct: it.pct, date });
    const tr = String(it.reps || "");
    const sets = [];
    if (kind === "load" && !it.coach && S.settings.warmupSets && isBarbell(it.name) && p.w && label && /^[A-B]/.test(label)) {
      warmupRamp(p.w).forEach(s => sets.push({ id: uid(), type: "warmup", tw: s.w, tr: String(s.r), w: s.w, r: "", done: false, effort: "" }));
    }
    for (let i = 0; i < nSets; i++) sets.push({ id: uid(), type: "work", tw: p.w, tr, w: p.w, r: "", done: false, effort: "" });
    const last = lastPerformance(it.name);
    const lastTxt = last ? last.ex.sets.filter(s => s.done && s.type !== "warmup").map(s => kind === "load" && s.w ? `${s.w}×${s.r}` : s.r).slice(0, 6).join(", ") : "";
    return { id: uid(), name: it.name, key: keyOf(it.name), label: label || "", reps: tr, pct: it.pct || "", rest: num(it.rest) || S.settings.rest, notes: it.notes || "", cue: it.cue || "", subs: substitutesFor(it), kind, why: p.why, last: lastTxt, lastDate: last?.session.date || "", sets };
  }
  // Coach sheets give one line per set: [{reps, weight, pct}]. Build those sets exactly.
  function schemeExercise(it, label, rd, date, kind) {
    const sets = it.scheme.map(sc => {
      const tr = String(sc.reps ?? it.reps ?? "");
      const w = num(sc.weight) ? num(sc.weight) : sc.pct ? prescribe(it.name, tr, { phase: null, readiness: rd, pct: sc.pct, date }).w : prescribe(it.name, tr, { phase: null, readiness: rd, date }).w;
      return { id: uid(), type: "work", tw: w || "", tr, w: w || "", r: "", done: false, effort: "" };
    });
    const last = lastPerformance(it.name);
    const why = it.why || (it.scheme.some(sc => sc.pct) ? `Coach: ${it.scheme.map(sc => sc.pct ? sc.pct + "%" : sc.weight || "").filter(Boolean).join(" / ")}` : "From your coach");
    return { id: uid(), name: it.name, key: keyOf(it.name), label: label || "", reps: String(it.reps || it.scheme[0]?.reps || ""), pct: "", rest: num(it.rest) || S.settings.rest, notes: it.notes || "", cue: it.cue || "", subs: substitutesFor(it), kind, why, last: last ? last.ex.sets.filter(s => s.done && s.type !== "warmup").map(s => s.w ? `${s.w}×${s.r}` : s.r).slice(0, 6).join(", ") : "", lastDate: last?.session.date || "", sets };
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
    $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    $$("#tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === R.tab || (b.dataset.tab === "lifts" && ["today", "workouts"].includes(R.tab)) || (b.dataset.tab === "throws" && R.tab === "rehab")));
    const v = $("#view");
    ({ throws: renderThrows, calendar: renderCalendar, lifts: renderToday, today: renderToday, workouts: renderWorkouts, progress: renderProgress, history: renderProfile, rehab: renderRehab })[R.tab](v);
  }

  /* ---------- TODAY ---------- */
  function workoutPreview(w, date = today()) {
    if (!w) return "";
    if (w.type === "throws") return `<ul class="preview">${w.blocks.map(b => `<li><span>${esc(b.name)}</span><b>${b.min}–${b.max} throws</b></li>`).join("")}</ul>`;
    const ph = w.coach ? null : phaseFor(date), rd = date === today() ? todaysReadiness() : null;
    if (!w.items.length) return `<p class="muted small">${esc(w.description || "No exercises yet.")}</p>`;
    const labels = letterLabels(w.items);
    return `<ul class="preview">${w.items.map((it, i) => {
      const p = Array.isArray(it.scheme) && it.scheme.length ? { w: num(it.scheme[0].weight) || "" } : prescribe(it.name, it.reps, { phase: ph, readiness: rd, pct: it.pct, date });
      const sets = kindOf(it.name, it.reps) === "load" && ph ? Math.max(1, Math.round(it.sets * ph.sets)) : it.sets;
      // Coach sheets give a weight for each set: show them all (345 / 355 / 370), not just the first.
      const ws = Array.isArray(it.scheme) ? it.scheme.map(x => num(x.weight)).filter(Boolean) : [];
      const load = ws.length > 1 ? ` · ${ws.join(" / ")}` : p.w ? ` · ${p.w}` : "";
      return `<li><span><i class="lbl">${labels[i]}</i>${esc(it.name)}${siFlag(it.name) ? ` <em class="si-mini">⚠ SI</em>` : ""}</span><b>${sets}×${esc(it.reps)}${load}</b></li>`;
    }).join("")}</ul>`;
  }

  function renderToday(v) {
    const d = today(), w = scheduledFor(d), done = sessionsOn(d), ph = phaseFor(d), rd = todaysReadiness();
    setTop(fmtDate(d, { weekday: "long", month: "long", day: "numeric" }).toUpperCase(), "Lifting");
    let html = "";
    if (S.draft) {
      html += `<div class="card draft"><div><div class="eyebrow">IN PROGRESS</div><h3>${esc(S.draft.name)}</h3><p class="muted">${completedSets(S.draft)} sets logged · started ${new Date(S.draft.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p></div><button class="btn primary" data-act="resume">Resume</button></div>`;
    }
    if (S.rehab?.active) html += rehabCard();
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
    setTop("YOUR PLAN", first.toLocaleDateString(undefined, { month: "long", year: "numeric" }));
    let cells = "";
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), out = d.slice(0, 7) !== m, past = d < today();
      cells += `<button class="cell ${out ? "out" : ""} ${d === today() ? "today" : ""}" data-act="day" data-date="${d}"><b>${pd(d).getDate()}</b><span class="dots">${dayDots(d, past)}</span><small>${esc(dayLabel(d))}</small></button>`;
    }
    const ph = phaseFor(today());
    v.innerHTML = `<div class="row between mb"><button class="btn ghost sm" data-act="cal-move" data-n="-1" aria-label="Previous month">‹</button><button class="btn ghost sm" data-act="cal-today">Jump to today</button><button class="btn ghost sm" data-act="cal-move" data-n="1" aria-label="Next month">›</button></div>
      <div class="cal"><div class="cal-head">${DAY.map(x => `<span>${x[0]}</span>`).join("")}</div><div class="cal-grid">${cells}</div></div>
      <div class="legend"><span><i class="dot throws"></i>Throws</span><span><i class="dot lift"></i>Lift</span><span><i class="dot done"></i>Done</span><span><i class="dot missed"></i>Missed</span></div>
      <h4 class="section">Weekly plan</h4>
      <div class="card list">${DAYLONG.map((n, i) => { const t = workoutById((S.throwWeek || [])[i]), l = workoutById(S.week[i]); const d = addDays(weekStart(today()), i); const warn = t && /main/i.test(t.name) && workoutById(S.week[(i + 6) % 7])?.type === "lift"; return `<div class="li plan-row"><b class="plan-day">${n.slice(0, 3)}</b><button class="plan-slot throws ${t ? "" : "empty"}" data-act="throw-week-day" data-i="${i}">${t ? esc(t.name.replace("Discus ", "")) : "No throws"}</button><button class="plan-slot lift ${l ? "" : "empty"}" data-act="week-day" data-i="${i}">${l ? esc(l.name) : "No lift"}</button></div>`; }).join("")}</div>
      <p class="muted small">Recommended: main throws Tue/Thu (30–40 full throws), light technical Mon before lifting, optional Sat. No throwing Wed/Sun. <button class="linkbtn" data-act="reset-throw-plan">Reset to this plan</button></p>
      <button class="btn ghost full" data-act="coach-import">Import coach PDF</button>
      <h4 class="section">Training block</h4>
      <div class="card"><div class="row between"><div><b>${S.settings.periodize ? `Week ${ph.week} of ${ph.of} · ${ph.name}` : "Periodization off"}</b><p class="muted small">${S.settings.periodize ? `A ${S.block.length}-week wave: Base 95% → Build 100% → Peak 104% → Deload 85%. Started ${fmtDate(S.block.start)}.` : "Every week uses the same loads."}</p></div></div>
      <div class="row gap mt"><button class="btn ghost grow" data-act="block-restart">Start new block this week</button><button class="btn ghost" data-act="toggle-periodize">${S.settings.periodize ? "Turn off" : "Turn on"}</button></div></div>`;
  }
  function dayDots(d, past) {
    const did = sessionsOn(d), t = throwsFor(d), l = scheduledFor(d);
    const dot = (type) => { const doneIt = did.some(s => s.type === type); const plan = type === "throws" ? t : l; if (doneIt) return `<i class="dot done ${type}-done"></i>`; if (plan) return `<i class="dot ${past ? "missed" : type}"></i>`; return ""; };
    const extra = did.filter(s => !(s.type === "throws" ? t : l)).length ? "" : "";
    return (dot("throws") + dot("lift") + extra) || "<i></i>";
  }
  function dayLabel(d) {
    const t = throwsFor(d), l = scheduledFor(d);
    const tl = t ? (/main/i.test(t.name) ? "Main" : /light/i.test(t.name) ? "Light" : /medium/i.test(t.name) ? "Opt" : "Throw") : "";
    return [tl, l ? "Lift" : ""].filter(Boolean).join(" + ");
  }
  function openDay(date) {
    const t = throwsFor(date), l = scheduledFor(date), did = sessionsOn(date), canLog = date <= today();
    const tOv = Object.prototype.hasOwnProperty.call(S.throwSchedule || {}, date), lOv = Object.prototype.hasOwnProperty.call(S.schedule, date);
    const notes = t ? throwDayNotes(date, t) : [];
    const block = (w, kind, ov) => `<div class="day-block ${kind}"><div class="row between"><div><div class="eyebrow">${kind === "throws" ? "THROWS" : "LIFT"}${ov ? " · CHANGED" : ""}</div><b>${w ? esc(w.name) : kind === "throws" ? "No throws" : "No lift"}</b></div></div>
      ${w ? workoutPreview(w, date) : ""}
      <div class="row gap wrap">${w && canLog ? `<button class="btn primary sm" data-act="start" data-id="${w.id}" data-date="${date}">${ICONS.play}Start</button>` : ""}<button class="btn ghost sm" data-act="pick-for-day" data-date="${date}" data-kind="${kind}">${w ? "Swap" : "Add"}</button>${w ? `<button class="btn ghost sm" data-act="set-rest" data-date="${date}" data-kind="${kind}">Remove</button>` : ""}${ov ? `<button class="btn ghost sm" data-act="reset-day" data-date="${date}" data-kind="${kind}">Undo change</button>` : ""}</div></div>`;
    openSheet(`<div class="eyebrow">${fmtDate(date, { weekday: "long", month: "long", day: "numeric" }).toUpperCase()}</div><h3>${dayLabel(date) || "Rest day"}</h3>
      ${notes.map(x => `<div class="tip-card warn">${esc(x)}</div>`).join("")}
      ${block(t, "throws", tOv)}${block(l, "lift", lOv)}
      ${did.length ? `<h4 class="section">Logged</h4>${did.map(sessionCard).join("")}` : ""}
      ${canLog ? `<button class="btn ghost full mt" data-act="start-empty" data-date="${date}">Log an empty lift</button>` : ""}`);
  }
  function openWorkoutPicker(onPick, title = "Choose a workout", allowRest = false) {
    R.picker = { onPick, q: "", cat: "All", allowRest, title, type: R.pickType || "" }; R.pickType = "";
    renderPicker();
  }
  function renderPicker() {
    const p = R.picker; if (!p) return;
    const cats = ["All", ...new Set(allWorkouts().filter(w => !p.type || w.type === p.type).map(w => w.category))];
    const list = allWorkouts().filter(w => (!p.type || w.type === p.type) && (p.cat === "All" || w.category === p.cat) && (!p.q || keyOf(w.name + " " + w.description).includes(keyOf(p.q))));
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
      ${siFlag(x.name) ? `<div class="siflag">⚠ SI joint: ${esc(siFlag(x.name).note || "limited range of motion, pain-free only")}</div>` : ""}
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
      ${siFlag(x.name) ? `<div class="siflag">⚠ SI joint: ${esc(siFlag(x.name).note || "limited range of motion, pain-free only")}</div>` : ""}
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
    const ev = sessionEvent(s); if (!ev) return [];
    const prev = eventStats(ev).pr;
    const compW = keyOf(implFor(ev)).replace(/\s/g, "");
    const full = s.blocks.filter(b => (b.kind || blockKind(b.name)) === "full" && (!b.weight || keyOf(b.weight).replace(/\s/g, "") === compW)).flatMap(b => blockMarks(b, s));
    const best = full.length ? Math.max(...full) : 0;
    return prev && best > prev.mark ? [{ name: evByKey(ev).name, from: prev.mark, to: best, set: `${fmtMark(best)} ${S.settings.markUnit}` }] : [];
  }
  function showSummary(s) {
    const prs = s.prs || [];
    openSheet(`<div class="summary"><div class="big-emoji">${prs.length ? "🏆" : "💪"}</div><h3>${prs.length ? `${prs.length} new PR${prs.length > 1 ? "s" : ""}!` : (s.type === "throws" ? "Practice saved" : "Workout saved")}</h3><p class="muted">${esc(s.name)} · ${fmtDur(s.duration)}</p>
      <div class="stats"><div><b>${completedSets(s)}</b><span>${s.type === "throws" ? "Throws" : "Sets"}</span></div>${s.type === "lift" ? `<div><b>${fmtNum(volume(s))}</b><span>${U()} volume</span></div>` : `<div><b>${bestMark(s) || "—"}</b><span>Best ${esc(s.markUnit)}</span></div>`}<div><b>${fmtDur(s.duration)}</b><span>Time</span></div></div>
      ${prs.length ? `<div class="list">${prs.map(p => `<div class="li"><div><b>${esc(p.name)}</b><div class="muted small">${esc(p.set)}</div></div><span class="pill good">${s.type === "throws" ? `${fmtMark(p.from)} → ${fmtMark(p.to)}` : `${fmtNum(p.from)} → ${fmtNum(p.to)}`}</span></div>`).join("")}</div>${s.type === "lift" && S.settings.autoMax ? `<p class="muted small">Your maxes were raised, so next week's weights go up automatically.</p>` : ""}` : ""}
      ${s.type === "throws" ? `<div class="insights">${practiceInsights(s).map(t => `<p>• ${esc(t)}</p>`).join("")}</div>` : ""}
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
      <div class="stack mt"><button class="btn ghost" data-act="ex-reload" data-ex="${x.id}">Recalculate weights</button><button class="btn ghost" data-act="ex-history" data-name="${esc(x.name)}">View history &amp; chart</button><button class="btn ghost" data-act="si-flag-edit" data-name="${esc(x.name)}">${siFlag(x.name) ? "⚠ Edit SI flag" : "⚠ Flag: irritates SI joint"}</button><button class="btn ghost" data-act="ex-up" data-ex="${x.id}">Move up</button><button class="btn ghost danger" data-act="ex-remove" data-ex="${x.id}">Remove from workout</button></div>`);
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
    v.innerHTML = `<div class="stats tiles"><div><b>${lift4.length}</b><span>Sessions · 4 wk</span></div><div><b>${streakWeeks()}</b><span>Week streak</span></div><div><b>${recentPRs(999).filter(p => daysBetween(p.date, today()) < 28).length}</b><span>PRs · 4 wk</span></div></div>
      <h4 class="section">Discus</h4>${(S.settings.events || ["discus"]).map(k => { const st = eventStats(k); return `<button class="card ev-card" data-act="event" data-ev="${k}"><div class="row between"><b>${evByKey(k).name}</b>${sparkline(st.series.map(p => p.value))}</div><div class="ev-nums"><div><span>PR</span><b>${st.pr ? fmtMark(st.pr.mark) : "—"}</b></div><div><span>SB</span><b>${st.sb ? fmtMark(st.sb.mark) : "—"}</b></div><div><span>Standing</span><b>${st.standPr ? fmtMark(st.standPr.mark) : "—"}</b></div></div><small class="muted">${S.settings.markUnit} · tap for chart and history</small></button>`; }).join("")}
      <h4 class="section row between"><span>Max board</span><button class="btn ghost sm" data-act="add-max">+ Add max</button></h4>
      ${maxes.length ? `<div class="card list">${maxes.map(m => { const s = liftSeries(m.name); const prev = (m.history || []).length > 1 ? toUnit(m.history[m.history.length - 2].value, m.history[m.history.length - 2].unit || m.unit) : null; const cur = toUnit(m.value, m.unit); return `<button class="li" data-act="ex-history" data-name="${esc(m.name)}"><div><b>${esc(m.name)}</b><div class="muted small">${m.source === "tested" ? "Tested" : "Estimated"} · ${fmtDate(m.date, { month: "short", day: "numeric", year: "numeric" })}</div></div><div class="right">${sparkline(s.map(p => p.value))}<b class="maxval">${fmtNum(cur)}</b>${prev && cur > prev ? `<div class="goodtxt small">+${fmtNum(cur - prev)}</div>` : ""}</div></button>`; }).join("")}</div>` : empty("No maxes yet", "Add a max, or finish a workout and LiftLog will estimate them from your sets.")}
      <h4 class="section">Weekly volume (${U()})</h4><div class="card">${barChart(weeks)}</div>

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
      const out = d.slice(0, 7) !== m;
      cells += `<button class="mc ${out ? "out" : ""} ${d === today() ? "today" : ""}" data-act="day" data-date="${d}"><span>${pd(d).getDate()}</span><span class="dots">${dayDots(d, d < today())}</span></button>`;
    }
    return `<div class="card mini-cal"><div class="row between"><button class="icon-btn" data-act="home-month" data-n="-1" aria-label="Previous month">‹</button><b>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button class="icon-btn" data-act="home-month" data-n="1" aria-label="Next month">›</button></div>
      <div class="mc-head">${DAY.map(x => `<span>${x.toUpperCase()}</span>`).join("")}</div><div class="mc-grid">${cells}</div>
      <div class="legend"><span><i class="dot throws"></i>Throws</span><span><i class="dot lift"></i>Lift</span><span><i class="dot done"></i>Done</span><span><i class="dot missed"></i>Missed</span></div></div>`;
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

  /* ---------- THROWS: events, marks, PRs ---------- */
  const EVENTS = [
    { key: "discus", name: "Discus", re: /discus/i, def: "2 kg", ratio: [1.12, 1.3] },
    { key: "shot", name: "Shot Put", re: /shot/i, def: "16 lb", ratio: [1.08, 1.2] },
    { key: "hammer", name: "Hammer", re: /hammer/i, def: "16 lb", ratio: [1.4, 1.9] },
    { key: "weight", name: "Weight Throw", re: /weight/i, def: "35 lb", ratio: [1.4, 1.9] }
  ];
  const evByKey = k => EVENTS.find(e => e.key === k);
  const eventOf = str => (EVENTS.find(e => e.re.test(String(str || ""))) || {}).key || "";
  const implFor = k => (S.settings.implements || {})[k] || evByKey(k)?.def || "";
  function blockKind(name) {
    const n = keyOf(name);
    if (/full|competition/.test(n) && !/non-reverse/.test(n)) return "full";
    if (/stand|power position|power throw/.test(n)) return "stand";
    return "drill";
  }
  const KIND_LABEL = { full: "Full", stand: "Standing", drill: "Drill / partial" };
  const toMarkUnit = (v, from) => { v = num(v); const to = S.settings.markUnit; if (!v || !from || from === to) return v; return from === "m" ? v * 3.28084 : v / 3.28084; };
  const fmtMark = v => { v = num(v); if (!v) return "—"; return (Math.round(v * 100) / 100).toString(); };
  // Season: indoor (Dec–Feb), outdoor (Mar–Jun), off-season otherwise, unless set in Settings.
  function currentSeason() {
    if (S.settings.season && S.settings.season !== "auto") return S.settings.season;
    const m = pd(today()).getMonth() + 1;
    return m === 12 || m <= 2 ? "indoor" : m <= 6 ? "outdoor" : "offseason";
  }
  const SEASON_LABEL = { indoor: "Indoor season", outdoor: "Outdoor season", offseason: "Off-season" };
  function seasonStart() {
    if (S.settings.seasonStart) return S.settings.seasonStart;
    const d = pd(today()), m = d.getMonth() + 1, y = d.getFullYear(), s = currentSeason();
    if (s === "indoor") return m === 12 ? `${y}-12-01` : `${y - 1}-12-01`;
    if (s === "outdoor") return `${y}-03-01`;
    return m >= 7 ? `${y}-07-01` : `${y - 1}-07-01`;
  }
  function seasonNote() {
    const s = currentSeason();
    if (s === "indoor") return "Indoor season: technique and volume. Marks are optional (net or cage throws still count).";
    if (s === "outdoor") return "Outdoor season: quality full throws and meet rhythm. Log meets to track your competition marks.";
    return "Off-season: build volume and new technique. Distance comes later.";
  }
  // Every clean mark for an event, from practice blocks and meets, in the display unit.
  function marksFor(ev) {
    const out = [];
    S.sessions.filter(s => s.type === "throws").forEach(s => (s.blocks || []).forEach(b => {
      if (eventOf(b.implement || s.implement || s.name) !== ev) return;
      const kind = b.kind || blockKind(b.name);
      b.attempts.forEach(a => { if (a.done && !a.foul && num(a.mark)) out.push({ mark: toMarkUnit(a.mark, s.markUnit), date: s.date, kind, comp: false, weight: b.weight || "", sid: s.id, quality: a.q || "" }); });
    }));
    (S.meets || []).filter(m => m.event === ev).forEach(m => (m.attempts || []).forEach(a => { if (!a.foul && num(a.mark)) out.push({ mark: toMarkUnit(a.mark, m.markUnit), date: m.date, kind: "full", comp: true, weight: m.weight || "", mid: m.id }); }));
    return out;
  }
  function eventStats(ev) {
    // PRs and season bests only count the competition implement; heavy and light disc marks are tracked separately.
    const compW = keyOf(implFor(ev)).replace(/\s/g, ""), isComp = m => !m.weight || keyOf(m.weight).replace(/\s/g, "") === compW;
    const raw = marksFor(ev), all = raw.filter(isComp), full = all.filter(m => m.kind === "full"), stand = all.filter(m => m.kind === "stand");
    const byWeight = {}; raw.filter(m => m.kind === "full" && !isComp(m)).forEach(m => { if (!byWeight[m.weight] || m.mark > byWeight[m.weight].mark) byWeight[m.weight] = m; });
    const best = list => list.reduce((b, m) => (!b || m.mark > b.mark ? m : b), null);
    const ss = seasonStart();
    const sessions = {};
    full.forEach(m => { const k = m.date + (m.comp ? "c" : "p"); if (!sessions[k] || m.mark > sessions[k].value) sessions[k] = { date: m.date, value: m.mark, comp: m.comp }; });
    const series = Object.values(sessions).sort((a, b) => a.date.localeCompare(b.date));
    const pr = best(full), sb = best(full.filter(m => m.date >= ss)), standPr = best(stand), standSb = best(stand.filter(m => m.date >= ss));
    const last = series.filter(p => !p.comp).at(-1);
    return { byWeight, pr, sb, standPr, standSb, compPr: best(full.filter(m => m.comp)), series, last, count: all.length, ratio: pr && standPr ? pr.mark / standPr.mark : 0 };
  }
  const throwSessions = ev => S.sessions.filter(s => s.type === "throws" && (!ev || (s.blocks || []).some(b => eventOf(b.implement || s.implement || s.name) === ev)));
  const sessionEvent = s => eventOf(s.implement) || eventOf((s.blocks || []).map(b => b.implement).join(" ")) || eventOf(s.name);

  /* ---------- THROWS: coach engine ---------- */
  const CUES = {
    discus: ["Be patient out of the back and keep the sweep long.", "Land balanced in the middle before turning the right side.", "Long arm, late release. Let the hips lead.", "Finish through the sector, not around it.", "Keep the left side long and stable through delivery."],
    shot: ["Sweep into the middle without standing up early.", "Separate, block, and finish tall.", "Let the legs start the put before the arm finishes it.", "Stay closed until the left foot lands.", "Punch up through the shot, not out."],
    hammer: ["Relax the arms and keep the orbit long.", "Patient heel-toe timing before you add speed.", "Build speed across the turns, don't force turn one.", "Keep the low point in front of the right foot.", "Counter with the hips, not the shoulders."],
    weight: ["Keep the weight long and centered through the entry.", "Stay balanced over your feet before adding speed.", "Finish the orbit before attacking the release.", "Sit and counter; let the weight swing wide.", "Smooth winds set up fast turns."]
  };
  const cueOfDay = ev => { const list = CUES[ev] || CUES.discus; return list[(pd(today()).getDate() + ev.length) % list.length]; };
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const sd = a => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a.map(x => (x - m) ** 2))) : 0; };
  function blockMarks(b, s) { return b.attempts.filter(a => a.done && !a.foul && num(a.mark)).map(a => toMarkUnit(a.mark, s.markUnit)); }

  // Live tips during a practice, most important first.
  function liveTips(s) {
    const tips = [], ev = sessionEvent(s), st = ev ? eventStats(ev) : null, rd = todaysReadiness();
    const done = s.blocks.flatMap(b => b.attempts.filter(a => a.done).map(a => ({ ...a, b })));
    const clean = s.blocks.flatMap(b => blockMarks(b, s).map(m => ({ m, kind: b.kind || blockKind(b.name) })));
    const fullNow = clean.filter(x => x.kind === "full").map(x => x.m), standNow = clean.filter(x => x.kind === "stand").map(x => x.m);
    const bestFull = Math.max(0, ...fullNow);
    if (st?.pr && bestFull > st.pr.mark) tips.push({ tone: "good", text: `New PR: ${fmtMark(bestFull)} ${S.settings.markUnit}! Bank it. A couple more good ones and call the block.` });
    else if (st?.pr && bestFull >= st.pr.mark * .98) tips.push({ tone: "good", text: `${fmtMark(bestFull)} is within 2% of your PR (${fmtMark(st.pr.mark)}). Same rhythm, don't force it.` });
    const lastThree = done.slice(-3);
    if (lastThree.length === 3 && lastThree.every(a => a.foul)) tips.push({ tone: "warn", text: "Three fouls in a row. Take one at 80%, stay back, and finish balanced in the ring." });
    else if (done.length >= 5 && done.filter(a => a.foul).length / done.length > .35) tips.push({ tone: "warn", text: `Fouling ${Math.round(done.filter(a => a.foul).length / done.length * 100)}% of throws. Slow the entry a touch and hold the finish.` });
    s.blocks.forEach(b => {
      const m = blockMarks(b, s);
      if (m.length >= 6) {
        const top3 = avg([...m].sort((x, y) => y - x).slice(0, 3)), last3 = avg(m.slice(-3));
        if (last3 < top3 * .94) tips.push({ tone: "warn", text: `${b.name}: last 3 are ${Math.round((1 - last3 / top3) * 100)}% under your best 3. Fatigue is showing, so finish this block soon.` });
      }
      const n = b.attempts.filter(a => a.done).length;
      if (n >= b.max && b.attempts.some(a => !a.done) === false && s.blocks.indexOf(b) < s.blocks.length - 1 && !b._told) tips.push({ tone: "info", text: `${b.name} hit its ${b.max}-throw cap. Move on to the next block.` });
    });
    if (fullNow.length && standNow.length) {
      const r = Math.max(...fullNow) / Math.max(...standNow), band = evByKey(ev)?.ratio;
      if (band && r < band[0]) tips.push({ tone: "info", text: `Full throws only add ${Math.round((r - 1) * 100)}% over standing today. The turn isn't adding speed yet; focus on rhythm into the middle.` });
    }
    if (rd && rd.score < 55 && done.length >= 12) tips.push({ tone: "warn", text: `Readiness was ${rd.score} today and you're at ${done.length} throws. Keep it short and sharp.` });
    const pa = throwPainAdvice();
    if (pa && pa.cap != null) {
      const fullN = s.blocks.filter(b => (b.kind || blockKind(b.name)) === "full").reduce((n, b) => n + b.attempts.filter(a => a.done).length, 0);
      if (pa.cap === 0 && fullN > 0) tips.unshift({ tone: "warn", text: "SI pain is 5+ today: no full throws. Stick to drills and easy standing throws." });
      else if (pa.cap > 0 && fullN >= pa.cap) tips.unshift({ tone: "warn", text: `That's ${fullN} full throws, your cap with today's SI pain. Finish with drills or call it.` });
      else if (!done.length) tips.unshift({ tone: "warn", text: pa.text });
    }
    if (!tips.length) {
      if (!done.length) tips.push({ tone: "info", text: `Start at 70–80% effort. Cue for today: ${ev ? cueOfDay(ev) : "one cue per block."}` });
      else tips.push({ tone: "info", text: ev ? `Cue: ${cueOfDay(ev)}` : "Keep one cue per block. Stop when quality drops." });
    }
    return tips.slice(0, 2);
  }
  // Post-practice insights for the summary and history.
  function practiceInsights(s) {
    const ev = sessionEvent(s), unit = S.settings.markUnit, out = [];
    const clean = s.blocks.flatMap(b => blockMarks(b, s).map(m => ({ m, kind: b.kind || blockKind(b.name) })));
    const full = clean.filter(x => x.kind === "full").map(x => x.m), stand = clean.filter(x => x.kind === "stand").map(x => x.m);
    const done = s.blocks.reduce((a, b) => a + b.attempts.filter(x => x.done).length, 0), fouls = s.blocks.reduce((a, b) => a + b.attempts.filter(x => x.done && x.foul).length, 0);
    if (full.length >= 3) {
      const cv = sd(full) / avg(full) * 100;
      out.push(`Full throws: best ${fmtMark(Math.max(...full))}, average ${fmtMark(avg(full))} ${unit}. Spread ${cv.toFixed(1)}% (${cv < 3 ? "very consistent" : cv < 6 ? "fairly consistent" : "lots of variation, so pick one cue and repeat it"}).`);
    }
    const prev = throwSessions(ev).filter(x => x.id !== s.id && x.date <= s.date)[0];
    if (prev && full.length) {
      const pf = prev.blocks.filter(b => (b.kind || blockKind(b.name)) === "full").flatMap(b => blockMarks(b, prev));
      if (pf.length) { const diff = Math.max(...full) - Math.max(...pf); out.push(`${diff >= 0 ? "Up" : "Down"} ${fmtMark(Math.abs(diff))} ${unit} on your best full throw from last practice (${fmtDate(prev.date, { month: "short", day: "numeric" })}).`); }
    }
    if (full.length && stand.length) { const r = Math.max(...full) / Math.max(...stand); out.push(`Full throws added ${Math.round((r - 1) * 100)}% over standing.${evByKey(ev) && r < evByKey(ev).ratio[0] ? " Below the usual range: rotation isn't transferring yet." : evByKey(ev) && r > evByKey(ev).ratio[1] ? " Great transfer from the turn." : ""}`); }
    if (done) out.push(`${done} throws${fouls ? `, ${fouls} foul${fouls > 1 ? "s" : ""} (${Math.round(fouls / done * 100)}%)` : ", no fouls"}.`);
    const wk = throwSessions(ev).filter(x => x.id !== s.id && daysBetween(x.date, s.date) <= 28 && daysBetween(x.date, s.date) > 0);
    if (wk.length >= 2) { const a = avg(wk.map(completedSets)); if (done > a * 1.4) out.push(`That's a lot more volume than usual (${Math.round(a)} per practice). Go lighter next session.`); }
    return out;
  }
  // The home-screen focus: one sentence from recent history.
  function coachFocus(ev) {
    const st = eventStats(ev), list = throwSessions(ev).slice(0, 4);
    if (!list.length) return `No ${evByKey(ev).name.toLowerCase()} practices logged yet. Log one and the coach starts learning your marks.`;
    if (st.ratio && st.ratio < evByKey(ev).ratio[0]) return `Your full throws only beat standing by ${Math.round((st.ratio - 1) * 100)}%. Spend more of practice on rhythm into the middle (South Africans, half turns).`;
    const fouls = list.flatMap(s => s.blocks.flatMap(b => b.attempts.filter(a => a.done))), fr = fouls.length ? fouls.filter(a => a.foul).length / fouls.length : 0;
    if (fr > .25) return `${Math.round(fr * 100)}% of recent throws were fouls. Prioritize a balanced finish over distance this week.`;
    const s3 = st.series.filter(p => !p.comp).slice(-3);
    if (s3.length === 3 && s3[2].value < s3[0].value * .97) return "Practice bests have dipped over your last 3 sessions. Could be fatigue, so consider a lighter, quality-only day.";
    if (s3.length === 3 && s3[2].value > s3[0].value * 1.02) return "Trending up over your last 3 practices. Keep the same structure.";
    return cueOfDay(ev);
  }

  /* ---------- THROWS: home ---------- */
  function renderThrows(v) {
    const d = today(), w = throwsFor(d), lift = scheduledFor(d), rd = todaysReadiness(), done = sessionsOn(d);
    setTop(fmtDate(d, { weekday: "long", month: "long", day: "numeric" }).toUpperCase(), S.settings.name ? `Let's throw, ${S.settings.name}` : "Discus");
    const evs = EVENTS.filter(e => (S.settings.events || EVENTS.map(x => x.key)).includes(e.key));
    const main = S.settings.mainEvent || evs[0]?.key || "discus";
    let html = "";
    if (S.draft) html += `<div class="card draft"><div><div class="eyebrow">IN PROGRESS</div><h3>${esc(S.draft.name)}</h3><p class="muted">${completedSets(S.draft)} ${S.draft.type === "throws" ? "throws" : "sets"} logged</p></div><button class="btn primary" data-act="resume">Resume</button></div>`;
    if (!rd) html += `<button class="card checkin" data-act="readiness"><div><div class="eyebrow">DAILY CHECK-IN</div><h3>How are you feeling?</h3><p class="muted">20 seconds. The coach adjusts volume to it.</p></div><span class="chev">›</span></button>`;
    else html += `<button class="card readiness ${rd.band.cls}" data-act="readiness"><div class="score" style="--p:${rd.score}"><span>${rd.score}</span></div><div><div class="eyebrow">READINESS · ${rd.band.label.toUpperCase()}</div><p>${esc(rd.score >= 80 ? "Full practice. Chase distance on your good throws." : rd.score >= 62 ? "Normal practice, but stop each block when quality drops." : rd.score >= 45 ? "Shorter practice: fewer full throws, more drills." : "Technique only today: easy standing throws and drills.")}</p></div></button>`;
    html += rehabCard();
    const pa = throwPainAdvice();
    // Today's practice
    const warn = w ? throwDayNotes(d, w) : [];
    if (w && w.type === "throws") {
      html += `<div class="card hero"><div class="row between"><div><div class="eyebrow">TODAY'S PRACTICE · ${esc(SEASON_LABEL[currentSeason()].toUpperCase())}</div><h2>${esc(w.name)}</h2></div><span class="pill">${w.duration || 60} min</span></div><p class="muted small">${esc(w.description || "")}</p>${pa ? `<div class="tip-card ${pa.tone === "bad" ? "warn" : pa.tone}"><b>SI check</b> ${esc(pa.text)}</div>` : ""}${warn.map(t => `<div class="tip-card warn">${esc(t)}</div>`).join("")}${workoutPreview(w, d)}
        <div class="row gap">${done.some(s => s.workoutId === w.id) ? `<span class="pill good">✓ Done</span>` : ""}<button class="btn primary grow" data-act="start" data-id="${w.id}">${ICONS.play}Start practice</button><button class="btn ghost" data-act="day" data-date="${d}">Change</button></div></div>`;
    } else {
      html += `<div class="card hero"><div class="eyebrow">${lift ? `NO THROWS PLANNED · LIFT DAY` : "NO THROWS PLANNED TODAY"}</div><h2>${evs.length === 1 ? `${evByKey(main).name} practice` : "Start a practice"}</h2><p class="muted small">${lift ? "Rest the arm, or throw light if you want. " : "Rest day for the arm. "}${esc(implFor(main))} · log every throw, the coach watches the numbers.</p>
        ${evs.length === 1 ? `<div class="stack"><button class="btn primary" data-act="practice-quick" data-ev="${main}" data-kind="quick">${ICONS.play}Standing + full throws</button><div class="row gap"><button class="btn ghost grow" data-act="practice-quick" data-ev="${main}" data-kind="full">Full throws only</button><button class="btn ghost grow" data-act="practice-start" data-ev="${main}">Pick a plan</button></div></div>` : `<div class="ev-grid">${evs.map(e => `<button class="ev-btn ev-${e.key}" data-act="practice-start" data-ev="${e.key}"><span class="tile h-${evHue(e.key)}">${ICONS.throws}</span><b>${e.name}</b><small>${implFor(e.key)}</small></button>`).join("")}</div>`}</div>`;
    }
    done.filter(s => s.type === "throws").forEach(s => html += sessionCard(s));
    if (lift) html += `<button class="card lift-today" data-act="tab" data-tab="lifts"><span class="tile h-blue">${ICONS.lift}</span><div class="grow"><div class="eyebrow">ALSO TODAY</div><b>${esc(lift.name)}</b><div class="muted small">${w ? "Throw first, then lift." : "Open the Lifts tab"}</div></div><span class="chev">›</span></button>`;
    // Coach
    html += `<div class="card coach"><div class="row gap"><span class="tile h-violet">${SV('<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8l5.5-.8z"/>')}</span><div class="grow"><div class="eyebrow">COACH · ${esc(SEASON_LABEL[currentSeason()].toUpperCase())}</div><p>${esc(coachFocus(main))}</p><p class="muted small">${esc(seasonNote())}</p></div></div>${weekVolumeLine(main)}</div>`;
    // Event board
    html += `<h4 class="section row between"><span>${evs.length === 1 ? "Your marks" : "Your events"}</span>${currentSeason() === "outdoor" ? `<button class="btn ghost sm" data-act="meet-edit">+ Log meet</button>` : ""}</h4><div class="ev-board">${evs.map(e => {
      const st = eventStats(e.key);
      return `<button class="card ev-card" data-act="event" data-ev="${e.key}"><div class="row between"><b>${e.name}</b>${sparkline(st.series.map(p => p.value))}</div>
        <div class="ev-nums"><div><span>PR</span><b>${st.pr ? fmtMark(st.pr.mark) : "—"}</b></div><div><span>SB</span><b>${st.sb ? fmtMark(st.sb.mark) : "—"}</b></div><div><span>Last</span><b>${st.last ? fmtMark(st.last.value) : "—"}</b></div></div>
        <small class="muted">${S.settings.markUnit} · ${implFor(e.key)}${st.compPr ? ` · meet best ${fmtMark(st.compPr.mark)}` : ""}</small></button>`;
    }).join("")}</div>`;
    const upcoming = (S.meets || []).filter(m => m.date >= d && !(m.attempts || []).some(a => num(a.mark) || a.foul)).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (upcoming) html += `<button class="card meet-next" data-act="meet-edit" data-id="${upcoming.id}"><div><div class="eyebrow">NEXT MEET · ${daysBetween(d, upcoming.date) === 0 ? "TODAY" : `IN ${daysBetween(d, upcoming.date)} DAYS`}</div><b>${esc(upcoming.name)}</b><div class="muted small">${fmtDate(upcoming.date)} · ${esc(evByKey(upcoming.event)?.name || "")}</div></div><span class="chev">›</span></button>`;
    html += miniCalendar(R.homeMonth || d.slice(0, 7));
    const recent = S.sessions.filter(s => s.type === "throws" && s.date !== d).slice(0, 3);
    if (recent.length) html += `<h4 class="section">Recent practices</h4>${recent.map(sessionCard).join("")}`;
    const meets = (S.meets || []).filter(m => (m.attempts || []).some(a => num(a.mark) || a.foul)).slice(0, 3);
    if (meets.length) html += `<h4 class="section">Recent meets</h4>${meets.map(meetCard).join("")}`;
    html += `<div class="row gap mt"><button class="btn ghost grow" data-act="guide-pick">Warm-ups</button><button class="btn ghost grow" data-act="tab" data-tab="lifts">Lifts</button></div>`;
    if (!S.lastBackup || daysBetween(S.lastBackup, d) > 14) html += `<button class="card subtle" data-act="export"><div><b>Back up your data</b><p class="muted small">${S.lastBackup ? `Last backup ${fmtDate(S.lastBackup)}` : "You haven't made a backup yet"}. Tap to save a file.</p></div><span class="chev">›</span></button>`;
    v.innerHTML = html;
  }
  function weekVolumeLine(ev) {
    const ws = weekStart(today()), thisWk = throwSessions(ev).filter(s => s.date >= ws).reduce((a, s) => a + completedSets(s), 0);
    const prev = [1, 2, 3, 4].map(i => throwSessions(ev).filter(s => s.date >= addDays(ws, -7 * i) && s.date < addDays(ws, -7 * (i - 1))).reduce((a, s) => a + completedSets(s), 0));
    const a = avg(prev.filter(Boolean));
    return `<div class="vol-line"><span>This week</span><b>${thisWk} throws</b>${a ? `<span class="muted">4-week avg ${Math.round(a)}</span>` : ""}</div>`;
  }
  function throwDayNotes(date, w) {
    const out = [], heavy = heavyLiftBefore(date), lift = scheduledFor(date), main = /main/i.test(w.name) || w.blocks.reduce((a, b) => a + ((b.kind || blockKind(b.name)) === "full" ? b.max : 0), 0) >= 25;
    if (heavy === "logged" && main) out.push(`Heavy lift ${heavy === "logged" ? "logged" : "planned"} yesterday. Expect to feel a bit flat: cap full throws around 30 and stop when marks fade.`);
    if (lift && lift.type === "lift") out.push("Lift day too: throw first while you're fresh, then lift.");
    return out;
  }
  const evHue = k => ({ discus: "violet", shot: "orange", hammer: "teal", weight: "pink" })[k] || "blue";
  function meetCard(m) {
    const marks = (m.attempts || []).filter(a => !a.foul && num(a.mark)).map(a => num(a.mark));
    return `<button class="card session-card" data-act="meet-edit" data-id="${m.id}"><span class="tile h-amber">${SV('<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>')}</span><div class="grow"><b>${esc(m.name || "Meet")}</b><div class="muted small">${fmtDate(m.date)} · ${esc(evByKey(m.event)?.name || "")}</div><div class="meta">${marks.length ? `<span>Best ${fmtMark(Math.max(...marks))} ${esc(m.markUnit || S.settings.markUnit)}</span>` : "<span>Upcoming</span>"}${m.place ? `<span>Place ${esc(m.place)}</span>` : ""}</div></div><span class="chev">›</span></button>`;
  }

  /* ---------- THROWS: start a practice ---------- */
  function openPracticeStart(ev) {
    const e = evByKey(ev);
    const templates = allWorkouts().filter(w => w.type === "throws" && eventOf(w.implement || w.name) === ev);
    openSheet(`<div class="eyebrow">${e.name.toUpperCase()} · ${esc(implFor(ev))}</div><h3>Start ${e.name.toLowerCase()} practice</h3>
      <div class="list">
        <button class="li" data-act="practice-quick" data-ev="${ev}" data-kind="quick"><div><b>Quick session</b><div class="muted small">Standing throws, then full throws</div></div><span class="add">▶</span></button>
        <button class="li" data-act="practice-quick" data-ev="${ev}" data-kind="full"><div><b>Full throws only</b><div class="muted small">One block, log every throw</div></div><span class="add">▶</span></button>
        ${templates.map(w => `<button class="li" data-act="start" data-id="${w.id}"><div><b>${esc(w.name)}</b><div class="muted small">${w.blocks.length} blocks · ${w.duration || 60} min</div></div><span class="add">▶</span></button>`).join("")}
      </div>
      <p class="muted small mt">Implement weight and event list are in Settings.</p>`);
  }
  function quickPractice(ev, kind) {
    const e = evByKey(ev);
    const blocks = kind === "full" ? [{ name: "Full throws", implement: e.name, min: 6, max: 12, cue: cueOfDay(ev) }]
      : [{ name: "Standing throws", implement: e.name, min: 4, max: 8, cue: "Build from 70% to 90%." }, { name: "Full throws", implement: e.name, min: 6, max: 10, cue: cueOfDay(ev) }];
    startTemp({ id: "", name: `${e.name} practice`, type: "throws", implement: e.name, blocks });
  }
  function startTemp(w) {
    if (S.draft && !confirm(`You have "${S.draft.name}" in progress. Replace it?`)) return;
    S.draft = buildSession(w); R.exIdx = 0; R.scrollTop0 = true; save(true); closeSheet(); openSession();
  }

  /* ---------- THROWS: practice screen ---------- */
  const QUAL = ["", "smooth", "ok", "forced"], QUAL_LABEL = { "": "Feel", smooth: "Smooth", ok: "OK", forced: "Forced" };
  function renderThrowBlocks(s) {
    const unit = s.markUnit, ev = sessionEvent(s), st = ev ? eventStats(ev) : null;
    const allClean = s.blocks.flatMap(b => blockMarks(b, s)), fullClean = s.blocks.filter(b => (b.kind || blockKind(b.name)) === "full").flatMap(b => blockMarks(b, s));
    const tips = liveTips(s);
    let html = `<div class="card throw-stats"><div class="ts"><span>Throws</span><b>${completedSets(s)}</b></div><div class="ts"><span>Best</span><b>${allClean.length ? fmtMark(Math.max(...allClean)) : "—"}</b></div><div class="ts"><span>Avg full</span><b>${fullClean.length ? fmtMark(avg(fullClean)) : "—"}</b></div><div class="ts"><span>PR</span><b>${st?.pr ? fmtMark(st.pr.mark) : "—"}</b></div></div>
      ${tips.map(t => `<div class="tip-card ${t.tone}"><b>Coach</b> ${esc(t.text)}</div>`).join("")}`;
    html += s.blocks.map(b => {
      const kind = b.kind || blockKind(b.name), marks = blockMarks(b, s);
      return `<article class="ex" data-block="${b.id}"><div class="ex-head"><div><b>${esc(b.name)}</b><div class="meta"><span>${KIND_LABEL[kind]}</span><button class="meta-btn" data-act="block-weight" data-block="${b.id}">${esc(b.weight || implFor(eventOf(b.implement)) || "Implement")}</button><span>${b.attempts.filter(a => a.done).length}/${b.min}–${b.max}</span>${marks.length ? `<span class="best">Best ${fmtMark(Math.max(...marks))}</span>` : ""}</div></div><button class="icon-btn" data-act="block-menu" data-block="${b.id}" aria-label="Block options">⋯</button></div>
        ${b.cue ? `<p class="cue">${esc(b.cue)}</p>` : ""}
        <div class="throws">${b.attempts.map((a, i) => `<div class="set ${a.done ? "done" : ""} ${a.foul ? "foul-row" : ""}" data-att="${a.id}"><span class="sn">${i + 1}</span><input type="number" inputmode="decimal" step="any" enterkeyhint="next" data-af="mark" value="${esc(a.mark)}" placeholder="${esc(unit)}"><button class="qual ${a.q || ""}" data-act="qual" data-block="${b.id}" data-att="${a.id}">${QUAL_LABEL[a.q || ""]}</button><button class="foul ${a.foul ? "on" : ""}" data-act="foul" data-block="${b.id}" data-att="${a.id}">F</button><button class="check ${a.done ? "on" : ""}" data-act="att-done" data-block="${b.id}" data-att="${a.id}" aria-label="Log throw">✓</button></div>`).join("")}</div>
        <div class="row gap-s ex-foot"><button class="btn ghost sm" data-act="add-att" data-block="${b.id}">+ Throw</button><button class="btn ghost sm" data-act="rm-att" data-block="${b.id}">− Throw</button></div></article>`;
    }).join("");
    return html;
  }
  // Logging a throw from the keyboard: Enter logs it and moves to the next box, adding one if needed.
  function logAttemptFromInput(inp) {
    const row = inp.closest("[data-att]"), blockEl = inp.closest("[data-block]"); if (!row || !blockEl) return;
    const b = findBlock(blockEl.dataset.block), a = b?.attempts.find(q => q.id === row.dataset.att); if (!a) return;
    a.mark = inp.value; if (!num(a.mark) && !a.foul) return;
    a.done = true; buzz(20);
    let idx = b.attempts.indexOf(a);
    if (idx === b.attempts.length - 1 && b.attempts.length < Math.max(b.max, 12)) b.attempts.push({ id: uid(), mark: "", foul: false, done: false });
    save(); renderSession();
    const next = b.attempts[idx + 1];
    if (next) setTimeout(() => { const el = $(`[data-att="${next.id}"] [data-af="mark"]`); el?.focus(); }, 30);
  }

  /* ---------- THROWS: event page ---------- */
  function openEvent(ev) {
    const e = evByKey(ev), st = eventStats(ev), unit = S.settings.markUnit;
    const sess = throwSessions(ev).slice(0, 12), meets = (S.meets || []).filter(m => m.event === ev).slice(0, 8);
    openSheet(`<div class="hist-head"><h3>${e.name}</h3>${st.pr ? `<span class="max-badge">PR ${fmtMark(st.pr.mark)} ${unit}</span>` : ""}</div>
      <div class="ev-nums big"><div><span>Season best</span><b>${st.sb ? fmtMark(st.sb.mark) : "—"}</b></div><div><span>Meet best</span><b>${st.compPr ? fmtMark(st.compPr.mark) : "—"}</b></div><div><span>Standing PR</span><b>${st.standPr ? fmtMark(st.standPr.mark) : "—"}</b></div></div>
      ${st.ratio ? `<p class="muted small">Full throws go ${Math.round((st.ratio - 1) * 100)}% farther than standing (typical: ${Math.round((e.ratio[0] - 1) * 100)}–${Math.round((e.ratio[1] - 1) * 100)}%).</p>` : ""}
      ${Object.keys(st.byWeight).length ? `<p class="muted small">Other discs: ${Object.entries(st.byWeight).map(([w, m]) => `${esc(w)} best ${fmtMark(m.mark)}`).join(" · ")}</p>` : ""}
      <h4 class="section">Best full throw per session (${esc(implFor(ev))})</h4><div class="card flat">${markChart(st.series, unit)}</div>
      <div class="card coach"><div class="eyebrow">COACH</div><p>${esc(coachFocus(ev))}</p></div>
      <h4 class="section">Practices</h4>${sess.length ? sess.map(sessionCard).join("") : `<p class="muted small">None logged yet.</p>`}
      <h4 class="section row between"><span>Meets</span><button class="btn ghost sm" data-act="meet-edit" data-ev="${ev}">+ Log meet</button></h4>${meets.length ? meets.map(meetCard).join("") : `<p class="muted small">No meets logged.</p>`}
      <div class="stack mt"><button class="btn primary" data-act="practice-start" data-ev="${ev}">${ICONS.play}Start ${e.name.toLowerCase()} practice</button></div>`);
  }
  // Line of practice bests, with meet marks drawn as larger diamonds so they read without color.
  function markChart(points, unit) {
    if (points.length < 2) return `<p class="muted small">Log a couple of practices to see your trend.</p>`;
    const W = 320, H = 150, P = 30, vals = points.map(p => p.value), mn = Math.min(...vals) * .97, mx = Math.max(...vals) * 1.02;
    const x = i => P + i / (points.length - 1) * (W - P - 8), y = v => 8 + (1 - (v - mn) / (mx - mn || 1)) * (H - 16);
    const prac = points.map((p, i) => ({ ...p, i })).filter(p => !p.comp);
    const d = prac.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    const ticks = [mn, (mn + mx) / 2, mx];
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H + 18}" class="chart" role="img" aria-label="Best throw over time">
      ${ticks.map(t => `<line x1="${P}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P - 4}" y="${y(t) + 4}" text-anchor="end">${fmtMark(t)}</text>`).join("")}
      <path d="${d}" class="line"/>
      ${points.map((p, i) => `<g class="pt" data-tip="${p.comp ? "Meet" : "Practice"} ${fmtDate(p.date, { month: "short", day: "numeric", year: "2-digit" })}: ${fmtMark(p.value)} ${unit}"><circle cx="${x(i)}" cy="${y(p.value)}" r="12" fill="transparent"/>${p.comp ? `<rect x="${x(i) - 5}" y="${y(p.value) - 5}" width="10" height="10" transform="rotate(45 ${x(i)} ${y(p.value)})" class="meetm"/>` : `<circle cx="${x(i)}" cy="${y(p.value)}" r="4" class="dotm"/>`}</g>`).join("")}
      <text x="${P}" y="${H + 14}">${fmtDate(points[0].date, { month: "short", day: "numeric" })}</text><text x="${W}" y="${H + 14}" text-anchor="end">${fmtDate(points.at(-1).date, { month: "short", day: "numeric" })}</text>
    </svg><div class="tip" hidden></div></div>${points.some(p => p.comp) ? `<div class="legend"><span><i class="dot lift"></i>Practice best</span><span><i class="dia"></i>Meet</span></div>` : ""}`;
  }

  /* ---------- THROWS: meets ---------- */
  function openMeet(id, ev) {
    const m = (S.meets || []).find(x => x.id === id) || { id: uid(), isNew: true, name: "", date: today(), event: ev || S.settings.mainEvent || "discus", weight: "", markUnit: S.settings.markUnit, attempts: [], place: "", notes: "" };
    const att = Array.from({ length: 6 }, (_, i) => m.attempts[i] || { mark: "", foul: false });
    openSheet(`<h3>${m.isNew ? "Log a meet" : esc(m.name || "Meet")}</h3>
      <label>Meet name<input id="mName" value="${esc(m.name)}" placeholder="Conference Indoor Championships"></label>
      <div class="grid3"><label>Date<input type="date" id="mDate" value="${esc(m.date)}"></label><label>Event<select id="mEvent">${EVENTS.map(e => `<option value="${e.key}" ${m.event === e.key ? "selected" : ""}>${e.name}</option>`).join("")}</select></label><label>Implement<input id="mWeight" value="${esc(m.weight || implFor(m.event))}"></label></div>
      <p class="muted small">Leave attempts blank for an upcoming meet. Type F for a foul.</p>
      <div class="attempts6">${att.map((a, i) => `<label>${i + 1}<input id="mA${i}" inputmode="decimal" value="${a.foul ? "F" : esc(a.mark)}" placeholder="${esc(m.markUnit)}"></label>`).join("")}</div>
      <div class="grid3"><label>Place<input id="mPlace" value="${esc(m.place)}" placeholder="3"></label></div>
      <label>Notes<input id="mNotes" value="${esc(m.notes)}" placeholder="Wind, ring, how it felt"></label>
      <div class="row gap mt"><button class="btn primary grow" data-act="meet-save" data-id="${m.id}">Save meet</button>${m.isNew ? "" : `<button class="btn ghost danger" data-act="meet-del" data-id="${m.id}">Delete</button>`}</div>`);
  }
  function saveMeet(id) {
    S.meets = S.meets || [];
    const prevBest = eventStats($("#mEvent").value).pr;
    const m = { id, name: $("#mName").value.trim() || "Meet", date: $("#mDate").value || today(), event: $("#mEvent").value, weight: $("#mWeight").value.trim(), markUnit: S.settings.markUnit, place: $("#mPlace").value.trim(), notes: $("#mNotes").value.trim(),
      attempts: Array.from({ length: 6 }, (_, i) => { const v = $("#mA" + i).value.trim(); return /^[fx]$/i.test(v) ? { mark: "", foul: true } : { mark: v, foul: false }; }).filter(a => a.foul || num(a.mark)) };
    const i = S.meets.findIndex(x => x.id === id); if (i >= 0) S.meets[i] = m; else S.meets.push(m);
    S.meets.sort((a, b) => b.date.localeCompare(a.date));
    save(); closeSheet(); render();
    const best = Math.max(0, ...m.attempts.filter(a => !a.foul).map(a => num(a.mark)));
    if (best && (!prevBest || best > prevBest.mark)) { toast(`🏆 New ${evByKey(m.event).name} PR: ${fmtMark(best)} ${m.markUnit}!`, 4000); buzz([40, 60, 40]); }
    else toast("Meet saved.");
  }

  /* ---------- SI JOINT REHAB ---------- */
  // Conservative, commonly used SI / low-back progressions. Editable so they can match what the AT or PT prescribes.
  const REHAB_DEFAULT = {
    1: [
      ["90/90 breathing", "2 × 5 breaths", "On your back, feet on a wall or chair. Slow breath out, ribs down."],
      ["Pelvic tilts", "2 × 10", "Small, pain-free rocks of the pelvis."],
      ["Abdominal brace", "10 × 10 s", "Gently tighten your stomach like bracing for a poke. Keep breathing."],
      ["Glute bridge hold (short range)", "2 × 8 × 5 s", "Lift only as high as stays pain-free. Squeeze your glutes, not your back."],
      ["Clamshells", "2 × 12 each", "Keep your pelvis still. Slow on the way down."],
      ["Bird dog", "2 × 6 each, 5 s hold", "Reach long, keep your hips level. Don't arch."],
      ["Side-lying hip abduction", "2 × 10 each", "Toes slightly down, leg slightly behind you."],
      ["Easy walk", "10–20 min", "Flat ground, comfortable pace."]
    ],
    2: [
      ["Dead bug", "3 × 8 each", "Low back stays gently down. Exhale as the arm and leg reach."],
      ["Glute bridge", "3 × 12", "Full range if pain-free. Pause at the top."],
      ["Side plank (knees)", "3 × 20 s each", "Straight line from knees to head."],
      ["Bird dog with reach", "3 × 8 each", "Slow and level. Add a 3 s hold."],
      ["Pallof press", "3 × 10 each", "Resist rotation. Hips square."],
      ["Banded lateral walk", "3 × 10 steps each way", "Small steps, stay tall, toes forward."],
      ["Single-leg bridge", "2 × 8 each", "Only if two-leg bridges are pain-free."],
      ["Hip hinge with dowel", "2 × 10", "Dowel touches head, upper back and tailbone the whole time."],
      ["45° back extension (bodyweight)", "2 × 10", "Neutral spine, rise only to a straight line (no arching past it), squeeze glutes at the top. Pain 3/10 or less during, and no worse next morning; otherwise cut range or load."],
      ["Reverse hyper (very light)", "2 × 10", "Controlled up and down, legs stop at parallel, no swinging. Pain 3/10 or less during, and no worse next morning; otherwise cut range or load."]
    ],
    3: [
      ["Side plank", "3 × 30 s each", "Full plank from the feet."],
      ["Suitcase carry", "3 × 30 yd each", "Stand tall, don't lean toward the weight."],
      ["Half-kneeling cable chop", "3 × 8 each", "Rotate through the upper back, pelvis stays still."],
      ["Single-leg RDL (light)", "3 × 8 each", "Hips level, slow lowering."],
      ["Goblet box squat", "3 × 8", "Pain-free depth only. Box sets the range."],
      ["Med ball rotational throw (light)", "3 × 5 each", "Smooth, about 50–70% effort. Stop if the SI joint talks."],
      ["Hip airplane", "2 × 5 each", "Hold something for balance. Slow rotation over the standing hip."],
      ["45° back extension (light load)", "3 × 10", "Hold a light plate. Straight line at the top, glute squeeze, no hyperextension. Pain 3/10 or less during, and no worse next morning; otherwise cut range or load."],
      ["Reverse hyper", "3 × 12", "Add load slowly. Controlled both ways, stop at parallel. Pain 3/10 or less during, and no worse next morning; otherwise cut range or load."]
    ]
  };
  const STAGE_INFO = {
    1: { name: "Calm it down", goal: "Settle the joint and wake up your core and glutes without irritation." },
    2: { name: "Build stability", goal: "More core and hip strength, still no pain during or after." },
    3: { name: "Load & rotate", goal: "Strength under load and controlled rotation, getting you ready for full throwing." }
  };
  const rehabDefaults = () => ({ active: true, stage: 1, startedAt: today(), exercises: Object.fromEntries(Object.entries(REHAB_DEFAULT).map(([k, list]) => [k, list.map(([name, dose, cue]) => ({ id: uid(), name, dose, cue }))])), log: {}, pain: {}, flags: {} });
  const RH = () => (S.rehab = S.rehab || rehabDefaults());
  function painOn(date) { return RH().pain[date] || null; }
  function recentPain(days) { const out = []; for (let i = days - 1; i >= 0; i--) { const d = addDays(today(), -i), p = painOn(d); out.push({ date: d, v: p ? num(p.rest) : null, flare: p?.flare, red: p?.red }); } return out; }
  function stageSessions(stage) { return Object.values(RH().log).filter(l => l.stage === stage && l.completed).length; }
  // Rules: advance when sessions + calm pain allow; hold on moderate pain or a flare; step back on high pain or repeated flares.
  function rehabStatus() {
    const r = RH(), p = painOn(today()), last = recentPain(7).filter(x => x.v != null), lastN = n => last.slice(-n);
    if (p?.red) return { tone: "bad", key: "red", text: "Pain down your leg, numbness or weakness: stop the rehab and throwing today and contact your athletic trainer or doctor." };
    if (p && num(p.rest) >= 7) return { tone: "bad", key: "stop", text: "Pain is high (7+). Rest, gentle walking only, and check in with your athletic trainer." };
    const flares = recentPain(3).filter(x => x.flare).length;
    if ((p && num(p.rest) >= 6) || flares >= 2) return { tone: "warn", key: "back", text: r.stage > 1 ? `Pain is up${flares >= 2 ? " with repeated flare-ups" : ""}. Drop back to stage ${r.stage - 1} for a few days.` : "Pain is up. Do only the breathing, bracing and walking today." };
    if ((p && num(p.rest) >= 4) || recentPain(2).some(x => x.flare)) return { tone: "warn", key: "hold", text: `Hold at stage ${r.stage}. Keep every rep pain-free; skip anything that hurts.` };
    if (r.stage === 1 && stageSessions(1) >= 3 && lastN(3).length === 3 && lastN(3).every(x => x.v <= 3 && !x.flare)) return { tone: "good", key: "up", text: "3+ sessions and pain 3 or less for 3 days. You can move to stage 2." };
    if (r.stage === 2 && stageSessions(2) >= 5 && lastN(5).length === 5 && lastN(5).every(x => x.v <= 2 && !x.flare)) return { tone: "good", key: "up", text: "5+ sessions and pain 2 or less for 5 days. You can move to stage 3." };
    if (r.stage === 3 && stageSessions(3) >= 6 && lastN(5).length === 5 && lastN(5).every(x => x.v <= 1)) return { tone: "good", key: "done", text: "Stage 3 is going well. Ask your AT about clearing full lifts and full-effort throwing." };
    return { tone: "info", key: "go", text: p ? `Stage ${r.stage}: keep going. Everything should stay pain-free (0–2 out of 10 is OK).` : "Do your pain check-in first. It decides whether you progress or hold." };
  }
  // How today's SI pain should change discus work.
  function throwPainAdvice() {
    if (!S.rehab?.active) return null;
    const p = painOn(today()); if (!p) return null;
    const v = num(p.rest);
    if (p.red || v >= 7) return { tone: "bad", cap: 0, text: "No throwing today. SI pain is too high, so rest it and check in with your AT." };
    if (v >= 5) return { tone: "warn", cap: 0, text: `SI pain ${v}/10: drills and standing throws only at easy effort, no full throws.` };
    if (v >= 3 || p.flare) return { tone: "warn", cap: 15, text: `SI pain ${v}/10${p.flare ? " and a flare yesterday" : ""}: cap full throws around 15 at 80% effort. Stop if it sharpens.` };
    return { tone: "good", cap: null, text: `SI pain ${v}/10: OK to throw as planned. Stop if pain goes above 3.` };
  }
  const siFlag = name => (S.rehab?.flags || {})[keyOf(name)] || null;

  function rehabCard() {
    if (!S.rehab) { RH(); save(); }
    if (!S.rehab?.active) return `<button class="card subtle" data-act="rehab-open"><div><b>SI joint rehab</b><p class="muted small">Set up a staged rehab plan for winter break.</p></div><span class="chev">›</span></button>`;
    const r = RH(), st = rehabStatus(), done = RH().log[today()]?.completed, p = painOn(today());
    return `<button class="card rehab-card ${st.tone}" data-act="rehab-open"><span class="tile h-green">${ICONS.recovery}</span><div class="grow"><div class="eyebrow">SI REHAB · STAGE ${r.stage} · ${STAGE_INFO[r.stage].name.toUpperCase()}</div><b>${done ? "✓ Today's rehab done" : "Today's rehab: " + r.exercises[r.stage].length + " exercises"}</b><div class="muted small">${p ? `Pain ${num(p.rest)}/10 · ` : ""}${esc(st.text)}</div></div><span class="chev">›</span></button>`;
  }

  function renderRehab(v) {
    const r = RH(), st = rehabStatus(), p = painOn(today()), log = r.log[today()] || { done: [], stage: r.stage };
    setTop("WINTER BREAK", "SI joint rehab");
    const pain = recentPain(14);
    const list = r.exercises[r.stage] || [];
    v.innerHTML = `<button class="btn ghost sm mb" data-act="tab" data-tab="throws">‹ Back to discus</button>
      <div class="disclaimer">This plan is general guidance, not medical advice. It doesn't replace your athletic trainer or PT. Edit the exercises to match what they give you, and stop anything that causes sharp or worsening pain.</div>
      <div class="card"><div class="row between"><b>Pain check-in</b><span class="muted small">${p ? "Saved today" : "Not done yet"}</span></div>
        <p class="muted small">SI / low-back pain right now, 0 = none, 10 = worst.</p>
        <div class="pain-scale">${Array.from({ length: 11 }, (_, i) => `<button class="${p && num(p.rest) === i ? "on" : ""} p${i}" data-act="pain-set" data-v="${i}">${i}</button>`).join("")}</div>
        <label class="toggle"><input type="checkbox" id="pFlare" ${p?.flare ? "checked" : ""}> It flared up after training or rehab yesterday</label>
        <label class="toggle"><input type="checkbox" id="pRed" ${p?.red ? "checked" : ""}> Pain down my leg, numbness, tingling or weakness</label>
        ${pain.some(x => x.v != null) ? `<div class="pain-trend">${pain.map(x => `<i class="${x.v == null ? "none" : x.v >= 6 ? "hi" : x.v >= 3 ? "mid" : "lo"}" style="height:${x.v == null ? 4 : 6 + x.v * 5}px" title="${fmtDate(x.date)}: ${x.v ?? "no check-in"}"></i>`).join("")}</div><div class="muted small center">Last 14 days</div>` : ""}
      </div>
      <div class="tip-card ${st.tone === "bad" ? "warn bad" : st.tone}"><b>Rehab coach</b> ${esc(st.text)}</div>
      ${st.key === "up" ? `<button class="btn primary full mb" data-act="rehab-stage" data-n="1">Move to stage ${r.stage + 1}</button>` : ""}
      ${st.key === "back" && r.stage > 1 ? `<button class="btn ghost full mb" data-act="rehab-stage" data-n="-1">Drop back to stage ${r.stage - 1}</button>` : ""}
      <div class="stages">${[1, 2, 3].map(n => `<button class="stage ${n === r.stage ? "on" : n < r.stage ? "past" : ""}" data-act="rehab-goto" data-n="${n}"><b>${n}</b><span>${STAGE_INFO[n].name}</span></button>`).join("")}</div>
      <p class="muted small">${esc(STAGE_INFO[r.stage].goal)} ${stageSessions(r.stage)} session${stageSessions(r.stage) === 1 ? "" : "s"} done at this stage.</p>
      <h4 class="section row between"><span>Today's session</span><button class="btn ghost sm" data-act="rehab-edit">Edit exercises</button></h4>
      <div class="card list">${list.map(x => `<button class="li rehab-ex ${log.done.includes(x.id) ? "done" : ""}" data-act="rehab-check" data-id="${x.id}"><span class="rcheck">${log.done.includes(x.id) ? "✓" : ""}</span><div class="grow"><b>${esc(x.name)}</b><div class="muted small">${esc(x.dose)}${x.cue ? ` · ${esc(x.cue)}` : ""}</div></div></button>`).join("")}</div>
      <button class="btn ${log.completed ? "ghost" : "primary"} full" data-act="rehab-complete">${log.completed ? "✓ Session logged (tap to undo)" : "Log today's rehab session"}</button>
      <h4 class="section row between"><span>Lifts that irritate it</span><button class="btn ghost sm" data-act="si-flag-add">+ Add lift</button></h4>
      <p class="muted small">Flagged lifts show a limited-range reminder whenever they come up in a workout.</p>
      ${Object.keys(r.flags).length ? `<div class="card list">${Object.entries(r.flags).map(([k, f]) => `<button class="li" data-act="si-flag-edit" data-name="${esc(f.name)}"><div><b>⚠ ${esc(f.name)}</b><div class="muted small">${esc(f.note || "Limited range of motion")}</div></div><span class="chev">›</span></button>`).join("")}</div>` : `<p class="muted small">None yet. You can also flag a lift from its ⋯ menu during a workout.</p>`}
      <h4 class="section">How throwing adjusts to pain</h4>
      <div class="card"><p class="small">0–2: throw as planned · 3–4 (or a flare): about 15 full throws at 80% · 5–6: drills and standing throws only · 7+ or leg symptoms: no throwing.</p>${throwPainAdvice() ? `<div class="tip-card ${throwPainAdvice().tone === "bad" ? "warn" : throwPainAdvice().tone}"><b>Today</b> ${esc(throwPainAdvice().text)}</div>` : ""}</div>
      <button class="btn ghost danger full mt" data-act="rehab-toggle">${r.active ? "Turn off rehab" : "Turn on rehab"}</button>`;
  }
  function savePain(v) {
    const r = RH();
    r.pain[today()] = { rest: v, flare: $("#pFlare")?.checked || false, red: $("#pRed")?.checked || false };
    save(); render();
    const st = rehabStatus(); if (st.tone === "bad") toast(st.text, 5000);
  }
  function openRehabEditor() {
    const r = RH(), stage = R.rehabEditStage || r.stage, list = r.exercises[stage];
    openSheet(`<h3>Edit rehab exercises</h3><div class="tabs">${[1, 2, 3].map(n => `<button class="${n === stage ? "on" : ""}" data-act="rehab-edit-stage" data-n="${n}">Stage ${n}</button>`).join("")}</div>
      <p class="muted small">Match these to what your AT or PT prescribed.</p>
      <div id="rehabRows">${list.map((x, i) => `<div class="ed-row"><div class="row between"><b>${i + 1}.</b><span class="row gap-s"><button class="icon-sm" data-act="rehab-ex-move" data-i="${i}" data-n="-1">↑</button><button class="icon-sm" data-act="rehab-ex-move" data-i="${i}" data-n="1">↓</button><button class="icon-sm" data-act="rehab-ex-del" data-i="${i}">✕</button></span></div>
        <label>Exercise<input data-rx="name" data-i="${i}" value="${esc(x.name)}"></label><div class="grid3"><label style="grid-column: span 3">Sets / reps / time<input data-rx="dose" data-i="${i}" value="${esc(x.dose)}"></label></div><label>Cue<input data-rx="cue" data-i="${i}" value="${esc(x.cue || "")}"></label></div>`).join("")}</div>
      <button class="btn ghost full" data-act="rehab-ex-add">+ Add exercise</button>
      <div class="row gap mt"><button class="btn primary grow" data-act="rehab-edit-save">Save</button><button class="btn ghost" data-act="rehab-reset-stage">Reset stage ${stage}</button></div>`);
  }
  function syncRehabEditor() {
    const r = RH(), stage = R.rehabEditStage || r.stage;
    $$("[data-rx]").forEach(inp => { const x = r.exercises[stage][num(inp.dataset.i)]; if (x) x[inp.dataset.rx] = inp.value; });
  }
  function openSiFlag(name) {
    const f = siFlag(name) || { name: name || "", note: "" };
    openSheet(`<h3>${name ? "⚠ " + esc(f.name) : "Flag a lift"}</h3><p class="muted small">For lifts that irritate your SI joint. You'll see this reminder whenever the lift comes up.</p>
      ${name ? "" : `<label>Lift<input id="siName" list="siLifts" placeholder="Back Squat"><datalist id="siLifts">${exerciseList().filter(e => !/Throws|Mobility/.test(e.category)).map(e => `<option value="${esc(e.name)}">`).join("")}</datalist></label>`}
      <label>Limit / note<input id="siNote" value="${esc(f.note || "")}" placeholder="Box squat to parallel only, no pain"></label>
      <div class="row gap mt"><button class="btn primary grow" data-act="si-flag-save" data-name="${esc(name || "")}">Save</button>${siFlag(name) ? `<button class="btn ghost danger" data-act="si-flag-del" data-name="${esc(name)}">Remove flag</button>` : ""}</div>`);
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
      ? s.blocks.map(b => `<div class="detail"><b>${esc(b.name)}</b>${b.weight ? ` <span class="muted small">· ${esc(b.weight)}</span>` : ""}<div class="muted small">${b.attempts.filter(a => a.done).map((a, i) => `${i + 1}. ${a.foul ? "foul" : esc(a.mark || "✓")}${a.q ? ` (${a.q})` : ""}`).join(" · ") || "—"}</div></div>`).join("")
      : s.exercises.map(x => `<div class="detail"><b>${x.label ? `<i class="lbl">${esc(x.label)}</i>` : ""}${esc(x.name)}</b><div class="muted small">${x.sets.filter(t => t.done).map(t => `${t.type === "warmup" ? "W " : ""}${t.w ? `${t.w}×` : ""}${esc(t.r)}${t.effort && t.effort !== "good" ? ` (${t.effort})` : ""}`).join(" · ") || "—"}</div></div>`).join("");
    openSheet(`<div class="eyebrow">${fmtDate(s.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase()}</div><h3>${esc(s.name)}</h3>
      <div class="stats"><div><b>${completedSets(s)}</b><span>${s.type === "throws" ? "Throws" : "Sets"}</span></div>${s.type === "lift" ? `<div><b>${fmtNum(volume(s))}</b><span>${U()}</span></div>` : `<div><b>${bestMark(s) || "—"}</b><span>Best</span></div>`}<div><b>${s.duration ? fmtDur(s.duration) : "—"}</b><span>Time</span></div></div>
      ${(s.prs || []).length ? `<p class="goodtxt">🏆 ${s.prs.map(p => `${esc(p.name)} ${s.type === "throws" ? fmtMark(p.to) : fmtNum(p.to)}`).join(", ")}</p>` : ""}
      ${s.type === "throws" ? `<div class="insights">${practiceInsights(s).map(t => `<p>• ${esc(t)}</p>`).join("")}</div>` : ""}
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
      <div class="grid3"><label>Throw marks<select id="stMark"><option value="ft" ${st.markUnit === "ft" ? "selected" : ""}>feet</option><option value="m" ${st.markUnit === "m" ? "selected" : ""}>meters</option></select></label><label>Theme<select id="stTheme">${[["dark", "Dark"], ["light", "Light"], ["bears", "Bears"], ["valpo", "Valpo"]].map(([v, l]) => `<option value="${v}" ${st.theme === v ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>Block length<select id="stBlock">${[3, 4].map(n => `<option ${S.block.length === n ? "selected" : ""} value="${n}">${n} weeks</option>`).join("")}</select></label></div>
      <h4 class="section">Discus</h4>
      <div class="grid3"><label>Season<select id="stSeason">${[["auto", `Auto (${SEASON_LABEL[(() => { const m = pd(today()).getMonth() + 1; return m === 12 || m <= 2 ? "indoor" : m <= 6 ? "outdoor" : "offseason"; })()]})`], ["indoor", "Indoor"], ["outdoor", "Outdoor"], ["offseason", "Off-season"]].map(([v, l]) => `<option value="${v}" ${(st.season || "auto") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>Competition disc<input id="stImpl" value="${esc((st.implements || {}).discus || "2 kg")}"></label><label>Season start<input type="date" id="stSeasonStart" value="${esc(st.seasonStart || "")}"></label></div>
      <p class="muted small">Heavy and light discs in your plans are a quarter kilo either side of the competition disc. Leave season start blank to use the default dates.</p>
      <h4 class="section">Lifting</h4>
      <label class="toggle"><input type="checkbox" id="stAuto" ${st.autoMax ? "checked" : ""}> Raise my maxes automatically when I beat them</label>
      <label class="toggle"><input type="checkbox" id="stWarm" ${st.warmupSets ? "checked" : ""}> Add warm-up sets before main barbell lifts</label>
      <label class="toggle"><input type="checkbox" id="stPer" ${st.periodize ? "checked" : ""}> Wave loads across a training block</label>
      <button class="btn primary full mt" data-act="save-settings">Save settings</button>
      <h4 class="section">Your data</h4>
      <p class="muted small">Everything is stored on this device. ${S.sessions.length} sessions, ${Object.keys(S.maxes).length} maxes.${S.migratedFrom ? " Imported from your old LiftLog." : ""}</p>
      <div class="stack"><button class="btn ghost" data-act="export">Export backup (.json)</button><button class="btn ghost" data-act="export-csv">Export sets as spreadsheet (.csv)</button><button class="btn ghost" data-act="recover-old">Recover old LiftLog (V11) data</button><label class="btn ghost filebtn">Import backup (new or old LiftLog)<input type="file" id="importFile" accept=".json,application/json"></label><button class="btn ghost" data-act="add-exercise">Add a custom exercise</button><button class="btn ghost" data-act="install-help">How to install on your phone</button><button class="btn ghost danger" data-act="reset-all">Erase everything</button></div>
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
    "pick-for-day": b => { const d = b.dataset.date, th = b.dataset.kind === "throws"; R.pickType = th ? "throws" : "lift"; openWorkoutPicker(id => { (th ? (S.throwSchedule = S.throwSchedule || {}) : S.schedule)[d] = id; save(); closeSheet(); render(); toast("Scheduled."); }, `${th ? "Throws" : "Lift"} for ${fmtDate(d)}`); },
    "set-rest": b => { (b.dataset.kind === "throws" ? (S.throwSchedule = S.throwSchedule || {}) : S.schedule)[b.dataset.date] = ""; save(); closeSheet(); render(); },
    "reset-day": b => { delete (b.dataset.kind === "throws" ? S.throwSchedule : S.schedule)[b.dataset.date]; save(); closeSheet(); render(); },
    "throw-week-day": b => { const i = num(b.dataset.i); R.pickType = "throws"; openWorkoutPicker(id => { S.throwWeek[i] = id || ""; save(); closeSheet(); render(); }, `Throws every ${DAYLONG[i]}`, true); },
    "reset-throw-plan": () => { S.throwWeek = defaults().throwWeek; save(); render(); toast("Throws plan reset."); },
    "practice-start": b => openPracticeStart(b.dataset.ev || "discus"),
    "practice-quick": b => quickPractice(b.dataset.ev || "discus", b.dataset.kind),
    "event": b => openEvent(b.dataset.ev),
    "meet-edit": b => openMeet(b.dataset.id, b.dataset.ev),
    "meet-save": b => saveMeet(b.dataset.id),
    "meet-del": b => { if (!confirm("Delete this meet?")) return; S.meets = S.meets.filter(m => m.id !== b.dataset.id); save(); closeSheet(); render(); },
    "qual": b => { collectInputs(); const bl = findBlock(b.dataset.block), a = bl?.attempts.find(q => q.id === b.dataset.att); if (!a) return; a.q = QUAL[(QUAL.indexOf(a.q || "") + 1) % QUAL.length]; save(); renderSession(); },
    "block-weight": b => { collectInputs(); const bl = findBlock(b.dataset.block); const v = prompt("Implement weight for this block (e.g. 2 kg, 1.75 kg)", bl.weight || ""); if (v === null) return; bl.weight = v.trim(); save(); renderSession(); },
    "week-day": b => { const i = num(b.dataset.i); R.pickType = "lift"; openWorkoutPicker(id => { S.week[i] = id || ""; save(); closeSheet(); render(); }, `Every ${DAYLONG[i]}`, true); },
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
      st.markUnit = $("#stMark").value; st.season = $("#stSeason").value; st.implements = { ...(st.implements || {}), discus: $("#stImpl").value.trim() || "2 kg" }; st.seasonStart = $("#stSeasonStart").value; st.theme = $("#stTheme").value; st.autoMax = $("#stAuto").checked; st.warmupSets = $("#stWarm").checked; st.periodize = $("#stPer").checked; S.block.length = num($("#stBlock").value) || 4;
      save(true); closeSheet(); render(); toast("Settings saved.");
    },
    "rehab-open": () => { RH(); if (!S.rehab.active) { S.rehab.active = true; } save(); R.tab = "rehab"; closeSheet(); render(); window.scrollTo(0, 0); },
    "pain-set": b => savePain(num(b.dataset.v)),
    "rehab-check": b => { const r = RH(), l = r.log[today()] = r.log[today()] || { done: [], stage: r.stage }; const i = l.done.indexOf(b.dataset.id); i < 0 ? l.done.push(b.dataset.id) : l.done.splice(i, 1); buzz(15); save(); render(); },
    "rehab-complete": () => { const r = RH(), l = r.log[today()] = r.log[today()] || { done: [], stage: r.stage }; l.completed = !l.completed; l.stage = r.stage; save(); render(); if (l.completed) toast(painOn(today()) ? "Rehab logged. Nice work." : "Rehab logged. Add today's pain check-in too."); },
    "rehab-stage": b => { const r = RH(); r.stage = Math.min(3, Math.max(1, r.stage + num(b.dataset.n))); save(); render(); toast(`Stage ${r.stage}: ${STAGE_INFO[r.stage].name}`); },
    "rehab-goto": b => { const r = RH(), n = num(b.dataset.n); if (n === r.stage) return; if (n > r.stage && rehabStatus().key !== "up" && !confirm(`The progress rules don't say you're ready for stage ${n} yet. Switch anyway?`)) return; r.stage = n; save(); render(); },
    "rehab-edit": () => { R.rehabEditStage = RH().stage; openRehabEditor(); },
    "rehab-edit-stage": b => { syncRehabEditor(); R.rehabEditStage = num(b.dataset.n); openRehabEditor(); },
    "rehab-ex-add": () => { syncRehabEditor(); const r = RH(); r.exercises[R.rehabEditStage || r.stage].push({ id: uid(), name: "", dose: "2 × 10", cue: "" }); openRehabEditor(); },
    "rehab-ex-del": b => { syncRehabEditor(); const r = RH(); r.exercises[R.rehabEditStage || r.stage].splice(num(b.dataset.i), 1); openRehabEditor(); },
    "rehab-ex-move": b => { syncRehabEditor(); const r = RH(), list = r.exercises[R.rehabEditStage || r.stage], i = num(b.dataset.i), j = i + num(b.dataset.n); if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; openRehabEditor(); },
    "rehab-edit-save": () => { syncRehabEditor(); const r = RH(); Object.keys(r.exercises).forEach(k => r.exercises[k] = r.exercises[k].filter(x => x.name.trim())); save(); closeSheet(); render(); toast("Rehab exercises saved."); },
    "rehab-reset-stage": () => { const r = RH(), st = R.rehabEditStage || r.stage; if (!confirm(`Reset stage ${st} to the default exercises?`)) return; r.exercises[st] = REHAB_DEFAULT[st].map(([name, dose, cue]) => ({ id: uid(), name, dose, cue })); save(); openRehabEditor(); },
    "rehab-toggle": () => { const r = RH(); r.active = !r.active; save(); if (!r.active) { R.tab = "throws"; toast("Rehab turned off. Your history is kept."); } render(); },
    "si-flag-add": () => openSiFlag(""),
    "si-flag-edit": b => openSiFlag(b.dataset.name),
    "si-flag-save": b => { const name = (b.dataset.name || $("#siName")?.value || "").trim(); if (!name) return toast("Pick a lift."); const r = RH(); r.flags[keyOf(name)] = { name, note: $("#siNote")?.value.trim() || "" }; save(); closeSheet(); render(); toast(`⚠ ${name} flagged.`); },
    "si-flag-del": b => { const r = RH(); delete r.flags[keyOf(b.dataset.name)]; save(); closeSheet(); render(); },
    "recover-old": recoverOld,
    "coach-import": () => toast("Coach PDF import is coming in the next update."),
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
  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches?.('[data-af="mark"]')) { e.preventDefault(); collectInputs(); logAttemptFromInput(e.target); }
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
  // Public hooks for add-on modules (e.g. coach-import.js). Add-ons can register click actions in LiftLog.actions.
  window.LiftLog = { get state() { return S; }, set state(v) { S = v; }, prescribe, pctFor, e1rm, phaseFor, save, render, openSheet, closeSheet, toast, setMax, getMax, exerciseList, workoutById, scheduledFor, throwsFor, actions, esc, uid, today };
})();
