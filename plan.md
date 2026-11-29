# Bolkar Bujho — Round 2 build plan

**Deadline:** 30 Nov 2026, 23:59 IST (submission is final; drafts editable until Submit).
**Round 1 idea (locked, must be used):** *Bolkar Bujho* — a teacher-controlled spoken assessment loop for Hindi classrooms near Patna. A child answers a subtraction question aloud, the app asks one non-leading follow-up, repeats the skill with a second distinct item, and only then offers the teacher a **possible** pattern hypothesis. The teacher accepts or rejects it; only on acceptance does an intervention card appear. Not a tutor, not a proctor, not a score.

**Theme:** Inclusive education · **State:** Bihar.

## What gets submitted
1. Public GitHub repo `syedadeed/bolkar-bujho` — starts with `docker compose up`, no secret keys, `.env.example`.
2. YouTube demo ≤ 3:00 (public/unlisted), real product working.
3. Pitch deck PDF ≤ 30 pages / 10 MB, text-first: problem+solution, users+market, dependencies+risks, launch plan.
4. Optional live link (bonus): GitHub Pages, HTTPS (mic requires secure context).

## Product decisions
- **Voice engine (runtime):** two keyless paths —
  1. **Browser Web Speech API** (`hi-IN`) — free, works on Android Chrome. Default live path.
  2. **Seeded audio** — bundled clips + transcripts for a reliable, offline prototype demo. Clearly labelled `Prototype · seeded audio · no child data`.
  No third-party ASR account or API key anywhere in the runtime.
- **TTS:** bundled Hindi audio clips (generated at build time) + `speechSynthesis` fallback. No network needed.
- **No LLM in the decision loop.** Rules are deterministic and auditable — a feature for assessment. Three rules only: `SUBTRACTION_STRATEGY_PATTERN`, `PLACE_VALUE_PATTERN`, `UNCERTAIN_ASR`.
- **Privacy:** no raw audio stored; transcripts classified then discarded; store turn no., question id, answer category, explanation category, signal, retries. Teacher gate mandatory. Aliases only. "Delete class data".
- **Stack:** vanilla ES modules + IndexedDB + service worker (no npm, no build step, offline-first) served by a ~120-line zero-dependency Node server. Deliberate deviation from the R1 prompt's Next.js suggestion: the spec's own rule is "no network or cloud model as a single point of failure"; zero dependencies makes `docker compose up` deterministic and fast.

## Core flow (exact copy from R1 prompt)
Setup → Handover (`Suno, phir apne shabdon mein jawab do.`) → Q1 `45 mein se 27 ghataane par kitna bachega?` (20 s, replay, "Mujhe poora samajh nahi aaya") → child `22` → `Theek hai. Ab samjhao.` + follow-up → Q2 `62 mein se 38 ghataane par kitna bachega?` → `36` → teacher review card (`Two answers suggest a possible subtraction strategy pattern — review`) → accept → intervention (`Use 45 counters: exchange one ten for ten ones, then try 45 − 27 again.`) → `Turn complete · screen clears in 5 s` → wipe → next turn.

Failure states: low confidence/noise, untested Bhojpuri → UNCERTAIN not wrong, misheard-number confirm, silence/timeout, mic denied, offline, two failures → teacher review, teacher rejects → no recommendation.

## Engineering plan
- `public/core/numbers.js` — Devanagari/Latin digits + Hindi/Bhojpuri number words → int (incl. `pandra`).
- `public/core/nlu.js` — answer + explanation classifier, uncertainty markers, ASR confidence.
- `public/core/items.js` — item bank with correct/bug values, interventions.
- `public/core/engine.js` — turn state machine + signal rules + audit log.
- `public/core/store.js` — IndexedDB (classes/turns/attempts/reviews), seed, delete.
- `public/core/speech.js` — live Web Speech + Wispr proxy + seeded clips + TTS.
- `public/app.js` / `app.css` / `index.html` — screens.
- `server.js` — static + `/api/health` + `/api/transcribe` (Wispr proxy, key never reaches browser).
- `docker-compose.yml`, `Dockerfile`, `.env.example`, `README.md`.
- `deck/` — HTML deck → PDF (Chrome print).
- `demo/` — recorded tab video + audio mix + mux.

## Verification gates
- Fresh clone → `docker compose up` → `http://localhost:3000` shows the station screen, no keys, no `.env`.
- App works with network blocked (service worker + bundled audio).
- One wrong answer never produces a signal; uncertain never marked wrong; reject path works; station clears; summary only after 3 turns.
- Keyboard-only + screen-reader labels; 360 px phone and 1024 px tablet.
- Video ≤ 3:00, shows the real flow; deck PDF text-selectable.

## Subagent policy
One at a time, never parallel, each in its own git worktree under `/tmp/opencode/worktrees/`, with a self-contained brief; I review and merge by hand.
