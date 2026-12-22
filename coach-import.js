/* LiftLog — import a coach's workout PDF.
   Pick the PDF, check what was read (fix anything), and it becomes scheduled workouts on the calendar.
   Lives outside app.js and talks to it only through window.LiftLog. */
(() => {
  "use strict";
  const L = window.LiftLog, X = window.LLImport;
  if (!L || !X) return;
  const { esc } = L;
  const num = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  const pad = v => String(v).padStart(2, "0");
  const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pd = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, k) => { const d = pd(s); d.setDate(d.getDate() + k); return ds(d); };
  const keyOf = v => String(v || "").trim().toLowerCase();
  const fmtDate = s => pd(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  // Training-max labels used on coach sheets → the LiftLog exercise they belong to.
  const MAX_LABELS = { cl: "Power Clean", clean: "Power Clean", pc: "Power Clean", bsq: "Back Squat", sq: "Back Squat", squat: "Back Squat", bs: "Back Squat", ben: "Bench Press", be: "Bench Press", bench: "Bench Press", bp: "Bench Press", fsq: "Front Squat", fs: "Front Squat", dl: "Deadlift", dead: "Deadlift", sn: "Power Snatch", snatch: "Power Snatch", ohp: "Overhead Press", jerk: "Push Jerk", tbdl: "Trap Bar Deadlift", hpc: "Hang Power Clean" };
  const TM_WORD = { "Power Clean": /\bclean\b/i, "Back Squat": /\bsquat\b/i, "Bench Press": /\bbench\b/i, "Front Squat": /\bfront squat\b/i, "Deadlift": /\bdeadlift\b/i, "Power Snatch": /\bsnatch\b/i, "Overhead Press": /\b(overhead|military) press\b/i, "Push Jerk": /\bjerk\b/i, "Trap Bar Deadlift": /\btrap bar\b/i, "Hang Power Clean": /\bhang\b.*\bclean\b/i };
  const BODYWEIGHT_RE = /\b(stretch|iso|mobility|rotation|hang|plank|clock|bridge|walk|pogo|jump|hop|bound|skater|tap|ir|er|t-spine|90\/90|dead bug|bird dog|activation|band|carry)\b/i;

  let M = null; // the import being reviewed

  // Styles for the review screen (kept here so this add-on stays in one file).
  const css = document.createElement("style");
  css.textContent = `.coach-day{margin-top:12px}.coach-day.off{opacity:.5}.coach-day .toggle{margin-top:0;font-size:13px}.coach-date{width:auto;font-size:16px;padding:4px 8px;margin-left:6px}
    .coach-it{padding:8px 0;border-top:1px solid var(--line,rgba(127,127,127,.2))}.coach-it:first-of-type{border-top:0}.coach-it.off{opacity:.4}
    .coach-it .eyebrow{margin:6px 0 2px}.coach-it input{width:100%;font-size:16px;padding:8px 12px;min-height:0}.coach-it .coach-sets{margin-top:6px;font-variant-numeric:tabular-nums}
    .badtxt{color:var(--bad,#f87171);font-weight:600}`;
  document.head.appendChild(css);

  function libNames() { return L.exerciseList().map(e => e.name); }
  function mondayOf(date) { const d = pd(date).getDay(); return addDays(date, d === 0 ? 1 : 1 - d); }
  function dateFor(wi, day) {
    if (day.date) return day.date;
    const count = M.weeks[wi]?.days.length || 3;
    const pattern = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] }[count] || [1, 2, 3, 4, 5, 6, 0];
    const pos = M.weeks[wi] ? M.weeks[wi].days.indexOf(day) : (day.index || 1) - 1;
    const wd = day.weekday ?? pattern[pos >= 0 ? pos : (day.index || 1) - 1] ?? 1;
    return addDays(M.start, wi * 7 + (wd === 0 ? 6 : wd - 1));
  }
  function guessEquipment(name) {
    const t = name.toLowerCase();
    if (/\b(bike|erg|airdyne|assault|treadmill|sprint|run|jog|rower)\b/.test(t)) return "Cardio";
    if (/\b(db|dumbbell)/.test(t)) return "Dumbbell";
    if (/\b(kb|kettlebell)/.test(t)) return "Kettlebell";
    if (/\b(mb|med(icine)? ball)/.test(t)) return "Medicine Ball";
    if (/\b(ssb|safety bar|bb|barbell|squat|bench|deadlift|clean|snatch|jerk|press|row)\b/.test(t) && !/push-up/.test(t)) return /landmine/.test(t) ? "Landmine" : "Barbell";
    if (/\bcable\b/.test(t)) return "Cable";
    if (/\bmachine\b|leg extension|leg curl/.test(t)) return "Machine";
    if (BODYWEIGHT_RE.test(t)) return /\bband\b/.test(t) ? "Band" : "Bodyweight";
    return "Other";
  }

  /* ---------- step 1: pick a file ---------- */
  function openImport() {
    M = null;
    L.openSheet(`<div class="eyebrow">COACH'S PROGRAM</div><h3>Import a workout PDF</h3>
      <p class="muted small">Pick the PDF your coach sent (from Files, Mail or Messages: save it to Files first). LiftLog reads the table, shows you what it found to check, then puts each day on your calendar with the coach's sets, reps and weights.</p>
      <div id="coachPresets"></div>
      <label class="btn primary full filebtn">Choose PDF<input type="file" id="coachPdf" accept="application/pdf,.pdf"></label>
      <div id="coachStatus" class="muted small mt"></div>
      <p class="muted small mt">Blank weight boxes on the sheet get LiftLog's suggestion from what you lifted last time. Works offline after the first import.</p>`);
    // Sheets Claude has already turned into workouts (from screenshots) show up here as one tap.
    fetch("./coach/index.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : []).then(list => {
      const el = $("#coachPresets"); if (!el || !Array.isArray(list) || !list.length) return;
      el.innerHTML = `<div class="eyebrow mt">READY TO ADD</div>${list.slice().reverse().map(x => `<button class="card checkin" data-act="coach-preset" data-file="${esc(x.file)}"><div><h3>${esc(x.title)}</h3><p class="muted">${esc(x.note || "")}</p></div><span class="chev">›</span></button>`).join("")}<div class="eyebrow mt">OR FROM A PDF</div>`;
    }).catch(() => { });
  }
  async function loadPreset(file) {
    try { const res = await (await fetch("./" + file.replace(/^\.?\//, ""), { cache: "no-cache" })).json(); startReview(res, res.title || file); }
    catch (e) { L.toast("Couldn't load that sheet. Check your connection and try again."); }
  }

  async function readFile(file) {
    const st = $("#coachStatus");
    if (st) st.textContent = "Reading the PDF…";
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (String.fromCharCode(...buf.slice(0, 5)) !== "%PDF-") throw Object.assign(new Error("not a pdf"), { code: "notpdf" });
      const res = await X.readPdf(buf);
      if (res.charCount < 15) throw Object.assign(new Error("no text"), { code: "scan", detail: `${res.pages} page${res.pages === 1 ? "" : "s"}, ${res.charCount} characters` });
      if (!res.weeks.length) throw Object.assign(new Error("no table"), { code: "empty", res });
      startReview(res, file.name);
    } catch (e) {
      console.error(e);
      const msg = e.code === "notpdf" ? "That file isn't a PDF."
        : e.code === "scan" ? `This PDF has no readable text (${e.detail}). It's probably a picture of the sheet. Send Claude a screenshot and it can be added for you as a one-tap sheet.`
        : e.code === "empty" ? "I couldn't find a workout table in this PDF. Send it to Claude so the importer can learn this layout."
        : /import|fetch|module|load/i.test(String(e.message)) ? "The PDF reader didn't load. Connect to the internet once and try again."
        : "Something went wrong reading that PDF.";
      if ($("#coachStatus")) $("#coachStatus").innerHTML = `<span class="badtxt">${esc(msg)}</span>`; else L.toast(msg, 5000);
    }
  }

  /* ---------- step 2: review ---------- */
  function startReview(res, fileName) {
    const lib = libNames();
    const maxes = (res.maxes || []).map(m => ({ ...m, lift: MAX_LABELS[m.label.toLowerCase().replace(/[^a-z]/g, "")] || "" }));
    const tms = maxes.filter(m => m.lift);
    const weeks = res.weeks.map(w => ({
      label: w.label,
      days: w.days.map(d => ({
        label: d.label, weekday: d.weekday, index: d.index, on: d.on !== false, date: d.date || "",
        items: d.items.map(it => {
          const hit = X.matchExercise(it.name, lib);
          const scheme = it.sets.map(s => ({ reps: s.reps, pct: s.pct, weight: s.weight }));
          // Which training max a lift belongs to, so we can show "% of max" beside coach weights.
          const tm = tms.find(m => (TM_WORD[m.lift] || /^$/).test(it.name));
          return { on: true, name: it.name, coachName: it.name, libName: hit ? hit.name : "", scheme, notes: it.notes || "", section: it.section || it.group || "", sectionNote: it.sectionNote || "", rest: it.rest || 0, tm };
        })
      }))
    }));
    M = { res, fileName, weeks, wi: 0, start: mondayOf(L.today()), maxes, saveMaxes: true, clearOthers: res.weeks.some(w => w.days.some(d => d.weekday != null)) };
    renderReview();
  }

  function renderReview() {
    const w = M.weeks[M.wi];
    const total = M.weeks.reduce((a, x) => a + x.days.reduce((b, d) => b + d.items.length, 0), 0);
    const tms = M.maxes.filter(m => m.lift);
    const others = M.maxes.filter(m => !m.lift);
    const days = w.days.map((d, di) => `<div class="card coach-day ${d.on ? "" : "off"}">
        <div class="row between"><div><b>${esc(d.label)}</b> <input type="date" class="coach-date" data-ci="date" data-d="${di}" value="${dateFor(M.wi, d)}" aria-label="Date"></div>
        <label class="toggle small"><input type="checkbox" data-ci="day" data-d="${di}" ${d.on ? "checked" : ""}> Add</label></div>
        ${d.items.map((it, ii) => `<div class="coach-it ${it.on ? "" : "off"}">
          ${ii === 0 || d.items[ii - 1].section !== it.section ? `<div class="eyebrow mt">${esc(it.section || "")}</div>` : ""}
          <div class="row gap-s"><input class="grow" data-ci="name" data-d="${di}" data-i="${ii}" value="${esc(it.name)}" list="coachLib" aria-label="Exercise">
          <button class="icon-sm" data-act="coach-it-toggle" data-d="${di}" data-i="${ii}" aria-label="${it.on ? "Leave out" : "Put back"}">${it.on ? "✕" : "↺"}</button></div>
          <input class="coach-sets" data-ci="sets" data-d="${di}" data-i="${ii}" value="${esc(X.schemeText(it.scheme))}" aria-label="Sets">
          ${it.notes ? `<div class="muted small">${esc(it.notes)}${it.name !== it.coachName ? ` · sheet: ${esc(it.coachName)}` : ""}</div>` : it.name !== it.coachName ? `<div class="muted small">sheet: ${esc(it.coachName)}</div>` : ""}
        </div>`).join("")}
      </div>`).join("");
    L.openSheet(`<div class="eyebrow">CHECK THE IMPORT${M.res.phase ? ` · ${esc(M.res.phase)}` : ""}</div>
      <h3>${M.weeks.length} week${M.weeks.length > 1 ? "s" : ""}, ${total} exercises</h3>
      <p class="muted small">Sets read as <b>sets x reps@weight</b>, like <b>3x5@225</b> or <b>3@260, 3@270</b>. Leave the weight off and LiftLog suggests one. Fix anything that looks wrong.</p>
      ${tms.length ? `<label class="toggle"><input type="checkbox" id="coachMaxes" ${M.saveMaxes ? "checked" : ""}> Save training maxes: ${tms.map(m => `${esc(m.lift)} ${m.value}`).join(", ")}</label>` : ""}
      ${others.length ? `<p class="muted small">Also on the sheet: ${others.map(m => `${esc(m.label)} ${m.value}`).join(", ")}</p>` : ""}
      <label class="toggle"><input type="checkbox" id="coachClear" ${M.clearOthers ? "checked" : ""}> Take LiftLog's own lifts off the other days of these weeks (throws stay)</label>
      <label>${esc(M.weeks[0].label)} starts on Monday<input type="date" id="coachStart" value="${M.start}"></label>
      ${M.weeks.length > 1 ? `<div class="chips">${M.weeks.map((x, i) => `<button class="chip ${i === M.wi ? "on" : ""}" data-act="coach-week" data-i="${i}">${esc(x.label)}</button>`).join("")}</div>` : ""}
      ${days}
      <datalist id="coachLib">${libNames().map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      ${M.res.skipped?.length ? `<details class="muted small"><summary>${M.res.skipped.length} line${M.res.skipped.length > 1 ? "s" : ""} skipped</summary>${M.res.skipped.map(t => `<div>${esc(t)}</div>`).join("")}</details>` : ""}
      <div class="row gap mt"><button class="btn primary grow" data-act="coach-save">Add to calendar</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
  }

  function syncReview() {
    if (!M || !$("#coachStart")) return;
    M.start = mondayOf($("#coachStart").value || M.start);
    if ($("#coachMaxes")) M.saveMaxes = $("#coachMaxes").checked;
    if ($("#coachClear")) M.clearOthers = $("#coachClear").checked;
    const w = M.weeks[M.wi];
    $$("[data-ci]").forEach(el => {
      const d = w.days[num(el.dataset.d)]; if (!d) return;
      if (el.dataset.ci === "day") { d.on = el.checked; return; }
      if (el.dataset.ci === "date") { if (el.value && el.value !== dateFor(M.wi, d)) d.date = el.value; return; }
      const it = d.items[num(el.dataset.i)]; if (!it) return;
      if (el.dataset.ci === "name") it.name = el.value.trim() || it.coachName;
      if (el.dataset.ci === "sets") { const sc = X.parseScheme(el.value); if (sc.length) it.scheme = sc; }
    });
  }

  /* ---------- step 3: save ---------- */
  function whyFor(it) {
    const ws = it.scheme.map(s => num(s.weight)).filter(Boolean);
    if (!ws.length) return "";
    const lo = Math.min(...ws), hi = Math.max(...ws);
    const range = hi > lo ? `${lo}–${hi}` : `${lo}`;
    return it.tm && it.tm.value ? `Coach: ${range} (${Math.round(lo / it.tm.value * 100)}${hi > lo ? `–${Math.round(hi / it.tm.value * 100)}` : ""}% of ${it.tm.label} ${it.tm.value})` : `Coach: ${range}`;
  }

  function save() {
    syncReview();
    const S = L.state;
    const known = new Set(L.exerciseList().map(e => keyOf(e.name)));
    const replaced = new Set();
    let nDays = 0, nItems = 0, first = null;
    M.weeks.forEach((w, wi) => w.days.forEach(d => {
      const items = d.items.filter(it => it.on && it.name);
      if (!d.on || !items.length) return;
      const date = dateFor(wi, d);
      first = first && first < date ? first : date;
      const letters = {};
      const notes = [...new Set(items.map(it => it.sectionNote).filter(Boolean))];
      const workout = {
        id: "coach-" + L.uid(), name: `Coach ${DAYS[pd(date).getDay()]} (${w.label})`, category: "Coach", type: "lift", coach: true, builtIn: false,
        description: `From your coach's sheet${M.res.phase ? ` (${M.res.phase})` : ""}.${notes.length ? " " + notes.join(" ") : ""}`,
        duration: 75, tags: ["coach"], importedFrom: M.fileName, date,
        items: items.map(it => {
          if (!(it.section in letters)) letters[it.section] = String.fromCharCode(65 + Object.keys(letters).length);
          if (!known.has(keyOf(it.name))) { S.custom.exercises.push({ name: it.name, category: "Coach", equipment: guessEquipment(it.name) }); known.add(keyOf(it.name)); }
          nItems++;
          return { name: it.name, sets: it.scheme.length || 1, reps: String(it.scheme[0]?.reps || ""), scheme: it.scheme, rest: it.rest || S.settings.rest, notes: [it.section, it.notes].filter(Boolean).join(" · "), group: letters[it.section], noWarmup: true, why: whyFor(it), subs: [] };
        })
      };
      const prev = S.schedule[date];
      if (prev && String(prev).startsWith("coach-")) replaced.add(prev);
      S.custom.workouts.unshift(workout);
      S.schedule[date] = workout.id;
      nDays++;
    }));
    if (!nDays) return L.toast("Nothing to add: every day is turned off.");
    // The coach's program replaces LiftLog's own lifting on the other days of those weeks.
    if (M.clearOthers) for (let i = 0; i < M.weeks.length * 7; i++) {
      const d = addDays(M.start, i);
      if (Object.prototype.hasOwnProperty.call(S.schedule, d)) continue;
      const w = L.scheduledFor(d);
      if (w && w.type === "lift") S.schedule[d] = "";
    }
    // Drop older coach imports that are no longer on any day.
    const used = new Set([...Object.values(S.schedule), ...S.week]);
    S.custom.workouts = S.custom.workouts.filter(w => !(w.coach && replaced.has(w.id) && !used.has(w.id)));
    if (M.saveMaxes) M.maxes.filter(m => m.lift && m.value).forEach(m => L.setMax(m.lift, m.value, "tested"));
    L.save(true);
    L.closeSheet();
    L.render();
    L.toast(`Added ${nDays} workouts (${nItems} exercises) to your calendar.`, 4000);
    M = null;
  }

  Object.assign(L.actions, {
    "coach-import": openImport,
    "coach-week": b => { syncReview(); M.wi = num(b.dataset.i); renderReview(); },
    "coach-it-toggle": b => { syncReview(); const it = M.weeks[M.wi].days[num(b.dataset.d)].items[num(b.dataset.i)]; it.on = !it.on; renderReview(); },
    "coach-save": save,
    "coach-preset": b => loadPreset(b.dataset.file)
  });
  document.addEventListener("change", e => {
    if (e.target.id === "coachPdf" && e.target.files[0]) readFile(e.target.files[0]);
    if (e.target.id === "coachStart" && M) { syncReview(); renderReview(); }
    if ((e.target.dataset?.ci === "day" || e.target.dataset?.ci === "date") && M) { syncReview(); renderReview(); }
  });
  // Fill in coach weights that an earlier import left blank, from the ready-made sheet for the same days.
  // Only empty targets on workouts and on unlogged sets of a workout in progress are touched; logged sets never change.
  setTimeout(async () => {
    try {
      const S = L.state;
      const coach = S.custom.workouts.filter(w => w.coach && w.date && (w.items || []).some(it => (it.scheme || []).some(x => !num(x.weight))));
      if (!coach.length) return;
      const list = await (await fetch("./coach/index.json", { cache: "no-cache" })).json();
      let filled = 0;
      for (const entry of list) {
        const sheet = await (await fetch("./" + entry.file, { cache: "no-cache" })).json();
        sheet.weeks.forEach(wk => wk.days.forEach(d => {
          const w = coach.find(x => x.date === d.date); if (!w) return;
          const norm = v => keyOf(v).replace(/\s*\(.*\)\s*/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
          w.items.forEach((it, ii) => {
            const src = d.items.find(x => norm(x.name) === norm(it.name) || norm(x.name).startsWith(norm(it.name)) || norm(it.name).startsWith(norm(x.name))) || (d.items.length === w.items.length ? d.items[ii] : null);
            if (!src || !Array.isArray(it.scheme)) return;
            it.scheme.forEach((x, si) => { const sw = num(src.sets?.[si]?.weight); if (!num(x.weight) && sw) { x.weight = sw; filled++; } });
            if (S.draft && S.draft.workoutId === w.id) {
              const ex = S.draft.exercises.find(e => keyOf(e.name) === keyOf(it.name));
              ex && ex.sets.filter(t => t.type === "work").forEach((t, si) => { const sw = num(it.scheme[si]?.weight); if (sw && !t.done && !num(t.w)) { t.w = t.tw = sw; } });
            }
          });
        }));
      }
      if (filled) { L.save(true); L.render(); L.toast(`Filled in ${filled} coach weights.`, 4000); }
    } catch (e) { console.warn(e); }
  }, 1500);
  // Warm the PDF reader into the offline cache once the app is idle.
  setTimeout(() => { if (navigator.onLine) fetch("./vendor/pdfjs/pdf.worker.min.mjs").catch(() => { }); }, 8000);
})();
