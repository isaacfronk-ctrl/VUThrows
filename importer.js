/* LiftLog — coach PDF importer.
   Reads the text of a workout PDF (with pdf.js), rebuilds its table from where each word sits on the page,
   and turns it into days of exercises with sets, reps and a % of max or a weight.
   The layout code is pure so it can be tested outside the browser. */
(function (root) {
  "use strict";

  const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const DAY_RE = /^(?:(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\.?|day\s*#?\s*(\d{1,2})|d(\d)|workout\s*#?\s*(\d{1,2})|session\s*#?\s*(\d{1,2}))\b/i;
  const WEEK_RE = /^(?:week|wk)\s*#?\s*(\d{1,2})\b/i;
  const HEADER_WORDS = {
    name: /^(exercise|exercises|movement|movements|lift|lifts|drill|name)$/i,
    sets: /^(sets?|# ?sets)$/i,
    reps: /^(reps?|# ?reps|repetitions)$/i,
    scheme: /^(sets ?(x|×|\/) ?reps|scheme|prescription|volume|sets ?& ?reps)$/i,
    pct: /^(%|% ?(of )?(1rm|max)|pct|percent(age)?|intensity|int\.?)$/i,
    weight: /^(weight|wt\.?|load|lbs?|kg|pounds)$/i,
    rest: /^(rest|rest ?\(?s(ec)?\)?)$/i,
    tempo: /^tempo$/i,
    rpe: /^(rpe|rir)$/i,
    notes: /^(notes?|comments?|coaching( cues?)?|cues?)$/i
  };

  /* ---------- text items → rows of cells ---------- */
  // items: [{s, x, y, w, h}] in PDF units (y grows upward). Returns rows top to bottom: [{y, cells:[{text,x0,x1}]}]
  function itemsToRows(items) {
    items = items.filter(it => it.s && it.s.trim());
    if (!items.length) return [];
    const hs = items.map(it => it.h || 8).sort((a, b) => a - b);
    const h = hs[Math.floor(hs.length / 2)] || 8;
    const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    sorted.forEach(it => {
      const line = lines.find(l => Math.abs(l.y - it.y) < h * 0.45);
      if (line) line.items.push(it); else lines.push({ y: it.y, items: [it] });
    });
    lines.sort((a, b) => b.y - a.y);
    return lines.map(l => {
      const its = l.items.sort((a, b) => a.x - b.x);
      const cells = [];
      its.forEach(it => {
        const last = cells[cells.length - 1];
        const gap = last ? it.x - last.x1 : Infinity;
        if (last && gap < h * 0.7) {
          last.text += (gap > h * 0.12 && !/\s$/.test(last.text) && !/^\s/.test(it.s) ? " " : "") + it.s;
          last.x1 = Math.max(last.x1, it.x + it.w);
        } else cells.push({ text: it.s, x0: it.x, x1: it.x + (it.w || it.s.length * h * 0.5), y: it.y, f: it.f || "" });
      });
      cells.forEach(c => c.text = c.text.replace(/\s+/g, " ").trim());
      return { y: l.y, cells: cells.filter(c => c.text) };
    }).filter(r => r.cells.length);
  }

  /* ---------- reading one prescription ---------- */
  const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  function normalize(t) {
    return String(t || "")
      .replace(/[×✕✖]/g, "x").replace(/(\d)\s*[X*]\s*(\d)/g, "$1x$2")
      .replace(/(\d)\s*(?:reps?|r)\b/gi, "$1").replace(/(\d)\s*(?:sets?|s)\s*(?:of|x)\s*(\d)/gi, "$1x$2")
      .replace(/(\d)\s*(?:lbs?|#|pounds)\b/gi, "$1lb").replace(/(\d)\s*kgs?\b/gi, "$1kg")
      .replace(/–|—/g, "-").replace(/\s+/g, " ").trim();
  }
  const RPE_RE = /\b(rpe|rir)\s*(\d+(?:\.\d)?(?:\s*-\s*\d+(?:\.\d)?)?)/i;
  const repsTxt = (a, b) => b ? `${a}-${b}` : String(a);
  // Turns "3x5 @ 75%", "75%x5, 80%x3, 85%x1", "225x5x3", "5,3,1 @ 70/80/90%" into a list of sets.
  function parsePrescription(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    let t = normalize(raw);
    const notes = [];
    const rpe = t.match(RPE_RE); if (rpe) { notes.push(`${rpe[1].toUpperCase()} ${rpe[2].replace(/\s/g, "")}`); t = t.replace(RPE_RE, " "); }
    const each = /\b(each|ea|per side|\/side|e\/s|es)\b/i.test(t);
    const segs = t.split(/\s*(?:[,;|]|\bthen\b|\+|\n)\s*/i).filter(Boolean);
    const sets = [];
    let pending = null; // a lone "75%" or "225" waiting for reps
    const add = (count, reps, load) => { for (let i = 0; i < clampInt(count, 1, 20); i++) sets.push({ reps: String(reps), pct: load?.pct || "", weight: load?.weight || "" }); };
    const loadOf = (v, unit) => { if (!v) return null; return unit === "%" ? { pct: n(v) } : { weight: n(v) }; };
    segs.forEach(seg => {
      let s = seg.replace(/^(?:@|at)\s*/i, "");
      let m;
      // 75% x 5 (x 3)   or  225lb x 5 (x 3)   or  225 x 5 x 3
      if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(%|lb|kg)?\s*x\s*(\d+)(?:\s*-\s*(\d+))?(?:\s*x\s*(\d+))?/i)) && (m[2] || n(m[1]) > 15)) {
        add(m[5] || 1, repsTxt(m[3], m[4]), loadOf(m[1], m[2] === "%" ? "%" : "w"));
        pending = null; return;
      }
      // 3 x 5 (-8) (@ 75% | @ 225)
      if ((m = s.match(/^(\d+)\s*x\s*(\d+)(?:\s*-\s*(\d+))?(?:\s*(?:@|at)?\s*(\d+(?:\.\d+)?)\s*(%|lb|kg)?)?/i))) {
        let load = m[4] ? loadOf(m[4], m[5] === "%" ? "%" : (m[5] ? "w" : (n(m[4]) <= 100 && /%/.test(s) ? "%" : "w"))) : pending;
        if (!load) { const p = s.match(/(\d+(?:\.\d+)?)\s*%/); if (p) load = { pct: n(p[1]) }; }
        add(m[1], repsTxt(m[2], m[3]), load);
        pending = null; return;
      }
      // 75/5 (pct or weight over reps)
      if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(%)?\s*\/\s*(\d+)$/)) && n(m[1]) > 20) { add(1, m[3], loadOf(m[1], m[2] || n(m[1]) <= 100 ? "%" : "w")); pending = null; return; }
      // 5,3,1 handled per segment: bare "x5" or "5 reps"
      if ((m = s.match(/^x\s*(\d+)(?:\s*-\s*(\d+))?$/i))) { add(1, repsTxt(m[1], m[2]), pending); pending = null; return; }
      // lone load
      if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(%|lb|kg)$/i))) {
        const load = loadOf(m[1], m[2] === "%" ? "%" : "w");
        const open = sets.filter(x => !x.pct && !x.weight);
        if (open.length) open.forEach(x => Object.assign(x, load)); else pending = load;
        return;
      }
      if (/[a-z]{3,}/i.test(s)) notes.push(seg.trim());
    });
    if (!sets.length && pending) return { sets: [], load: pending, notes: notes.join(" · "), each };
    if (!sets.length) return notes.length ? { sets: [], notes: notes.join(" · "), each } : null;
    return { sets, notes: notes.join(" · "), each };
  }
  const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.round(n(v)) || a));
  const isPrescription = t => { const p = parsePrescription(t); return !!(p && (p.sets.length || p.load)); };
  // Lists like "5,3,1" or "70/75/80" or "70-75-80" from a single column.
  function numList(t) {
    const s = normalize(t).replace(/%|lb|kg/gi, "");
    if (!/\d/.test(s)) return [];
    if (/^\d+(\.\d+)?\s*-\s*\d+(\.\d+)?$/.test(s) && !/[,/]/.test(s)) return [s.replace(/\s/g, "")]; // a range like 8-10 stays one value
    return s.split(/\s*[,/;]\s*|\s+-\s+|\s+/).map(x => x.trim()).filter(x => /^\d+(\.\d+)?(-\d+)?$/.test(x));
  }

  /* ---------- classifying rows ---------- */
  function dayOf(text) {
    const m = String(text || "").trim().match(DAY_RE);
    if (!m) return null;
    if (m[1]) { const k = m[1].slice(0, 3).toLowerCase(); return { weekday: DAYS.findIndex(d => d.startsWith(k)), label: text.trim() }; }
    return { index: n(m[2] || m[3] || m[4] || m[5]), label: text.trim() };
  }
  const weekOf = text => { const m = String(text || "").trim().match(WEEK_RE); return m ? n(m[1]) : 0; };
  function headerField(text) {
    const t = String(text || "").trim().replace(/[:.]$/, "");
    for (const [f, re] of Object.entries(HEADER_WORDS)) if (re.test(t)) return f;
    return null;
  }
  const rowText = r => r.cells.map(c => c.text).join(" ");
  const center = c => (c.x0 + c.x1) / 2;
  // Assigns each cell of a row to one of the header columns (by position), joining cells that land in the same column.
  function byColumns(row, cols) {
    const out = cols.map(() => []);
    row.cells.forEach(c => {
      const x = center(c);
      let best = -1, bestD = Infinity;
      cols.forEach((col, i) => {
        const lo = i === 0 ? -Infinity : (cols[i - 1].x1 + col.x0) / 2, hi = i === cols.length - 1 ? Infinity : (col.x1 + cols[i + 1].x0) / 2;
        if (x >= lo && x < hi) { best = i; bestD = 0; }
        else if (bestD) { const d = Math.min(Math.abs(x - lo), Math.abs(x - hi)); if (d < bestD) { bestD = d; best = i; } }
      });
      if (best >= 0) out[best].push(c.text);
    });
    return out.map(a => a.join(" ").trim());
  }
  const LABEL_RE = /^([A-H])\s*([1-9])?\s*[.):\-]?\s+(?=[A-Za-z])/;
  function splitLabel(name) {
    const m = String(name || "").match(LABEL_RE);
    if (!m) return { name: String(name || "").trim(), group: "" };
    return { name: name.slice(m[0].length).trim(), group: m[2] ? m[1].toUpperCase() : "" };
  }
  const looksLikeName = t => /[a-z]{2,}/i.test(t) && !isPrescription(t) && !dayOf(t) && !weekOf(t);
  const JUNK_RE = /^(page \d+|athlete|name:|coach|team|date:|program|phase|block|notes?:?$|total|warm ?up:?$|cool ?down:?$)/i;

  /* ---------- whole table ---------- */
  // rows: output of itemsToRows across pages (concatenated). Returns { weeks:[{label, days:[{label, weekday, index, items}]}], skipped:[text] }
  function parseTable(rows) {
    const weeks = [];
    const skipped = [];
    let week = null, day = null;
    let fields = null;      // [{field, x0, x1}] from an "Exercise | Sets | Reps | %" header
    let periods = null;     // {kind:"day"|"week", cols:[{x0,x1,label,...}], nameEnd} from a "Mon | Tue | …" header
    let title = "";
    const ensureWeek = (label = "") => { if (!week) { week = { label, days: [] }; weeks.push(week); } return week; };
    const newDay = d => { ensureWeek(); day = { label: d.label, weekday: d.weekday ?? null, index: d.index ?? null, items: [] }; week.days.push(day); return day; };
    const ensureDay = () => day || newDay({ label: "Day 1", index: 1 });
    const pushItem = (target, item) => { if (item && item.name) target.items.push(item); };

    rows.forEach(row => {
      const cells = row.cells, text = rowText(row);
      const first = cells[0]?.text || "";
      // A "Week 2" banner
      const wk = weekOf(first);
      const periodHits = cells.map(c => ({ c, d: dayOf(c.text), w: weekOf(c.text) }));
      const dayCols = periodHits.filter(p => p.d), weekCols = periodHits.filter(p => p.w);
      const fieldHits = cells.map(c => ({ c, f: headerField(c.text) })).filter(x => x.f);

      // Header with fields (Exercise, Sets, Reps, % …)
      if (fieldHits.length >= 2 && fieldHits.length >= cells.length * 0.5) {
        fields = cells.map(c => ({ field: headerField(c.text) || (looksLikeName(c.text) ? "extra" : "extra"), x0: c.x0, x1: c.x1, label: c.text }));
        if (!fields.some(f => f.field === "name")) fields[0].field = "name";
        periods = null;
        return;
      }
      // Header with several day or week columns
      if (dayCols.length >= 2 || weekCols.length >= 2) {
        const hits = dayCols.length >= 2 ? dayCols : weekCols;
        periods = { kind: dayCols.length >= 2 ? "day" : "week", cols: hits.map(p => ({ x0: p.c.x0, x1: p.c.x1, label: p.c.text, d: p.d, w: p.w })) };
        periods.nameEnd = periods.cols[0].x0;
        fields = null;
        // set up the containers now so columns keep their order
        if (periods.kind === "day") {
          ensureWeek();
          periods.cols.forEach(col => { col.day = { label: col.label, weekday: col.d.weekday ?? null, index: col.d.index ?? null, items: [] }; week.days.push(col.day); });
          day = null;
        } else {
          periods.cols.forEach((col, i) => { col.week = weeks.find(w => w.label === col.label) || (weeks.push({ label: col.label, days: [] }), weeks[weeks.length - 1]); });
        }
        return;
      }
      // Week banner
      if (wk && cells.length <= 3 && !isPrescription(text.replace(WEEK_RE, ""))) {
        week = { label: first, days: [] }; weeks.push(week); day = null; if (periods?.kind === "day") periods = null;
        return;
      }
      // Day banner ("Monday", "Day 2 – Lower", "D1: Squat")
      const d = dayOf(first);
      if (d && (cells.length <= 2 || !cells.slice(1).some(c => isPrescription(c.text)))) {
        if (periods?.kind === "day") periods = null;
        if (periods?.kind === "week") {
          // weeks across, days down: one day per week column
          day = { label: d.label, weekday: d.weekday ?? null, index: d.index ?? null };
          periods.cols.forEach(col => col.week.days.push(col.curDay = { label: d.label, weekday: day.weekday, index: day.index, items: [] }));
        } else newDay(d);
        return;
      }
      if (JUNK_RE.test(first) && !cells.slice(1).some(c => isPrescription(c.text))) { skipped.push(text); return; }

      // ---- data rows ----
      if (periods) {
        const nameCells = cells.filter(c => center(c) < periods.nameEnd - 2);
        const rest = { cells: cells.filter(c => center(c) >= periods.nameEnd - 2) };
        const name = nameCells.map(c => c.text).join(" ").trim();
        if (!name || !looksLikeName(name)) { if (!name && rest.cells.length && !weeks.length) skipped.push(text); else if (name || rest.cells.length) skipped.push(text); return; }
        const vals = byColumns(rest, periods.cols);
        let any = false;
        periods.cols.forEach((col, i) => {
          const v = vals[i]; if (!v || /^[-–—]$/.test(v)) return;
          const target = periods.kind === "day" ? col.day : (col.curDay || (col.curDay = (col.week.days.push({ label: "Day 1", index: 1, weekday: null, items: [] }), col.week.days[col.week.days.length - 1])));
          const it = makeItem(name, parsePrescription(v), v);
          if (it) { target.items.push(it); any = true; }
        });
        if (!any) skipped.push(text);
        return;
      }
      if (fields) {
        const vals = byColumns(row, fields);
        const get = f => fields.map((x, i) => x.field === f ? vals[i] : "").filter(Boolean).join(" ");
        const name = get("name") || vals.find(looksLikeName) || "";
        if (!looksLikeName(name)) { skipped.push(text); return; }
        const item = itemFromFields(name, { sets: get("sets"), reps: get("reps"), scheme: get("scheme"), pct: get("pct"), weight: get("weight"), rest: get("rest"), tempo: get("tempo"), rpe: get("rpe"), notes: get("notes"), extra: get("extra") }, fields);
        if (item) pushItem(ensureDay(), item); else skipped.push(text);
        return;
      }
      // No header: first wordy cell is the name, the rest is the prescription
      const ni = cells.findIndex(c => looksLikeName(c.text));
      if (ni < 0) { skipped.push(text); return; }
      let name = cells[ni].text, presc = cells.slice(ni + 1).map(c => c.text).join(", ");
      // Name and numbers in one cell: "Back Squat 3x5 @ 75%"
      if (!presc) { const m = name.match(/^(.*?[A-Za-z)])\s+(\d.*)$/); if (m && isPrescription(m[2])) { name = m[1]; presc = m[2]; } }
      const p = parsePrescription(presc);
      if (!p || (!p.sets.length && !p.load)) {
        if (!title && !weeks.length && cells.length <= 2) title = text;
        skipped.push(text); return;
      }
      pushItem(ensureDay(), makeItem(name, p, presc));
    });

    // tidy: drop empty days and weeks
    weeks.forEach(w => { w.days = w.days.filter(d => d.items.length); });
    const out = weeks.filter(w => w.days.length);
    out.forEach((w, i) => { if (!w.label) w.label = out.length > 1 ? `Week ${i + 1}` : "This week"; w.days.forEach((d, j) => { if (d.index == null && d.weekday == null) d.index = j + 1; }); });
    return { weeks: out, skipped, title };
  }

  function makeItem(rawName, p, rawPresc = "") {
    const { name, group } = splitLabel(rawName);
    if (!name) return null;
    if (!p) p = { sets: [], notes: rawPresc || "" };
    let sets = p.sets.slice();
    if (!sets.length && p.load) sets = [{ reps: "", pct: p.load.pct || "", weight: p.load.weight || "" }];
    if (!sets.length) sets = [{ reps: "", pct: "", weight: "" }];
    return { name, raw: rawName.trim(), group, sets, notes: [p.notes, p.each ? "each side" : ""].filter(Boolean).join(" · "), src: rawPresc };
  }

  function itemFromFields(rawName, f, fields) {
    const notes = [f.notes, f.tempo ? `Tempo ${f.tempo}` : "", f.rpe ? `${/rir/i.test(fields.find(x => x.field === "rpe")?.label || "") ? "RIR" : "RPE"} ${f.rpe}` : "", f.extra].filter(Boolean);
    // A combined "3x5 @ 75%" in any column wins
    const combo = [f.scheme, f.reps, f.sets].find(v => v && /x/i.test(normalize(v)) && isPrescription(v));
    if (combo) {
      const p = parsePrescription(combo + (f.pct && !/%/.test(combo) ? ` @ ${numList(f.pct)[0]}%` : "") + (f.weight && !/%|lb|kg/.test(combo) ? ` @ ${numList(f.weight)[0]}lb` : ""));
      const it = makeItem(rawName, p, combo);
      if (it && notes.length) it.notes = [it.notes, ...notes].filter(Boolean).join(" · ");
      if (it && f.rest) it.rest = restSec(f.rest);
      return it;
    }
    const reps = numList(f.reps), pcts = numList(f.pct), wts = numList(f.weight);
    // A weight column that holds percentages
    const wIsPct = /%/.test(f.weight) && !f.pct;
    const count = Math.max(n(f.sets) || 0, reps.length > 1 ? reps.length : 0, pcts.length > 1 ? pcts.length : 0, wts.length > 1 ? wts.length : 0) || (reps.length || pcts.length || wts.length ? 1 : 0);
    if (!count && !notes.length) return null;
    const sets = [];
    for (let i = 0; i < Math.max(count, 1); i++) {
      const pick = (a) => a.length ? a[Math.min(i, a.length - 1)] : "";
      const w = pick(wts);
      sets.push({ reps: pick(reps), pct: wIsPct ? n(w) || "" : (n(pick(pcts)) || ""), weight: wIsPct ? "" : (n(w) || "") });
    }
    const it = makeItem(rawName, { sets, notes: notes.join(" · ") }, [f.sets, f.reps, f.pct, f.weight].filter(Boolean).join(" "));
    if (it && f.rest) it.rest = restSec(f.rest);
    return it;
  }
  function restSec(t) {
    const s = String(t || "").toLowerCase();
    const m = s.match(/(\d+(?:\.\d+)?)\s*:\s*(\d{2})/); if (m) return n(m[1]) * 60 + n(m[2]);
    const v = n(s); if (!v) return 0;
    return /m/.test(s) && !/ms/.test(s) ? v * 60 : (v <= 5 ? v * 60 : v);
  }

  /* ---------- side-by-side day panels (MON | WED | FRI, each with WEEK 1..n and REP | WT) ---------- */
  const DAYCELL_RE = /^(?:(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(day)?\.?|day\s*#?\s*\d{1,2})$/i;
  const SECTION_RE = /^(movement prep(aration)?|warm[- ]?up|block\s*\d+|core|finisher|conditioning|accessor(y|ies)|cool[- ]?down|mobility|prehab|power|strength|plyos?|plyometrics|[a-z ]*work @ end|[a-z ]*@ end)$/i;
  const SETROW_RE = /^x\s*(\d+(?:-\d+)?)\s*(e|ea|\/e|\/side|es)?$/i;
  const ROUNDS_RE = /^(\d+)\s*(rounds?|rds?|circuits?|sets?)$/i;
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };

  // One cell of a coach sheet: "3x3/e", "2x20s", "2x10y", "3x5x3s", "3xD/B", "2x25s/e" → {sets, reps, each, hold}
  function coachCell(text) {
    const t = normalize(text).replace(/\s+/g, "");
    const m = t.match(/^(\d+)x(\d+(?:-\d+)?|[a-z]+\/[a-z]+|[a-z]+)(s|sec|secs|y|yd|yds|m|min)?(\/e|e|ea|\/side|es)?(?:x(\d+)(s|sec))?(\/e|e|ea)?$/i);
    if (!m) return null;
    const unit = (m[3] || "").toLowerCase();
    let reps = m[2];
    if (/^s/.test(unit)) reps += " sec"; else if (/^y/.test(unit)) reps += " yd"; else if (unit === "m") reps += " m"; else if (unit === "min") reps += " min";
    return { sets: n(m[1]), reps, each: !!(m[4] || m[7]), hold: m[5] ? `${m[5]}s hold` : "" };
  }

  function parsePanels(pages) {
    let found = null, maxesDone = false, athlete = "";
    const weeksOut = [];
    const maxes = []; let phase = "", cycle = "";
    const skipped = [];
    pages.forEach(pg => {
      const rows = itemsToRows(pg.items);
      if (!rows.length) return;
      const h = median(pg.items.filter(i => i.s.trim()).map(i => i.h || 8)) || 8;
      // header meta: training maxes, cycle, phase
      rows.forEach((r, ri) => {
        r.cells.forEach((c, ci) => {
          if (/^phase$/i.test(c.text) && r.cells[ci + 1]) phase = r.cells[ci + 1].text;
          if (/^cycle$/i.test(c.text) && r.cells[ci + 1]) cycle = r.cells[ci + 1].text;
          if (/training\s*max|^1rm$|^max(es)?$/i.test(c.text) && !maxesDone) {
            const nums = r.cells.filter(x => x.x0 > c.x0 && /^\d+(\.\d+)?$/.test(x.text));
            const above = rows.slice(Math.max(0, ri - 3), ri).reverse().find(rr => rr.cells.some(x => x.x0 > c.x0 && /^[A-Za-z]{1,6}$/.test(x.text)));
            nums.forEach(nc => {
              const lab = above && above.cells.filter(x => /^[A-Za-z][A-Za-z ]{0,14}$/.test(x.text)).sort((a, b) => Math.abs(center(a) - center(nc)) - Math.abs(center(b) - center(nc)))[0];
              if (lab && Math.abs(center(lab) - center(nc)) < h * 4 && !maxes.some(m => m.label === lab.text)) maxes.push({ label: lab.text, value: n(nc.text) });
            });
          }
        });
      });
      // Max boxes with no "Training max" label: a row of short labels (BW CL BSQ …) right above a row of numbers.
      if (!maxesDone && !maxes.length) rows.forEach((r, ri) => {
        const nums = r.cells.filter(c => /^\d+(\.\d+)?$/.test(c.text));
        if (maxes.length || nums.length < 3) return;
        const above = rows.slice(Math.max(0, ri - 3), ri).reverse().find(rr => rr.cells.filter(c => /^[A-Z]{1,5}$/.test(c.text)).length >= 3);
        if (!above) return;
        const labs = above.cells.filter(c => /^[A-Z]{1,5}$/.test(c.text));
        nums.forEach(nc => { const lab = labs.slice().sort((a, b) => Math.abs(center(a) - center(nc)) - Math.abs(center(b) - center(nc)))[0]; if (lab && Math.abs(center(lab) - center(nc)) < h * 2 && !maxes.some(m => m.label === lab.text)) maxes.push({ label: lab.text, value: n(nc.text) }); });
      });
      if (maxes.length) maxesDone = true;
      if (!athlete) { const a = rows.slice(0, 8).flatMap(r => r.cells).find(c => /^[A-Z][A-Za-z'\-]+,\s*[A-Z][A-Za-z'\-]+$/.test(c.text)); if (a) athlete = a.text.split(",")[1].trim(); }
      // the panel header row
      const hi = rows.findIndex(r => r.cells.filter(c => DAYCELL_RE.test(c.text)).length >= 1 && r.cells.filter(c => WEEK_RE.test(c.text)).length >= 2);
      if (hi < 0) return;
      const hr = rows[hi];
      const dayCells = hr.cells.filter(c => DAYCELL_RE.test(c.text)).sort((a, b) => a.x0 - b.x0);
      const panels = dayCells.map((d, i) => {
        const next = dayCells[i + 1];
        const wk = hr.cells.filter(c => WEEK_RE.test(c.text) && c.x0 > d.x0 && (!next || c.x0 < next.x0)).sort((a, b) => a.x0 - b.x0);
        return { day: dayOf(d.text), label: d.text, d, weeks: wk.map(c => ({ label: c.text, num: weekOf(c.text), c: center(c) })) };
      }).filter(p => p.weeks.length);
      if (!panels.length) return;
      panels.forEach((p, i) => {
        const cs = p.weeks.map(w => w.c);
        const hw = cs.length > 1 ? (cs[cs.length - 1] - cs[0]) / (cs.length - 1) / 2 : (h * 4);
        p.weeks.forEach((w, j) => { w.lo = j ? (cs[j - 1] + cs[j]) / 2 : cs[0] - hw; w.hi = j < cs.length - 1 ? (cs[j] + cs[j + 1]) / 2 : cs[j] + hw; w.split = w.c; });
        p.nameEnd = p.weeks[0].lo;
        p.left = i ? panels[i - 1].weeks[panels[i - 1].weeks.length - 1].hi : -Infinity;
      });
      panels.forEach((p, i) => { p.right = panels[i + 1] ? panels[i + 1].left : Infinity; });
      // REP | WT sub-headers sharpen the split inside each week column
      rows.slice(hi + 1, hi + 3).forEach(r => panels.forEach(p => p.weeks.forEach(w => {
        const rep = r.cells.find(c => /^reps?$/i.test(c.text) && center(c) >= w.lo && center(c) < w.hi);
        const wt = r.cells.find(c => /^(wt|weight|load|lbs?|kg)$/i.test(c.text) && center(c) >= w.lo && center(c) < w.hi);
        if (rep && wt) w.split = (center(rep) + center(wt)) / 2;
      })));
      found = true;
      const byWeek = {};
      panels.forEach(p => {
        // lines of this panel, top to bottom
        const lines = rows.slice(hi + 1).map(r => {
          const cells = r.cells.filter(c => (center(c) >= p.left && center(c) < p.right) || (/^(or|and|&)$/i.test(c.text) && center(c) >= p.left - 12 && center(c) < p.left));
          cells.forEach(c => { if (center(c) < p.left) c.x0 = c.x1 = p.left + 1; });
          if (!cells.length) return null;
          const spill = c => /^\d+(\.\d+)?\s*s(ec)?\s+(on|off)$/i.test(c.text) || /^(wt|weight)\s*:/i.test(c.text) || coachCell(c.text) || SETROW_RE.test(c.text);
          const nameCells = cells.filter(c => center(c) < p.nameEnd && !spill(c));
          const spilled = cells.filter(c => center(c) < p.nameEnd && spill(c));
          const nameFont = nameCells[0]?.f || "";
          const name = nameCells.map(c => c.text).join(" ").trim();
          const nameY = nameCells.length ? nameCells.reduce((a, c) => a + c.y, 0) / nameCells.length : r.y;
          const wk = p.weeks.map((w, wj) => {
            const cs = [...(wj === 0 ? spilled : []), ...cells.filter(c => center(c) >= w.lo && center(c) < w.hi)];
            return { rep: cs.filter(c => center(c) < w.split).map(c => c.text).join(" ").trim(), wt: cs.filter(c => center(c) >= w.split).map(c => c.text).join(" ").trim(), all: cs.map(c => c.text).join(" ").trim() };
          });
          return { y: r.y, nameY, name, nameFont, wk, cells, text: cells.map(c => c.text).join(" ").trim() };
        }).filter(Boolean);
        const nameItems = pg.items.filter(it => it.s.trim() && it.x >= p.left - 1 && it.x + it.w / 2 < p.nameEnd && it.y < hr.y - h);
        const hn = median(nameItems.map(it => it.h || h)) || h;
        // walk sections
        const sections = []; let sec = { title: "", note: "", rir: [], rounds: [], lines: [] }; sections.push(sec);
        lines.forEach(l => {
          if (/^(exercise|exercises)?\s*((rep|reps|wt|weight)\s*)+$/i.test(l.text) || /^exercise$/i.test(l.text)) return;
          const secCell = l.cells.find(c => SECTION_RE.test(c.text));
          if (SECTION_RE.test(l.text) || (secCell && l.text.replace(secCell.text, "").trim().length <= 3)) { if (secCell) l.text = secCell.text; sec = { title: l.text, note: "", rir: [], rounds: [], lines: [] }; sections.push(sec); return; }
          if (/^warm[- ]?up\s*:/i.test(l.text)) { sec.note = l.text; return; }
          if (!l.name && l.wk.some(w => /^(rir|rpe)\b/i.test(w.all)) && l.wk.every(w => !w.all || /^(rir|rpe)\b/i.test(w.all))) { sec.rir = l.wk.map(w => w.all); return; }
          if (!l.name && l.wk.some(w => /^tempo\b/i.test(w.all)) && l.wk.every(w => !w.all || /^tempo\b/i.test(w.all))) { sec.tempo = l.wk.map(w => /n\/?a\s*$/i.test(w.all) ? "" : w.all.replace(/^tempo\s*:?\s*/i, "Tempo ")); return; }
          if (!l.name && l.wk.some(w => ROUNDS_RE.test(w.all)) && l.wk.every(w => !w.all || ROUNDS_RE.test(w.all))) { sec.rounds = l.wk.map(w => { const m = w.all.match(ROUNDS_RE); return m ? n(m[1]) : 0; }); sec.roundsLabel = l.wk.map(w => w.all); return; }
          sec.lines.push(l);
        });
        sections.forEach((s, si) => {
          const groups = [];
          // Lines of one name sit about one line-height apart; separate names sit a whole row apart.
          s.lines.filter(l => l.name).forEach(l => {
            const g = groups[groups.length - 1];
            if (g && g.lastY - l.nameY < hn * 1.55) { g.lines.push(l); g.ys.push(l.nameY); g.lastY = l.nameY; }
            else groups.push({ lines: [l], ys: [l.nameY], lastY: l.nameY });
          });
          groups.forEach(g => {
            g.y = (g.ys[0] + g.ys[g.ys.length - 1]) / 2;
            // Lines in another font (the red italic notes under a name) are notes; "Name: …" lines are athlete-specific changes.
            const mainFont = g.lines[0].nameFont;
            const nameLines = [], noteLines = [], alt = [];
            g.lines.forEach((l, li) => {
              const who = l.name.match(/^([A-Z][a-z]+)\s*:\s*(.+)$/);
              if (who && li > 0) { if (!athlete || who[1].toLowerCase() === athlete.toLowerCase()) alt.push(`${who[1]}: ${who[2]}`); return; }
              const joiner = /^(or|and|&|\+|\/)$/i.test(l.name.trim()) || /^(or|and|&|\+|\/)$/i.test((g.lines[li - 1]?.name || "").trim());
              if (li > 0 && !joiner && mainFont && l.nameFont && l.nameFont !== mainFont) noteLines.push(l.name); else nameLines.push(l.name);
            });
            g.name = nameLines.join(" ");
            g.extra = [...alt, ...(noteLines.length ? [noteLines.join(" ")] : [])];
          });
          const data = s.lines.filter(l => l.wk.some(w => w.all));
          if (!groups.length) { data.forEach(l => skipped.push(l.text)); return; }
          const kind = l => l.wk.some(w => SETROW_RE.test(w.rep) || SETROW_RE.test(w.all)) ? "set" : l.wk.every(w => !w.all || /^(wt|weight)\b/i.test(w.all)) ? "wt" : "cell";
          const assign = partition(data.map(l => l.y), groups.map(g => g.y), data.map(kind));
          for (let gi = groups.length - 1; gi > 0; gi--) {
            const mine = data.filter((_, di) => assign[di] === gi);
            if (mine.every(l => kind(l) === "wt")) {
              groups[gi - 1].name += " " + groups[gi].name; groups[gi - 1].extra.push(...groups[gi].extra);
              data.forEach((_, di) => { if (assign[di] === gi) assign[di] = gi - 1; else if (assign[di] > gi) assign[di]--; });
              groups.splice(gi, 1);
            }
          }
          groups.forEach((g, gi) => {
            const mine = data.filter((_, di) => assign[di] === gi);
            p.weeks.forEach((w, j) => {
              const item = coachItem(g.name, mine.map(l => l.wk[j]), s, j, si);
              if (!item) return;
              if (g.extra.length) {
                // An athlete-specific change ("Isaac: SSB Box") replaces how the lift is done, so it goes in the name.
                item.alteration = g.extra.find(x => /^[A-Z][a-z]+: /.test(x)) || "";
                if (item.alteration) item.name = `${item.name} (${item.alteration})`;
                item.notes = [...g.extra.filter(x => x !== item.alteration), item.notes].filter(Boolean).join(" · ");
              }
              const key = w.num || j + 1;
              byWeek[key] = byWeek[key] || { label: w.label, num: key, days: [] };
              let dayE = byWeek[key].days.find(d => d.panel === p.label);
              if (!dayE) { dayE = { label: p.label, panel: p.label, weekday: p.day?.weekday ?? null, index: p.day?.index ?? null, items: [] }; byWeek[key].days.push(dayE); }
              dayE.items.push(item);
            });
          });
        });
      });
      Object.values(byWeek).sort((a, b) => a.num - b.num).forEach(w => { const ex = weeksOut.find(x => x.num === w.num); if (ex) ex.days.push(...w.days); else weeksOut.push(w); });
    });
    if (!found) return null;
    // "WK #5-7" names the weeks 5, 6, 7
    const pm = String(phase).match(/(\d+)\s*[-–]\s*(\d+)/);
    if (pm && n(pm[2]) - n(pm[1]) + 1 === weeksOut.length) weeksOut.forEach((w, i) => w.label = `Week ${n(pm[1]) + i}`);
    return { weeks: weeksOut.filter(w => w.days.length), skipped, maxes, phase, cycle, athlete, layout: "panels" };
  }

  // Splits data lines (top→bottom y values) into contiguous runs, one per name (by y), so each run sits around its name.
  function partition(ys, centers, kinds = []) {
    const m = ys.length, k = centers.length;
    if (!m) return [];
    if (m < k) return ys.map(y => { let b = 0; centers.forEach((c, i) => { if (Math.abs(c - y) < Math.abs(centers[b] - y)) b = i; }); return b; });
    const cost = (a, b, g) => {
      let s = 0; for (let i = a; i < b; i++) s += ys[i];
      let pen = 0;
      if (kinds.length) {
        const ks = kinds.slice(a, b);
        if (ks.includes("set") && ks.includes("cell")) pen += 1e6;            // one exercise is either set rows or single cells
        if (a > 0 && kinds[a - 1] === "set" && kinds[a] === "set") pen += 1e6; // never split a run of set rows
        if (ks[0] === "wt") pen += 1e3;                                       // a WT: line belongs under its cell
      }
      return Math.abs(s / (b - a) - centers[g]) + pen;
    };
    const INF = 1e18, dp = Array.from({ length: k + 1 }, () => new Array(m + 1).fill(INF)), from = Array.from({ length: k + 1 }, () => new Array(m + 1).fill(0));
    dp[0][0] = 0;
    for (let g = 1; g <= k; g++) for (let i = g; i <= m - (k - g); i++) for (let j = g - 1; j < i; j++) {
      if (dp[g - 1][j] >= INF) continue;
      const v = dp[g - 1][j] + cost(j, i, g - 1);
      if (v < dp[g][i]) { dp[g][i] = v; from[g][i] = j; }
    }
    const out = new Array(m); let i = m;
    for (let g = k; g >= 1; g--) { const j = from[g][i]; for (let t = j; t < i; t++) out[t] = g - 1; i = j; }
    return out;
  }

  // Builds one exercise for one week from its cells (top→bottom).
  function coachItem(rawName, cells, sec, j, si) {
    cells = cells.filter(c => c && c.all);
    if (!cells.length) return null;
    const sets = []; const notes = []; let wtAll = "", each = false, setCount = 0;
    cells.forEach(c => {
      const par = c.all.match(/\(([^)]*)\)/);
      if (par) { notes.push(/^\d+\s*s(ec)?$/i.test(par[1].trim()) ? `${par[1].trim()} tempo` : par[1].trim()); c = { rep: c.rep.replace(/\(.*?\)/, "").trim(), wt: c.wt.replace(/\(.*?\)/, "").trim(), all: c.all.replace(/\(.*?\)/, "").trim() }; }
      const ns = c.all.match(/^(\d+)\s*(sets?|rounds?)$/i);
      if (ns) { setCount = n(ns[1]); return; }
      const single = c.all.match(/^(\d+(?:-\d+)?)\s*(cal|cals|calories|m|yd|yds|sec|s|min|ft)$/i);
      if (single) { const u = single[2].toLowerCase(); sets.push({ reps: `${single[1]} ${/^cal/.test(u) ? "cal" : /^s/.test(u) ? "sec" : /^yd/.test(u) ? "yd" : u}`, pct: "", weight: "" }); return; }
      if (!c.rep && SETROW_RE.test(c.wt)) c = { rep: c.wt, wt: "", all: c.all };
      const sr = c.rep.match(SETROW_RE);
      if (sr) { if (sr[2]) each = true; const wv = c.wt.match(/^\d+(\.\d+)?/); sets.push({ reps: sr[1], pct: "", weight: wv ? n(wv[0]) : "" }); if (c.wt && !/^\d+(\.\d+)?$/.test(c.wt)) notes.push(c.wt); return; }
      const wm = c.all.match(/^(?:wt|weight|load)\s*:?\s*(.*)$/i);
      if (wm) { wtAll = wm[1].trim(); return; }
      const cc = coachCell(c.all);
      if (cc) { if (cc.each) each = true; if (cc.hold) notes.push(cc.hold); for (let i = 0; i < clampInt(cc.sets, 1, 20); i++) sets.push({ reps: cc.reps, pct: "", weight: "" }); return; }
      const p = parsePrescription(c.all);
      if (p && p.sets.length) { p.sets.forEach(s => sets.push(s)); if (p.notes) notes.push(p.notes); if (p.each) each = true; return; }
      notes.push(c.all);
    });
    if (wtAll) {
      const v = wtAll.match(/^~?\s*(\d+(?:\.\d+)?)/);
      if (v) sets.forEach(s => { if (!s.weight) s.weight = n(v[1]); });
      if (!v || /[-–]|ea|\+|[a-z]/i.test(wtAll)) notes.push(`Wt: ${wtAll}`);
    }
    if (!sets.length) sets.push({ reps: "", pct: "", weight: "" });
    const rounds = (sec.rounds || [])[j] || setCount;
    if (rounds > 1 && sets.length === 1) { while (sets.length < rounds) sets.push({ ...sets[0] }); notes.unshift(((sec.rounds || [])[j] && (sec.roundsLabel || [])[j]) || (setCount ? `${rounds} sets` : `${rounds} rounds`)); }
    const rir = sec.rir[j] || "";
    if (rir) notes.unshift(rir.toUpperCase().replace(/\s+/, " "));
    if ((sec.tempo || [])[j]) notes.push(sec.tempo[j]);
    if (each) notes.push("each side");
    const { name } = splitLabel(rawName.replace(/\s+/g, " ").trim());
    return { name, raw: rawName.trim(), group: sec.title ? sec.title : "", section: sec.title, sectionNote: sec.note || "", sets, notes: [...new Set(notes)].join(" · "), src: cells.map(c => c.all).join(" / ") };
  }

  /* ---------- matching names to the exercise library ---------- */
  const ABBR = { bb: "barbell", db: "dumbbell", dbs: "dumbbell", kb: "kettlebell", sl: "single leg", sa: "single arm", rdl: "romanian deadlift", rdls: "romanian deadlift", ohp: "overhead press", bss: "bulgarian split squat", ghr: "glute ham raise", hang: "hang", mb: "medicine ball", "med": "medicine", oh: "overhead", cg: "close grip", tb: "trap bar", hex: "trap bar", inc: "incline", ext: "extension", alt: "alternating", bw: "bodyweight", pu: "pull up", sldl: "stiff leg deadlift", ssb: "safety bar", fs: "front squat", bs: "back squat", dl: "deadlift", pc: "power clean", hpc: "hang power clean", bp: "bench press", sq: "squat", tbdl: "trap bar deadlift", ham: "hamstring" };
  const STOP = new Set(["the", "a", "of", "with", "and", "on", "to", "from"]);
  function tokens(s) {
    return String(s || "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean)
      .flatMap(w => (ABBR[w] || w).split(" ")).map(w => w.replace(/(?<=[a-z]{3})s$/, "")).filter(w => !STOP.has(w));
  }
  // library: array of names. Returns {name, score} of the best match, or null.
  function matchExercise(raw, library, opts = {}) {
    const key = String(raw || "").trim().toLowerCase();
    const exact = library.find(nm => nm.toLowerCase() === key);
    if (exact) return { name: exact, score: 1 };
    const t = tokens(raw); if (!t.length) return null;
    const joined = t.join(" ");
    let best = null;
    library.forEach(nm => {
      const lt = tokens(nm); if (!lt.length) return;
      const lj = lt.join(" ");
      let sc;
      if (lj === joined) sc = 0.98;
      else {
        const a = new Set(t), b = new Set(lt);
        const inter = [...a].filter(w => b.has(w)).length;
        sc = inter === a.size && inter === b.size ? 0.95 : inter / new Set([...a, ...b]).size;
      }
      if (!best || sc > best.score || (sc === best.score && nm.length < best.name.length)) best = { name: nm, score: Math.min(sc, 0.97) };
    });
    return best && best.score >= (opts.loose ? 0.6 : 0.9) ? best : null;
  }

  /* ---------- set lists as editable text: "3@260, 3@270" / "2x20 sec" / "5@75%" ---------- */
  function schemeText(scheme) {
    const out = [];
    (scheme || []).forEach(x => {
      const load = x.weight ? `@${x.weight}` : x.pct ? `@${x.pct}%` : "";
      const one = `${x.reps || "?"}${load}`;
      const last = out[out.length - 1];
      if (last && last.one === one) last.n++; else out.push({ one, n: 1 });
    });
    return out.map(o => o.n > 1 ? `${o.n}x${o.one}` : o.one).join(", ");
  }
  function parseScheme(text) {
    const out = [];
    String(text || "").split(/\s*[,;]\s*/).filter(Boolean).forEach(seg => {
      const m = seg.trim().replace(/×/g, "x").match(/^(?:(\d+)\s*x\s*)?(.+?)(?:\s*@\s*(\d+(?:\.\d+)?)\s*(%)?)?$/i);
      if (!m) return;
      const reps = m[2].trim().replace(/^\?$/, "");
      for (let i = 0; i < clampInt(m[1] || 1, 1, 20); i++) out.push({ reps, pct: m[3] && m[4] ? n(m[3]) : "", weight: m[3] && !m[4] ? n(m[3]) : "" });
    });
    return out;
  }

  /* ---------- pdf.js (browser only) ---------- */
  let pdfjsP = null;
  function loadPdfjs(base = "./vendor/pdfjs/") {
    if (!pdfjsP) pdfjsP = import(base + "pdf.min.mjs").then(m => { m.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs"; return m; }).catch(e => { pdfjsP = null; throw e; });
    return pdfjsP;
  }
  // Returns [{page, items:[{s,x,y,w,h}]}]
  async function pdfItems(data, pdfjs) {
    pdfjs = pdfjs || await loadPdfjs();
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      pages.push({ page: p, items: tc.items.filter(it => it.str != null).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) || 8, f: it.fontName || "" })) });
    }
    try { doc.destroy(); } catch (e) { }
    return pages;
  }
  /* ---------- Sheets/Excel exports split a wide sheet across pages: put the pieces back together ---------- */
  function stitchPages(pages) {
    pages = pages.map(p => ({ ...p, items: p.items.filter(i => i.s && i.s.trim()), into: null, dx: 0, dy: 0 }));
    const same = (a, b) => Math.abs(a - b) < 0.6;
    // Right-hand pieces: text cut off at A's right edge starts again on B ("TEMP" … "TEMPO: N/A").
    pages.forEach((B, bi) => {
      if (!B.items.length) return;
      for (let ai = 0; ai < bi; ai++) {
        const A = pages[ai]; if (!A.items.length || A.into != null) continue;
        const dxs = [];
        A.items.forEach(a => B.items.forEach(b => { if (same(a.y, b.y) && a.s.length >= 1 && b.s.length > a.s.length && b.s.startsWith(a.s) && b.x >= 0) dxs.push(a.x - b.x); }));
        const need = B.items.length <= 3 ? 1 : 2;
        if (dxs.length < need) continue;
        dxs.sort((x, y) => x - y);
        const dx = dxs[Math.floor(dxs.length / 2)];
        if (dxs.filter(d => Math.abs(d - dx) < 2).length < need || dx < 100) continue;
        B.into = ai; B.dx = dx; break;
      }
    });
    // Pieces below: a nearly empty page whose text sits at the very top continues the page before it.
    pages.forEach((B, bi) => {
      if (B.into != null || !bi || !B.items.length || B.items.length > 12 || !B.items.every(i => i.y > 760)) return;
      let ai = bi - 1; while (ai > 0 && pages[ai].into != null) ai = pages[ai].into;
      const A = pages[bi - 1].into != null ? pages[pages[bi - 1].into] : pages[bi - 1];
      if (!A.items.length) return;
      const minY = Math.min(...A.items.map(i => i.y));
      B.into = pages.indexOf(A); B.dy = minY - 12 - Math.max(...B.items.map(i => i.y));
    });
    // Merge, resolving chains, and drop the cut-off copies of text.
    const root = p => { let dx = 0, dy = 0, q = p; while (q.into != null) { dx += q.dx; dy += q.dy; q = pages[q.into]; } return { q, dx, dy }; };
    const depth = p => { let d = 0, q = p; while (q.into != null) { d++; q = pages[q.into]; } return d; };
    pages.slice().sort((a, b) => depth(b) - depth(a)).forEach(p => { if (p.into == null) return; const { q, dx, dy } = root(p);
      let moved = p.items.map(i => ({ ...i, x: i.x + dx, y: i.y + dy })).filter(i => i.x + (i.w || 0) > 0 && !q.items.some(o => same(o.y, i.y) && Math.abs(o.x - i.x) < 1.5 && o.s === i.s));
      // A piece below often repeats the row that was cut in half: keep only text the page doesn't already have.
      if (dy) moved = moved.filter(i => !q.items.some(o => Math.abs(o.x - i.x) < 1.5 && o.y < 160 && (o.s.startsWith(i.s) || i.s.startsWith(o.s))));
      q.items = q.items.filter(o => !moved.some(i => same(o.y, i.y) && Math.abs(o.x - i.x) < 1.5 && i.s.length > o.s.length && i.s.startsWith(o.s)));
      q.items.push(...moved.filter(i => i.x - dx >= 0 || !p.dx));
    });
    return pages.filter(p => p.into == null && p.items.length).map(p => ({ page: p.page, items: p.items }));
  }
  function pagesToRows(pages) { return pages.flatMap(p => itemsToRows(p.items)); }
  async function readPdf(data, pdfjs) {
    const pages = stitchPages(await pdfItems(data, pdfjs));
    const rows = pagesToRows(pages);
    const charCount = pages.reduce((a, p) => a + p.items.reduce((b, it) => b + it.s.trim().length, 0), 0);
    const panels = parsePanels(pages);
    const res = panels && panels.weeks.length ? panels : { ...parseTable(rows), layout: "table", maxes: [] };
    return { pages: pages.length, rows, charCount, ...res };
  }

  const api = { stitchPages, schemeText, parseScheme, parsePanels, coachCell, partition, itemsToRows, pagesToRows, parsePrescription, parseTable, matchExercise, splitLabel, restSec, numList, pdfItems, readPdf, loadPdfjs };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LLImport = api;
})(typeof window !== "undefined" ? window : globalThis);
