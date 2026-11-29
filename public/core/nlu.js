// nlu.js — classification, not judgement. The rules are deliberately small
// and readable so a teacher (or a reviewer) can audit exactly why a card
// appeared. No model, no probability of "ability".

import { normalise, spokenNumber } from "./numbers.js";

const UNCERTAIN_MARKERS = [
  "pata nahi", "nahi pata", "नहीं पता", "पता नहीं",
  "shayad", "शायद", "maybe", "not sure",
  "samajh nahi", "समझ नहीं", "bhool", "भूल", "yaad nahi", "याद नहीं",
  "confuse", "confused", "उलझ", "galat lag", "गलत लग", "doubt",
];

const REPEAT_MARKERS = [
  "dobara", "दोबारा", "phir se", "फिर से", "repeat",
  "samajh nahi aaya", "समझ नहीं आया", "poora samajh", "पूरा समझ",
  "kya kaha", "क्या कहा", "zara phir",
];

const STRATEGY_MARKERS = [
  "bada", "बड़ा", "bade", "बड़े", "chhota", "छोटा", "chhote", "छोटे",
  "alag", "अलग", "column", "कॉलम", "upar", "ऊपर", "neeche", "नीचे",
  "ek ek", "एक एक", "seedha", "सीधा", "dono", "दोनों", "compare",
  "chhota wala", "छोटा वाला", "bada wala", "बड़ा वाला", "saamne", "सामने",
];

const PLACE_MARKERS = [
  "udhaar", "उधार", "udhar", "borrow", "carry", "दहाई", "dahai",
  "ek das", "एक दस", "das", "दस", "karz", "कर्ज", "upar se", "ऊपर से",
];

const hasAny = (text, markers) =>
  markers.some((m) => text.includes(m));

/**
 * @returns {{
 *   kind: "CORRECT"|"SUBTRACTION_STRATEGY"|"PLACE_VALUE"|"OTHER_WRONG"|
 *         "UNCERTAIN"|"UNPARSED"|"REPEAT_REQUEST"|"NO_ANSWER",
 *   value: number|null,
 *   text: string,
 *   confidence: number
 * }}
 */
export function classifyAnswer(raw, item, { confidence = 0.85 } = {}) {
  const text = normalise(raw);
  if (!text) return { kind: "NO_ANSWER", value: null, text: "", confidence: 0 };

  const value = spokenNumber(text, { exclude: [item.a, item.b] });
  const uncertain = hasAny(text, UNCERTAIN_MARKERS);
  const wantsRepeat = hasAny(text, REPEAT_MARKERS);

  if (value !== null) {
    if (uncertain) return { kind: "UNCERTAIN", value, text, confidence };
    if (value === item.answer) return { kind: "CORRECT", value, text, confidence };
    if (item.bugs[value]) return { kind: item.bugs[value], value, text, confidence };
    return { kind: "OTHER_WRONG", value, text, confidence };
  }

  if (wantsRepeat) return { kind: "REPEAT_REQUEST", value: null, text, confidence };
  if (uncertain) return { kind: "UNCERTAIN", value: null, text, confidence };
  return { kind: "UNPARSED", value: null, text, confidence };
}

/**
 * What the child said when asked "how did you subtract the ones?".
 * @returns {{kind:"STRATEGY_EXPLAINED"|"PLACE_VALUE_EXPLAINED"|"UNCERTAIN"|"OTHER"|"NO_ANSWER", text:string}}
 */
export function classifyExplanation(raw) {
  const text = normalise(raw);
  if (!text) return { kind: "NO_ANSWER", text: "" };
  if (hasAny(text, UNCERTAIN_MARKERS)) return { kind: "UNCERTAIN", text };
  const place = hasAny(text, PLACE_MARKERS);
  const strategy = hasAny(text, STRATEGY_MARKERS);
  if (strategy && !place) return { kind: "STRATEGY_EXPLAINED", text };
  if (place && !strategy) return { kind: "PLACE_VALUE_EXPLAINED", text };
  if (strategy && place) return { kind: "OTHER", text };
  return { kind: "OTHER", text };
}

export const ANSWER_LABEL = {
  CORRECT: "Correct",
  SUBTRACTION_STRATEGY: "Smaller-from-larger answer",
  PLACE_VALUE: "Unpaid-borrow answer",
  OTHER_WRONG: "Other answer",
  UNCERTAIN: "Uncertain",
  UNPARSED: "Not understood",
  REPEAT_REQUEST: "Asked to repeat",
  NO_ANSWER: "No answer",
};

export const EXPLANATION_LABEL = {
  STRATEGY_EXPLAINED: "Described a smaller-from-larger move",
  PLACE_VALUE_EXPLAINED: "Mentioned borrowing / tens",
  UNCERTAIN: "Said they were unsure",
  OTHER: "Other explanation",
  NO_ANSWER: "No explanation",
};

export function isLowConfidence(confidence) {
  return typeof confidence === "number" && confidence > 0 && confidence < 0.55;
}
