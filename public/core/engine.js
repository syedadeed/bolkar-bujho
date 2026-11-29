// engine.js — the turn state machine and the three rules. A signal is a
// hypothesis for a teacher, never a label for a child.

import { PATTERN_COPY, interventionFor } from "./items.js";

const uid = () =>
  (globalThis.crypto?.randomUUID?.() ??
    `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);

export function createTurn({ turnNo, alias, items, classId, mode = "seeded" }) {
  return {
    id: uid(),
    classId,
    turnNo,
    alias,
    mode,
    items: items.map((i) => i.id),
    status: "active",
    step: "handover",
    attempts: [],
    signal: null,
    review: null,
    intervention: null,
    startedAt: Date.now(),
    completedAt: null,
  };
}

export function addAttempt(turn, { itemId, answer, explanation, retries = 0, source = "seeded" }) {
  const attempt = {
    itemId,
    answer: {
      kind: answer.kind,
      value: answer.value,
      confidence: Math.round((answer.confidence ?? 0) * 100) / 100,
    },
    explanation: explanation ? { kind: explanation.kind } : null,
    retries,
    source,
    at: Date.now(),
  };
  turn.attempts.push(attempt);
  return attempt;
}

/**
 * Only after two distinct items can anything be suggested.
 * Uncertain speech is never treated as wrong and never becomes a pattern.
 */
export function evaluateSignal(turn) {
  const answered = turn.attempts.filter((a) => a.answer.kind !== "NO_ANSWER");
  const distinctItems = new Set(answered.map((a) => a.itemId)).size;

  if (answered.some((a) => a.answer.kind === "UNCERTAIN" || a.answer.kind === "UNPARSED")) {
    return finish(turn, "UNCERTAIN_ASR", "none");
  }
  if (distinctItems < 2) {
    return finish(turn, "NO_PATTERN", "none", "Only one item so far. No hypothesis is shown.");
  }

  const kinds = new Set(answered.map((a) => a.answer.kind));
  if (kinds.size !== 1) return finish(turn, "NO_PATTERN", "none");

  const [kind] = kinds;
  const code =
    kind === "SUBTRACTION_STRATEGY"
      ? "SUBTRACTION_STRATEGY_PATTERN"
      : kind === "PLACE_VALUE"
        ? "PLACE_VALUE_PATTERN"
        : "NO_PATTERN";

  if (code === "NO_PATTERN") return finish(turn, code, "none");

  const wanted =
    code === "SUBTRACTION_STRATEGY_PATTERN" ? "STRATEGY_EXPLAINED" : "PLACE_VALUE_EXPLAINED";
  const supported = answered.filter((a) => a.explanation?.kind === wanted).length;
  return finish(turn, code, supported > 0 ? "supported" : "answer-only");
}

function finish(turn, code, strength, note) {
  const copy = PATTERN_COPY[code];
  const signal = {
    code,
    teacher: copy.teacher,
    short: copy.short,
    detail: copy.detail,
    strength,
    note: note ?? null,
    requiresTeacher: true,
    evidence: turn.attempts.map((a) => ({
      itemId: a.itemId,
      answerKind: a.answer.kind,
      value: a.answer.value,
      explanationKind: a.explanation?.kind ?? null,
      retries: a.retries,
    })),
    at: Date.now(),
  };
  turn.signal = signal;
  return signal;
}

export function acceptHypothesis(turn, item) {
  if (!turn.signal || turn.signal.code === "NO_PATTERN" || turn.signal.code === "UNCERTAIN_ASR") {
    return null;
  }
  const text = interventionFor(turn.signal.code, item);
  turn.review = { decision: "accept", at: Date.now() };
  turn.intervention = { ...text, acceptedAt: Date.now() };
  return turn.intervention;
}

export function rejectHypothesis(turn) {
  turn.review = { decision: "reject", at: Date.now() };
  turn.intervention = null;
  return turn.review;
}

export function completeTurn(turn) {
  turn.status = "complete";
  turn.completedAt = Date.now();
  turn.step = "done";
  return turn;
}

/** Counts only. No ranking, no labels, no per-child history on screen. */
export function classSummary(turns) {
  const complete = turns.filter((t) => t.status === "complete");
  const patterns = {};
  for (const t of complete) {
    const code = t.signal?.code ?? "NO_PATTERN";
    patterns[code] = (patterns[code] || 0) + 1;
  }
  return {
    turns: complete.length,
    accepted: complete.filter((t) => t.review?.decision === "accept").length,
    rejected: complete.filter((t) => t.review?.decision === "reject").length,
    patterns,
    ready: complete.length >= 3,
  };
}
