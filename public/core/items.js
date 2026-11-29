// items.js — the item bank and the two buggy strategies we can recognise.
// Every bug value is derived from the arithmetic, not typed by hand, so a new
// item cannot silently drift out of sync with its pattern.

export const SKILL = "subtraction-with-borrowing";

const tens = (n) => Math.floor(n / 10) % 10;
const ones = (n) => n % 10;

/** Column-wise absolute difference: |4-2| and |5-7| -> 22. */
export function columnDiff(a, b) {
  return Math.abs(tens(a) - tens(b)) * 10 + Math.abs(ones(a) - ones(b));
}

/** Borrows from the ten but forgets to pay it back: 45-27 -> 28. */
export function unpaidBorrow(a, b) {
  let o = ones(a) - ones(b);
  const t = tens(a) - tens(b);
  if (o < 0) o += 10;
  return t * 10 + o;
}

function makeItem(a, b, extra = {}) {
  const answer = a - b;
  const diff = columnDiff(a, b);
  const unpaid = unpaidBorrow(a, b);
  const bugs = {};
  if (diff !== answer) bugs[diff] = "SUBTRACTION_STRATEGY";
  if (unpaid !== answer && !bugs[unpaid]) bugs[unpaid] = "PLACE_VALUE";
  return {
    id: `sub-${a}-${b}`,
    skill: SKILL,
    a,
    b,
    answer,
    bugs,
    questionHi: `${a} mein se ${b} ghataane par kitna bachega?`,
    equation: `${a} − ${b}`,
    ...extra,
  };
}

export const ITEM_BANK = [
  makeItem(45, 27, { hero: true }),
  makeItem(62, 38, { hero: true }),
  makeItem(53, 26),
  makeItem(83, 57),
  makeItem(92, 65),
  makeItem(40, 25, { bhojpuri: true, note: "Bhojpuri check: the tested answer variant is “pandra”." }),
];

export const FOLLOW_UP_HI =
  "Aapne ikai waale ankon kaise ghataaye? Apne tareeke se batao.";

export const HANDOVER_HI = "Suno, phir apne shabdon mein jawab do.";

export function getItem(id) {
  return ITEM_BANK.find((item) => item.id === id) || null;
}

/** Two distinct items for one turn; every turn after the first rotates. */
export function itemsForTurn(turnIndex = 0) {
  const pairs = [
    ["sub-45-27", "sub-62-38"],
    ["sub-53-26", "sub-83-57"],
    ["sub-92-65", "sub-45-27"],
  ];
  const [first, second] = pairs[turnIndex % pairs.length];
  return [getItem(first), getItem(second)];
}

export const PATTERN_COPY = {
  SUBTRACTION_STRATEGY_PATTERN: {
    code: "SUBTRACTION_STRATEGY_PATTERN",
    teacher:
      "Two answers suggest a possible subtraction strategy pattern — review",
    short: "Subtraction strategy",
    detail:
      "Both answers look like the smaller digit was subtracted from the larger one, column by column.",
  },
  PLACE_VALUE_PATTERN: {
    code: "PLACE_VALUE_PATTERN",
    teacher: "Two answers suggest a possible place-value pattern — review",
    short: "Place value",
    detail:
      "Both answers look like a ten was borrowed but not paid back before subtracting.",
  },
  UNCERTAIN_ASR: {
    code: "UNCERTAIN_ASR",
    teacher: "Speech was unclear — teacher review needed",
    short: "Unclear speech",
    detail:
      "The answer could not be heard reliably. Unclear speech is never marked wrong.",
  },
  NO_PATTERN: {
    code: "NO_PATTERN",
    teacher: "Needs another check — no pattern yet",
    short: "No pattern",
    detail: "There is not enough consistent evidence for a hypothesis.",
  },
};

export function interventionFor(patternCode, item) {
  const a = item?.a ?? 45;
  const b = item?.b ?? 27;
  if (patternCode === "PLACE_VALUE_PATTERN") {
    return {
      en: `Draw tens and ones for ${a}. Borrow one ten, cross it out, then subtract ${b}. Try ${a} − ${b} again.`,
      hi: `${a} के दहाई और इकाई बनाओ। एक दहाई उधार लो, उस पर काटो, फिर ${b} घटाओ। ${a} − ${b} फिर से करो।`,
    };
  }
  return {
    en: `Use ${a} counters: exchange one ten for ten ones, then try ${a} − ${b} again.`,
    hi: `${a} काउंटर लो: एक दहाई को दस इकाइयों में बदलो, फिर ${a} − ${b} दोबारा करो।`,
  };
}
