// app.js — screens, state machine, and the handover between teacher and child.
// Everything runs on the device. No account, no key, no network in the flow.

import { getItem, itemsForTurn, FOLLOW_UP_HI, HANDOVER_HI, PATTERN_COPY } from "./core/items.js?v=3";
import { classifyAnswer, classifyExplanation, ANSWER_LABEL, EXPLANATION_LABEL, isLowConfidence } from "./core/nlu.js?v=3";
import { createTurn, addAttempt, evaluateSignal, acceptHypothesis, rejectHypothesis, completeTurn, classSummary } from "./core/engine.js?v=3";
import { store } from "./core/store.js?v=3";
import { speech, warmVoices } from "./core/speech.js?v=3";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const ICON = {
  mic: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>`,
  replay: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10a8 8 0 1 1 2 7"/><path d="M4 4v6h6"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9 17.5 20 6.5"/></svg>`,
  x: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 7.6-7 10-4-2.4-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>`,
  wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.3M19 12a10 10 0 0 0-3-1.9M12 19h.01"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg>`,
  door: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h9"/></svg>`,
  users: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14.4a5.5 5.5 0 0 1 3 5.6"/></svg>`,
};

const state = {
  view: "home",
  mode: "seeded",
  cls: null,
  turns: [],
  queueIndex: 0,
  turn: null,
  itemIndex: 0,
  listening: false,
  speaking: false,
  interim: "",
  level: 0,
  error: null,
  retries: 0,
  busy: false,
  timerLeft: 20,
  timerId: null,
  countdown: 5,
  countdownId: null,
  toast: null,
  toastId: null,
  confirmValue: null,
};

/* ---------------- boot ---------------- */

async function boot() {
  warmVoices();
  try {
    state.cls = await store.ensureClass();
    state.turns = await store.all("turns");
  } catch {
    state.cls = { id: "class-patna-5", name: "Patna · Class 5", aliases: ["Pooja", "Arjun", "Meena"] };
    state.turns = [];
  }
  if (!speech.liveSupported) state.mode = "seeded";
  window.addEventListener("online", () => { render(); toast("Back online. The flow still runs on the device."); });
  window.addEventListener("offline", () => { render(); toast("Offline. Bundled audio and local rules are being used."); });
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  render();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

/* ---------------- helpers ---------------- */

function currentItem() {
  return getItem(state.turn.items[state.itemIndex]);
}
function alias() {
  return state.cls.aliases[state.queueIndex % state.cls.aliases.length];
}
function completedTurns() {
  return state.turns.filter((t) => t.status === "complete");
}
function summary() {
  return classSummary(state.turns);
}
function announce(msg) {
  const live = $("#live");
  if (live) live.textContent = msg;
}
function toast(msg) {
  clearTimeout(state.toastId);
  state.toast = msg;
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = msg;
  document.body.append(el);
  state.toastId = setTimeout(() => el.remove(), 3600);
}
function stopTimer() {
  clearInterval(state.timerId);
  state.timerId = null;
}
function stopCountdown() {
  clearInterval(state.countdownId);
  state.countdownId = null;
}
function surfaceFor(view) {
  return ["handover", "question", "followup", "done"].includes(view) ? "child" : "paper";
}

/* ---------------- render ---------------- */

function render() {
  const surface = surfaceFor(state.view);
  document.body.dataset.surface = surface;
  const app = $("#app");
  app.className = `app ${surface === "child" ? "surface-child" : ""}`;
  app.innerHTML = `${topbar()}${viewFor(state.view)}`;
  const live = document.createElement("p");
  live.id = "live";
  live.className = "sr-only";
  live.setAttribute("aria-live", "polite");
  app.append(live);
  requestAnimationFrame(() => {
    const target = $(".page-in");
    if (target) target.classList.add("in");
  });
}

function topbar() {
  if (surfaceFor(state.view) === "child") {
    return `<header class="shell topbar">
      <div class="brand" style="margin-right:auto">
        <span class="brand-mark" aria-hidden="true">अ</span>
        <span class="wordmark">Bolkar Bujho<small>Turn ${state.turn?.turnNo ?? 1} · ${esc(alias())}</small></span>
      </div>
      <div class="topbar-meta">
        <span class="chip is-quiet">${state.mode === "seeded" ? "Seeded audio" : "Live mic"}</span>
        <button class="icon-btn" data-action="exit-child" aria-label="Teacher: pause and return to the station" title="Teacher">${ICON.door}</button>
      </div>
    </header>`;
  }
  const modeLabel = state.mode === "seeded" ? "Seeded audio" : "Live mic";
  const offline = !navigator.onLine;
  return `<header class="shell topbar">
    <a class="brand" href="#" data-action="home" aria-label="Bolkar Bujho, station">
      <span class="brand-mark" aria-hidden="true">अ</span>
      <span class="wordmark">Bolkar Bujho<small>A spoken assessment station</small></span>
    </a>
    <div class="topbar-meta">
      ${offline ? `<span class="chip is-warn">Offline · demo mode</span>` : ""}
      <span class="chip optional">Prototype · no child data</span>
      <button class="chip ${state.mode === "live" ? "is-live" : ""}" data-action="toggle-mode" aria-label="Voice input: ${modeLabel}. Change mode">${modeLabel}</button>
      <button class="icon-btn" data-action="open-about" aria-label="About this prototype">${ICON.info}</button>
      <button class="icon-btn" data-action="open-data" aria-label="Data and privacy">${ICON.shield}</button>
    </div>
  </header>`;
}

function viewFor(view) {
  switch (view) {
    case "handover": return handoverView();
    case "question": return questionView(false);
    case "followup": return questionView(true);
    case "review": return reviewView();
    case "intervention": return interventionView();
    case "done": return doneView();
    case "summary": return summaryView();
    default: return homeView();
  }
}

/* ---------------- home ---------------- */

function homeView() {
  const s = summary();
  const queue = state.cls.aliases.map((name, i) => {
    const isNext = i === state.queueIndex;
    const done = i < state.queueIndex;
    return `<div class="queue-row ${isNext ? "is-next" : ""}">
      <span class="idx">${String(i + 1).padStart(2, "0")}</span>
      <span class="who">${esc(name)}</span>
      <span class="state">${done ? "Turn complete" : isNext ? "Next · about 90 s" : "Queued"}</span>
    </div>`;
  }).join("");

  return `<main id="main" class="shell layout page-in">
    <aside class="rail" aria-hidden="true">
      <span class="punch"></span>
      <span class="folio">01</span>
      <span class="vertical">Patna · Class 5 · Maths</span>
      <span class="punch"></span>
    </aside>

    <div class="home-grid">
      <div>
        <p class="eyebrow">Inclusive education · Bihar</p>
        <h1 class="display">Not every wrong answer<br />is a <em>wrong idea.</em></h1>
        <p class="lede">A child says the answer out loud. The station asks one follow-up, then one more item. You get a hypothesis — never a label — and you decide what happens next.</p>
      </div>

      <section class="station" aria-labelledby="station-title">
        <div class="station-top">
          <div class="station-turn"><b>${String(state.queueIndex + 1).padStart(2, "0")}</b><span>Turn of ${state.cls.aliases.length}</span></div>
          <div class="station-who">
            <span class="label">Hand the tablet to</span>
            <span class="name">${esc(alias())} <small>alias · no real name stored</small></span>
          </div>
        </div>
        <div class="station-body">
          <h2 id="station-title">Subtraction with borrowing. One child, one station.</h2>
          <p>Two items, two spoken answers, one follow-up. The station clears itself between children. About 90 seconds.</p>
          <div class="station-actions">
            <button class="btn btn-primary btn-lg" data-action="start-turn">Start turn ${state.queueIndex + 1} ${ICON.arrow}</button>
            ${s.ready ? `<button class="btn btn-quiet" data-action="open-summary">Class summary</button>` : `<button class="btn btn-quiet" data-action="open-about">How the rules work</button>`}
          </div>
          <p class="station-note">${ICON.shield} Works offline · bundled audio · no child data leaves this tablet</p>
        </div>
        <div class="queue" aria-label="Turn queue">${queue}</div>
      </section>

      ${state.turn ? `<div class="banner">${ICON.info}<span>A turn was in progress. <button class="text-link" data-action="resume-turn">Resume it</button></span></div>` : ""}
    </div>

    <aside class="side">
      <section class="panel" aria-labelledby="how-title">
        <div class="panel-head"><span id="how-title">The loop</span><span class="marker"></span></div>
        <div class="panel-body">
          <div class="steps">
            <div class="step"><span class="n">01</span><div><b>Hand over</b><span>The child answers aloud. No typing, no reading a form.</span></div></div>
            <div class="step"><span class="n">02</span><div><b>Ask why</b><span>One non-leading follow-up: “How did you subtract the ones?”</span></div></div>
            <div class="step"><span class="n">03</span><div><b>Check again</b><span>A second, distinct item with the same skill demand.</span></div></div>
            <div class="step"><span class="n">04</span><div><b>You decide</b><span>Accept the hypothesis, or reject it. Nothing is shown to the child.</span></div></div>
          </div>
        </div>
      </section>

      <section class="panel" aria-labelledby="station-meta">
        <div class="panel-head"><span id="station-meta">This station</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <dl class="kv">
            <dt>Skill</dt><dd>Subtraction, borrowing</dd>
            <dt>Language</dt><dd>Hindi + 2 tested Bhojpuri phrases</dd>
            <dt>Device</dt><dd>One shared tablet</dd>
            <dt>Network</dt><dd>${navigator.onLine ? "Online, not required" : "Offline · local rules"}</dd>
            <dt>Turns done</dt><dd class="mono">${String(completedTurns().length).padStart(2, "0")}</dd>
          </dl>
        </div>
      </section>

      <section class="panel" aria-labelledby="stored-title">
        <div class="panel-head"><span id="stored-title">What is stored</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note"><strong>Categories, not recordings</strong>Turn number, question id, answer category, signal, retry count. No audio. No transcript. No real names. Delete it from the shield button.</p>
        </div>
      </section>
    </aside>
  </main>`;
}

/* ---------------- handover ---------------- */

function handoverView() {
  const item = currentItem();
  return `<main id="main" class="shell page-in">
    <div class="handover">
      <span class="turn-tag">Turn ${state.turn.turnNo} of ${state.cls.aliases.length} · Hand the tablet to the child</span>
      <h1>टैबलेट ${esc(alias())} को दें।<small>Give the tablet to ${esc(alias())}</small></h1>
      <p>एक सवाल। एक और सवाल। बस इतना।<br />One question, one follow-up, one more item.</p>
      <button class="btn" data-action="begin-question">${ICON.mic} शुरू करें · Start</button>
      <p class="micro">सुनो, फिर अपने शब्दों में जवाब दो।</p>
      <div class="child-actions">
        <button class="btn" data-action="exit-child">${ICON.door} Teacher: pause</button>
      </div>
    </div>
  </main>`;
}

/* ---------------- question ---------------- */

function questionView(isFollowUp) {
  const item = currentItem();
  const q = isFollowUp ? FOLLOW_UP_HI : item.questionHi;
  const chapter = isFollowUp ? "अब समझाओ" : `अध्याय ३ · घटाना`;
  const timer = state.timerLeft;
  return `<main id="main" class="shell page-in">
    <div class="child-wrap">
      <div class="child-main">
        <span class="chapter">${chapter}</span>
        <h1 class="question-hi" id="question">${esc(q)}</h1>
        ${isFollowUp ? "" : `<div class="equation" aria-label="${item.a} minus ${item.b} equals what?">${item.a} − ${item.b} <span class="blank">?</span></div>`}

        <div class="orb-wrap">
          <button class="orb ${state.listening ? "listening" : ""} ${state.speaking ? "speaking" : ""}" data-action="listen" aria-label="Speak your answer" ${state.listening || state.speaking ? "disabled" : ""}>
            ${ICON.mic}
          </button>
          <span class="orb-label">${state.listening ? "सुन रहे हैं…" : state.speaking ? "सुनिए…" : "बोलिए"}</span>
          <span class="orb-hint">${state.listening ? "बोलिए, हम सुन रहे हैं" : "माइक दबाएँ, फिर ज़ोर से बोलिए"}</span>
          <div class="wave" id="wave" aria-hidden="true">${Array.from({ length: 21 }, (_, i) => `<i style="height:${6 + ((i * 7) % 14)}px"></i>`).join("")}</div>
        </div>

        <div class="transcript" id="transcript" aria-live="polite">${state.interim ? `<span class="quote">“${esc(state.interim)}”</span><span class="caret"></span>` : ""}</div>

        ${state.error ? `<div class="banner mt-16" role="alert">${ICON.wifi}<span>${esc(state.error)}</span></div>` : ""}

        <div class="child-actions">
          <button class="btn" data-action="replay">${ICON.replay} फिर सुनिए</button>
          <button class="btn" data-action="simplify">मुझे पूरा समझ नहीं आया</button>
          <button class="btn" data-action="teacher-pick">शिक्षक: जवाब चुनें</button>
        </div>
      </div>

      <div class="child-foot">
        <span>${state.turn.turnNo}/${state.cls.aliases.length} · ${esc(alias())}</span>
        <span class="timerbar" aria-hidden="true"><i id="timer-fill" style="width:${(timer / 20) * 100}%"></i></span>
        <span id="timer-num">${String(timer).padStart(2, "0")}s</span>
      </div>
    </div>
  </main>`;
}

/* ---------------- review ---------------- */

function evidenceRows() {
  return state.turn.attempts.map((a) => {
    const item = getItem(a.itemId);
    const said = a.answer.value == null ? "—" : a.answer.value;
    const expl = a.explanation ? EXPLANATION_LABEL[a.explanation.kind] : "No explanation";
    const hot = ["SUBTRACTION_STRATEGY", "PLACE_VALUE"].includes(a.answer.kind);
    return `<div class="evidence-row">
      <span class="eq">${item.equation}</span>
      <span class="said">said <b>${said}</b><small>${esc(expl)}${a.retries ? ` · ${a.retries} retry` : ""}</small></span>
      <span class="tag ${hot ? "hot" : ""}">${ANSWER_LABEL[a.answer.kind]}</span>
    </div>`;
  }).join("");
}

function reviewView() {
  const sig = state.turn.signal;
  const copy = PATTERN_COPY[sig.code];
  const actionable = sig.code !== "NO_PATTERN" && sig.code !== "UNCERTAIN_ASR";
  return `<main id="main" class="shell layout page-in">
    <aside class="rail" aria-hidden="true"><span class="punch"></span><span class="folio">02</span><span class="vertical">Teacher review · ${esc(alias())}</span><span class="punch"></span></aside>
    <div>
      <div class="review-head">
        <div>
          <p class="eyebrow">Turn ${state.turn.turnNo} of ${state.cls.aliases.length} · Teacher review</p>
          <h2>${esc(sig.teacher)}</h2>
        </div>
        <span class="stamp">Hypothesis<br />not a diagnosis</span>
      </div>

      <div class="evidence" aria-label="Two responses">${evidenceRows()}</div>

      <details class="why">
        <summary>Why this appeared</summary>
        <p><b>${esc(copy.short)}.</b> ${esc(copy.detail)}</p>
        <p>Rule <code>${esc(sig.code)}</code> fires only when two <em>distinct</em> items produce the same answer category${sig.strength === "supported" ? " and the explanation names the same move" : ""}. One wrong answer alone never fires it. Unclear speech is recorded as unclear, never as wrong.</p>
        <p class="muted">Evidence: ${sig.evidence.map((e) => `${esc(e.answerKind.toLowerCase().replaceAll("_", " "))}`).join(" · ")}</p>
      </details>

      ${actionable ? `<div class="decision">
        <div class="btn-row">
          <button class="btn btn-primary" data-action="accept">${ICON.check} Use this teaching hypothesis</button>
          <button class="btn" data-action="reject">${ICON.x} Not enough evidence</button>
        </div>
        <p class="decision-note">Accepting shows one activity on the next screen. Rejecting keeps the evidence and ends the turn with no recommendation. Nothing is shown to the child either way.</p>
      </div>` : `<div class="decision">
        <div class="banner">${ICON.info}<span>${sig.code === "UNCERTAIN_ASR" ? "Speech was unclear. No hypothesis is offered, and nothing is marked wrong." : "Not enough consistent evidence yet. No hypothesis is offered."}</span></div>
        <div class="btn-row">
          <button class="btn btn-primary" data-action="done-turn">Close this turn</button>
          <button class="btn btn-quiet" data-action="home">Back to station</button>
        </div>
      </div>`}
    </div>

    <aside class="side">
      <section class="panel">
        <div class="panel-head"><span>What you are seeing</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note">Two individual attempts, not a test. The card appears only after two distinct items. It is a possible strategy, not a claim about the child.</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><span>Next</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note">${actionable ? "If you accept, you get one concrete activity and a caveat: a follow-up does not prove understanding. A new item is needed to test transfer." : "Close the turn. The station clears and the next child can start."}</p>
        </div>
      </section>
    </aside>
  </main>`;
}

/* ---------------- intervention ---------------- */

function interventionView() {
  const iv = state.turn.intervention;
  const item = getItem(state.turn.items[0]);
  return `<main id="main" class="shell layout page-in">
    <aside class="rail" aria-hidden="true"><span class="punch"></span><span class="folio">03</span><span class="vertical">One activity · one turn</span><span class="punch"></span></aside>
    <div>
      <p class="eyebrow">Accepted hypothesis · one activity</p>
      <h1 class="display" style="font-size:clamp(30px,4vw,46px);max-width:24ch">One thing to try tomorrow.</h1>
      <p class="lede" style="margin-top:12px">Keep it to one activity. Change the words if you like — they are yours, not the app’s.</p>

      <div class="intervention">
        <div class="head"><span>Intervention · ${esc(PATTERN_COPY[state.turn.signal.code].short)}</span><span>Editable</span></div>
        <div class="counters" aria-hidden="true">
          ${Array.from({ length: 4 }, () => `<i class="ten"></i>`).join("")}
          <span class="sep"></span>
          ${Array.from({ length: 5 }, () => `<i></i>`).join("")}
        </div>
        <label class="sr-only" for="iv-text">Intervention text</label>
        <textarea id="iv-text" rows="3">${esc(iv.en)}</textarea>
        <div class="foot"><span>बच्चे के लिए: ${esc(iv.hi)}</span></div>
      </div>

      <p class="caveat">Follow-up does not prove understanding; a new item is needed to test transfer.</p>

      <div class="btn-row mt-24">
        <button class="btn btn-primary" data-action="done-turn">${ICON.check} Done · clear station</button>
        <button class="btn" data-action="copy-intervention">${ICON.copy} Copy to notes</button>
      </div>
    </div>

    <aside class="side">
      <section class="panel">
        <div class="panel-head"><span>The rule behind it</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note">${esc(PATTERN_COPY[state.turn.signal.code].detail)}</p>
          <p class="privacy-note mt-16"><strong>Item</strong>${item.a} − ${item.b} = ${item.answer}. The activity uses the same item so the child can see the exchange, not a new trick.</p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><span>After this</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note">The station clears in 5 seconds. The next child starts with a fresh pair of items. Nothing from this turn is shown to them.</p>
        </div>
      </section>
    </aside>
  </main>`;
}

/* ---------------- done ---------------- */

function doneView() {
  const next = state.cls.aliases[(state.queueIndex + 1) % state.cls.aliases.length];
  return `<main id="main" class="shell page-in">
    <div class="done-wrap">
      <div>
        <span class="chapter" style="justify-content:center">Turn complete</span>
        <div class="count" id="countdown">${state.countdown}</div>
        <h1>स्क्रीन साफ़ हो रही है…</h1>
        <p>Screen clears in ${state.countdown} s · next: ${esc(next)}</p>
        <div class="child-actions">
          <button class="btn" data-action="finish-now">Clear now</button>
        </div>
        <p class="micro" style="margin-top:22px;color:var(--chalk-mute);font:500 10px/1.6 var(--mono);letter-spacing:.12em;text-transform:uppercase">No answers are shown to the next child</p>
      </div>
    </div>
  </main>`;
}

/* ---------------- summary ---------------- */

function summaryView() {
  const s = summary();
  const rows = state.turns
    .filter((t) => t.status === "complete")
    .slice()
    .reverse()
    .map((t) => `<tr>
      <td class="num">${String(t.turnNo).padStart(2, "0")}</td>
      <td>${esc(PATTERN_COPY[t.signal?.code ?? "NO_PATTERN"].short)}</td>
      <td class="muted">${t.review?.decision === "accept" ? "Accepted" : t.review?.decision === "reject" ? "Rejected" : "—"}</td>
      <td class="num muted">${t.attempts?.length ?? 0}</td>
    </tr>`).join("");
  return `<main id="main" class="shell layout page-in">
    <aside class="rail" aria-hidden="true"><span class="punch"></span><span class="folio">04</span><span class="vertical">Class summary · counts only</span><span class="punch"></span></aside>
    <div>
      <p class="eyebrow">Class summary · after ${s.turns} turns</p>
      <h1 class="display" style="font-size:clamp(32px,4.4vw,52px)">What the class showed.</h1>
      <p class="lede" style="margin-top:12px">Counts, not labels. No ranking, no per-child history, no permanent record. This is a teaching aid, not an assessment of a child.</p>

      <div class="big-counts mt-24">
        <div><b>${s.turns}</b><span>Turns complete</span></div>
        <div><b>${s.accepted}</b><span>Hypotheses accepted</span></div>
        <div><b>${s.patterns.UNCERTAIN_ASR ?? 0}</b><span>Unclear speech</span></div>
      </div>

      <table class="summary-table mt-24">
        <thead><tr><th>Turn</th><th>Signal</th><th>Your decision</th><th style="text-align:right">Items</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="4" class="muted">No completed turns yet.</td></tr>`}</tbody>
      </table>

      <p class="caveat mt-24">A pattern is a hypothesis, not a diagnosis. This summary is cleared when you delete class data.</p>

      <div class="btn-row mt-24">
        <button class="btn btn-primary" data-action="home">Back to station</button>
        <button class="btn" data-action="open-data">${ICON.trash} Delete class data</button>
      </div>
    </div>
    <aside class="side">
      <section class="panel">
        <div class="panel-head"><span>Read this carefully</span><span class="marker"></span></div>
        <div class="panel-body tight">
          <p class="privacy-note">Three turns is not a class. Use the summary to decide what to reteach, not to decide what a child can do. The prototype deliberately withholds a class view until at least three individual turns are complete.</p>
        </div>
      </section>
    </aside>
  </main>`;
}

/* ---------------- flow ---------------- */

function startTurn() {
  speech.stop();
  const items = itemsForTurn(state.queueIndex);
  state.turn = createTurn({
    turnNo: state.queueIndex + 1,
    alias: alias(),
    items,
    classId: state.cls.id,
    mode: state.mode,
  });
  state.itemIndex = 0;
  state.retries = 0;
  state.interim = "";
  state.error = null;
  state.view = "handover";
  announce(`Turn ${state.turn.turnNo}. Hand the tablet to ${alias()}.`);
  render();
}

async function beginQuestion() {
  state.view = "question";
  state.speaking = true;
  render();
  announce(`Question: ${currentItem().questionHi}`);
  await speech.say(`q_${currentItem().a}_${currentItem().b}`, currentItem().questionHi);
  state.speaking = false;
  if (state.view !== "question") return;
  render();
  startTimer();
}

function startTimer() {
  stopTimer();
  state.timerLeft = 20;
  updateTimer();
  state.timerId = setInterval(() => {
    state.timerLeft -= 1;
    updateTimer();
    if (state.timerLeft <= 0) {
      stopTimer();
      if (state.listening) finishListening({ text: "", confidence: 0, error: "timeout" });
      else if (state.view === "question" || state.view === "followup") {
        state.error = "Koi jawab nahi aaya. Dobara koshish karein, ya teacher jawab chune.";
        render();
      }
    }
  }, 1000);
}

function updateTimer() {
  const fill = $("#timer-fill");
  const num = $("#timer-num");
  if (fill) fill.style.width = `${Math.max(0, (state.timerLeft / 20) * 100)}%`;
  if (num) num.textContent = `${String(Math.max(0, state.timerLeft)).padStart(2, "0")}s`;
}

async function onListen() {
  if (state.listening || state.busy) return;
  state.error = null;
  state.interim = "";
  state.listening = true;
  render();
  announce("Listening.");
  if (state.mode === "seeded") return seededListening();
  return liveListening();
}

async function seededListening() {
  const item = currentItem();
  const isAnswer = state.view === "question";
  const strategyBug = Object.keys(item.bugs).find((k) => item.bugs[k] === "SUBTRACTION_STRATEGY");
  const seededValue = strategyBug ? Number(strategyBug) : Object.keys(item.bugs).length ? Number(Object.keys(item.bugs)[0]) : item.answer;
  const text = isAnswer ? String(seededValue) : "maine bade mein se chhota ghata diya";
  const clip = isAnswer
    ? item.id === "sub-45-27"
      ? "answer_22"
      : item.id === "sub-62-38"
        ? "answer_36"
        : null
    : "explain";
  const conf = isAnswer ? 0.94 : 0.9;

  state.listening = true;
  render();
  await speech.say(clip, text);
  await typeInterim(text);
  await wait(420);

  if (isAnswer) {
    const answer = classifyAnswer(text, item, { confidence: conf });
    state.pendingAnswer = answer;
    state.view = "followup";
    state.interim = "";
    state.error = null;
    state.speaking = true;
    state.listening = false;
    render();
    await speech.say("praise", "Theek hai. Ab samjhao.");
    await speech.say("followup", FOLLOW_UP_HI);
    state.speaking = false;
    render();
    startTimer();
    announce("Follow-up: how did you subtract the ones?");
    return;
  }

  const explanation = classifyExplanation(text);
  const answer = state.pendingAnswer ?? { kind: "UNCERTAIN", value: null, confidence: 0 };
  recordAttempt(answer, explanation);
  state.listening = false;
  state.interim = "";
  return advanceAfterAnswer();
}

async function liveListening() {
  const result = await speech.listen({
    lang: "hi-IN",
    timeoutMs: 20000,
    onInterim: (text) => {
      state.interim = text;
      paintTranscript(text);
    },
    onLevel: (level) => {
      state.level = level;
      paintWave(level);
    },
  });
  finishListening(result);
}

async function typeInterim(text) {
  state.interim = "";
  for (let i = 0; i < text.length; i += 1) {
    if (!state.listening) return;
    state.interim = text.slice(0, i + 1);
    paintTranscript(state.interim);
    await wait(38);
  }
}

function paintTranscript(text) {
  const el = $("#transcript");
  if (!el) return;
  el.innerHTML = text ? `<span class="quote">“${esc(text)}”</span><span class="caret"></span>` : "";
}

function paintWave(level) {
  const bars = document.querySelectorAll("#wave i");
  bars.forEach((bar, i) => {
    const wobble = 0.55 + 0.45 * Math.sin((i / bars.length) * Math.PI);
    bar.style.height = `${6 + Math.round(level * 46 * wobble)}px`;
  });
}

async function finishListening(result) {
  if (!state.listening) return;
  state.listening = false;
  stopTimer();
  const item = currentItem();
  const isAnswer = state.view === "question";

  if (result.error === "not-allowed" || result.error === "service-not-allowed") {
    state.mode = "seeded";
    state.error = "Microphone is off. The teacher can pick the answer, or switch to seeded audio.";
    render();
    return;
  }
  if (result.error === "unsupported") {
    state.mode = "seeded";
    state.error = "Live speech is not available in this browser. Seeded audio is on.";
    render();
    return;
  }
  if (result.error === "no-speech" || result.error === "timeout") {
    state.retries += 1;
    state.error = "Sunai nahi diya. Phir se boliye.";
    announce("We did not hear that. Please say it again.");
    render();
    if (state.retries >= 2) {
      recordAttempt({ kind: "UNCERTAIN", value: null, confidence: 0 }, null);
      return advanceAfterAnswer();
    }
    return;
  }

  if (isAnswer) {
    const answer = classifyAnswer(result.text, item, { confidence: result.confidence });
    if (answer.kind === "REPEAT_REQUEST") {
      state.error = "Sawaal dobara suniye, phir boliye.";
      render();
      await speech.say(`q_${item.a}_${item.b}`, item.questionHi);
      startTimer();
      return;
    }
    if (answer.kind === "UNPARSED" || (isLowConfidence(result.confidence) && answer.kind !== "UNCERTAIN")) {
      state.retries += 1;
      state.error = "Kya aapne kuch kaha? Phir se, zara dheere.";
      render();
      if (state.retries >= 2) {
        recordAttempt({ kind: "UNCERTAIN", value: null, confidence: result.confidence }, null);
        return advanceAfterAnswer();
      }
      return;
    }
    state.retries = 0;
    state.pendingAnswer = answer;
    state.view = "followup";
    state.interim = "";
    state.error = null;
    state.speaking = true;
    render();
    await speech.say("praise", "Theek hai. Ab samjhao.");
    await speech.say("followup", FOLLOW_UP_HI);
    state.speaking = false;
    render();
    startTimer();
    announce("Follow-up: how did you subtract the ones?");
    return;
  }

  // explanation
  const explanation = classifyExplanation(result.text);
  const answer = state.pendingAnswer ?? { kind: "UNCERTAIN", value: null, confidence: 0 };
  recordAttempt(answer, explanation);
  return advanceAfterAnswer();
}

function recordAttempt(answer, explanation) {
  addAttempt(state.turn, {
    itemId: currentItem().id,
    answer,
    explanation,
    retries: state.retries,
    source: state.mode,
  });
  state.pendingAnswer = null;
  state.retries = 0;
}

async function advanceAfterAnswer() {
  state.interim = "";
  state.error = null;
  if (state.itemIndex === 0) {
    state.itemIndex = 1;
    state.view = "question";
    state.speaking = true;
    render();
    announce("One more question.");
    await speech.say("second", "Ek aur sawaal.");
    await speech.say(`q_${currentItem().a}_${currentItem().b}`, currentItem().questionHi);
    state.speaking = false;
    render();
    startTimer();
    return;
  }
  const signal = evaluateSignal(state.turn);
  state.view = "review";
  state.speaking = false;
  render();
  announce(signal.teacher);
}

function accept() {
  const item = getItem(state.turn.items[0]);
  acceptHypothesis(state.turn, item);
  state.view = "intervention";
  render();
  announce("Hypothesis accepted. One activity is ready.");
}

function reject() {
  rejectHypothesis(state.turn);
  state.view = "review";
  render();
  toast("Kept as evidence. No recommendation was made.");
  finishTurn();
}

async function finishTurn() {
  completeTurn(state.turn);
  state.turn.step = "done";
  try {
    await store.put("turns", state.turn);
    state.turns = await store.all("turns");
  } catch {}
  state.queueIndex = (state.queueIndex + 1) % state.cls.aliases.length;
  state.view = "done";
  state.countdown = 5;
  render();
  stopCountdown();
  state.countdownId = setInterval(() => {
    state.countdown -= 1;
    const el = $("#countdown");
    const p = $(".done-wrap p");
    if (el) el.textContent = String(Math.max(0, state.countdown));
    if (p) p.textContent = `Screen clears in ${Math.max(0, state.countdown)} s · next: ${state.cls.aliases[state.queueIndex]}`;
    if (state.countdown <= 0) {
      stopCountdown();
      clearStation();
    }
  }, 1000);
}

function clearStation() {
  stopCountdown();
  speech.stop();
  state.turn = null;
  state.interim = "";
  state.error = null;
  state.pendingAnswer = null;
  state.itemIndex = 0;
  state.retries = 0;
  state.view = summary().ready ? "summary" : "home";
  render();
}

/* ---------------- dialogs ---------------- */

function openSheet(title, bodyHtml, footHtml = "") {
  const old = $("#sheet");
  if (old) old.remove();
  const d = document.createElement("dialog");
  d.id = "sheet";
  d.innerHTML = `<div class="dialog-head"><span>${esc(title)}</span><button class="icon-btn" data-action="close-sheet" aria-label="Close">${ICON.x}</button></div>
    <div class="dialog-body">${bodyHtml}</div>${footHtml ? `<div class="dialog-foot">${footHtml}</div>` : ""}`;
  document.body.append(d);
  d.showModal();
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close();
  });
}

function openData() {
  const turns = completedTurns().length;
  openSheet(
    "Data and privacy",
    `<p><b>${turns} completed turn${turns === 1 ? "" : "s"}</b> stored on this device.</p>
     <p>Stored: turn number, question id, answer category, explanation category, signal, retry count. Not stored: audio, transcript text, real names, dates of birth, photos.</p>
     <p>The prototype keeps everything in IndexedDB on this tablet. Nothing is uploaded. “Delete class data” removes the store and resets the station.</p>`,
    `<button class="btn btn-quiet" data-action="close-sheet">Close</button>
     <button class="btn" data-action="delete-data">${ICON.trash} Delete class data</button>`
  );
}

function openAbout() {
  openSheet(
    "How the rules work",
    `<p><b>Three rules, no model.</b> The station only offers a hypothesis when two <em>distinct</em> items produce the same answer category.</p>
     <p><code class="mono">SUBTRACTION_STRATEGY_PATTERN</code> — the smaller digit was subtracted from the larger one, column by column. 45 − 27 → 22.</p>
     <p><code class="mono">PLACE_VALUE_PATTERN</code> — a ten was borrowed but not paid back. 45 − 27 → 28.</p>
     <p><code class="mono">UNCERTAIN_ASR</code> — the speech was not clear. It is never marked wrong and never becomes a pattern.</p>
     <p>One wrong answer alone shows “Needs another check”. The teacher must accept a hypothesis before any activity appears. The child never sees a score, a label, or a diagnosis.</p>
     <p class="muted">Prototype mode uses seeded audio so the flow can be demonstrated without a microphone. Live mic uses the browser’s own Hindi recogniser; nothing is sent to us.</p>`,
    `<button class="btn btn-primary" data-action="close-sheet">Close</button>`
  );
}

function openTeacherPick() {
  const item = currentItem();
  const opts = [
    { kind: "CORRECT", value: item.answer, label: `Correct · ${item.answer}` },
    ...Object.entries(item.bugs).map(([value, kind]) => ({ kind, value: Number(value), label: `${ANSWER_LABEL[kind]} · ${value}` })),
    { kind: "UNCERTAIN", value: null, label: "Uncertain / no answer" },
  ];
  openSheet(
    "Teacher: pick the answer",
    `<p>Use this when the microphone is unavailable or the child cannot speak. It goes through the same rules.</p>
     <div class="field"><label for="pick">Spoken answer</label>
       <select id="pick">${opts.map((o) => `<option value="${o.kind}|${o.value ?? ""}">${esc(o.label)}</option>`).join("")}</select>
     </div>`,
    `<button class="btn btn-quiet" data-action="close-sheet">Cancel</button>
     <button class="btn btn-primary" data-action="apply-pick">Use answer</button>`
  );
}

function applyPick() {
  const raw = $("#pick")?.value ?? "";
  const [kind, value] = raw.split("|");
  const item = currentItem();
  const answer = { kind, value: value ? Number(value) : null, confidence: 1 };
  if (state.view === "question") {
    state.pendingAnswer = answer;
    state.view = "followup";
    state.interim = "";
    state.error = null;
    $("#sheet")?.close();
    render();
    speech.say("praise", "Theek hai. Ab samjhao.").then(() => speech.say("followup", FOLLOW_UP_HI));
    startTimer();
    return;
  }
  recordAttempt(state.pendingAnswer ?? answer, { kind: "OTHER" });
  $("#sheet")?.close();
  advanceAfterAnswer();
}

function openExit() {
  openSheet(
    "Pause this turn?",
    `<p>The station will keep the current turn on this device. You can resume from the station screen. Answers are not shown to the next child.</p>`,
    `<button class="btn btn-quiet" data-action="close-sheet">Keep going</button>
     <button class="btn" data-action="pause-turn">Pause and return</button>`
  );
}

function pauseTurn() {
  $("#sheet")?.close();
  speech.stop();
  stopTimer();
  state.listening = false;
  state.speaking = false;
  state.view = "home";
  render();
  toast("Turn paused. Resume it from the station.");
}

/* ---------------- events ---------------- */

function onClick(event) {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  switch (action) {
    case "home":
      event.preventDefault();
      state.view = "home";
      render();
      break;
    case "start-turn":
      startTurn();
      break;
    case "resume-turn":
      state.view = state.turn.step === "review" ? "review" : "handover";
      render();
      break;
    case "begin-question":
      beginQuestion();
      break;
    case "listen":
      onListen();
      break;
    case "replay":
      speech.stop();
      if (state.view === "followup") speech.say("followup", FOLLOW_UP_HI);
      else speech.say(`q_${currentItem().a}_${currentItem().b}`, currentItem().questionHi);
      break;
    case "simplify":
      state.error = "Aasan shabdon mein: " + currentItem().questionHi;
      render();
      speech.say(`q_${currentItem().a}_${currentItem().b}`, currentItem().questionHi);
      break;
    case "teacher-pick":
      openTeacherPick();
      break;
    case "apply-pick":
      applyPick();
      break;
    case "accept":
      accept();
      break;
    case "reject":
      reject();
      break;
    case "done-turn":
      finishTurn();
      break;
    case "finish-now":
      clearStation();
      break;
    case "open-summary":
      state.view = "summary";
      render();
      break;
    case "toggle-mode": {
      if (state.mode === "seeded" && !speech.liveSupported) {
        toast("Live speech is not available in this browser.");
        break;
      }
      state.mode = state.mode === "seeded" ? "live" : "seeded";
      render();
      toast(state.mode === "live" ? "Live mic on. The browser will ask for permission." : "Seeded audio on. No microphone needed.");
      break;
    }
    case "exit-child":
      openExit();
      break;
    case "pause-turn":
      pauseTurn();
      break;
    case "open-data":
      openData();
      break;
    case "open-about":
      openAbout();
      break;
    case "close-sheet":
      $("#sheet")?.close();
      break;
    case "delete-data":
      deleteData();
      break;
    case "copy-intervention": {
      const text = $("#iv-text")?.value ?? "";
      navigator.clipboard?.writeText(text).then(
        () => toast("Copied to notes."),
        () => toast("Could not copy. Select the text instead.")
      );
      break;
    }
    default:
      break;
  }
}

async function deleteData() {
  await store.clearAll();
  state.turns = [];
  state.turn = null;
  state.queueIndex = 0;
  state.cls = await store.ensureClass();
  $("#sheet")?.close();
  state.view = "home";
  render();
  toast("Class data deleted. The station is reset.");
}

function onKey(event) {
  if (event.key === "Escape" && $("#sheet")) return;
  const mic = document.querySelector('.orb[data-action="listen"]');
  if (!mic) return;
  if ((event.key === " " || event.key === "Enter") && document.activeElement === document.body) {
    event.preventDefault();
    onListen();
  }
}

boot();
