# LiftLog 12

A rebuilt, program-driven version of LiftLog. It runs as an installable web app (PWA): no app store, works offline, opens full screen from your Home Screen.

## What's new vs V11
- **Today screen** that tells you what to do: today's workout from your weekly plan, with every weight already worked out.
- **Weights from your maxes**: each lift's target load = your max × the rep-max chart % (12 reps 65% … 2 reps 90%), adjusted for the training-block week and your daily check-in. No max yet? It uses your last session instead.
- **Maxes update themselves**: beat your estimated max on any set and it's raised, so next week's weights go up. PRs are flagged live and on the summary.
- **Training block**: a 4-week wave (Base 95% → Build 100% → Peak 104% → Deload 85% with fewer sets).
- **Effort taps**: mark a set Easy / Solid / Grind / Missed. Easy bumps the rest of your sets up; a missed set drops them 5%.
- **Calendar** with a weekly plan and one-off swaps, rest days, and past-day logging.
- **Supersets** (A1/A2) with short rest between the pair, auto warm-up sets for main barbell lifts, rest timer, plate math, exercise swaps.
- **Throws practice**: attempt-by-attempt marks, fouls, bests per implement.
- **Progress**: max board with trends, estimated-max chart per lift, weekly volume, throws bests, goals.
- All 301 exercises, 48 plans, warm-ups and cooldowns from V11 carried over.

## Your old data
If you upload these files to the **same GitHub Pages site** you use now, LiftLog 12 finds your V11 data automatically the first time it opens (sessions, saved maxes, custom plans, goals, custom exercises). You can also import an old V11 backup file from Settings → Import backup.

## Deploy (GitHub Pages)
1. In your LiftLog repository, delete the old files and upload everything in this folder (keep `.nojekyll`).
2. Wait a minute for Pages to publish, then open the site in Safari.

## Install on iPhone
Safari → Share → **Add to Home Screen** → Add. Open it from the icon.
Note: the Home Screen app keeps its own storage, separate from Safari. If your history doesn't appear in the installed app, export a backup in Safari (Settings → Export) and import it in the app.

## Import your coach's workout PDF (13.2)
Plan tab → **Import coach PDF** (or Settings). Pick the PDF your coach sent and LiftLog reads the table: day panels (Mon/Wed/Fri), Weeks 1–3, blocks, RIR targets, set-by-set reps and weights, and the training maxes in the header. You check and fix anything on one screen, then every day goes on your calendar as a coach lift. The coach's weights are used as written; blank weight boxes get LiftLog's suggestion from your last session. The PDF reader (pdf.js) ships inside the app, so it works offline. A scanned or photographed sheet has no text to read, so it needs the original PDF.

## Themes (13.3)
Settings → Theme: Dark, Light, Bears (navy and orange) or Valpo (Valparaiso brown and gold). The team colors live at the end of `styles.css`.
