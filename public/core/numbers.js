// numbers.js — spoken-number understanding for Hindi / Hinglish / the two
// tested Bhojpuri assets. No model, no network: a hand-built lexicon plus a
// small additive parser. Returns null when it genuinely cannot tell.

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Normalise digits, punctuation and spacing without losing Devanagari. */
export function normalise(text = "") {
  return String(text)
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .toLowerCase()
    .replace(/[।.,!?;:"'“”‘’()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LEXICON = new Map();
function add(value, ...words) {
  for (const w of words) LEXICON.set(w, value);
}

add(0, "शून्य", "सुन्य", "zero", "shunya");
add(1, "एक", "ek", "ik");
add(2, "दो", "do");
add(3, "तीन", "teen", "tin");
add(4, "चार", "chaar", "char");
add(5, "पांच", "पाँच", "paanch", "panch");
add(6, "छह", "छः", "chhah", "chhe", "che");
add(7, "सात", "saat", "sat");
add(8, "आठ", "aath", "ath");
add(9, "नौ", "nau");
add(10, "दस", "das", "dus");
add(11, "ग्यारह", "gyarah", "giyarah");
add(12, "बारह", "barah", "baarah");
add(13, "तेरह", "terah", "terha");
add(14, "चौदह", "chaudah", "chodah");
add(15, "पंद्रह", "पन्द्रह", "pandrah", "pandra", "pandhra");
add(16, "सोलह", "solah");
add(17, "सत्रह", "satrah");
add(18, "अठारह", "अठारा", "atharah", "athara");
add(19, "उन्नीस", "unnis", "unnees");
add(20, "बीस", "bees", "bis");
add(21, "इक्कीस", "इकीस", "ikkees", "ikkis", "ikees");
add(22, "बाईस", "बाइस", "bais", "baees", "bayees");
add(23, "तेईस", "तेइस", "teis", "teees");
add(24, "चौबीस", "chaubis", "chaubees");
add(25, "पच्चीस", "pachees", "pachchis");
add(26, "छब्बीस", "chhabbis", "chhabbees");
add(27, "सत्ताईस", "सत्ताइस", "sattais", "sattaees");
add(28, "अट्ठाईस", "अठ्ठाईस", "atthais", "atthaees");
add(29, "उनतीस", "उन्तीस", "unatees", "untees");
add(30, "तीस", "tees");
add(31, "इकतीस", "इकत्तीस", "ikatees", "ikattees");
add(32, "बत्तीस", "battees", "battis");
add(33, "तैंतीस", "तैतीस", "taintees", "taitees");
add(34, "चौंतीस", "चौतीस", "chauntees", "chautis");
add(35, "पैंतीस", "पैतीस", "paintees", "paitis");
add(36, "छत्तीस", "chhattees", "chhattis");
add(37, "सैंतीस", "सैतीस", "saintees", "saitis");
add(38, "अड़तीस", "अड़तीस", "adtees", "adtis");
add(39, "उनतालीस", "उनचालीस", "untalis", "unchalis");
add(40, "चालीस", "chalis", "chalees");
add(41, "इकतालीस", "iktalis", "iktalees");
add(42, "बयालीस", "bayalis", "bayalees");
add(43, "तैंतालीस", "तैतालीस", "taintalis", "taitalis");
add(44, "चवालीस", "chavalis", "chavalees");
add(45, "पैंतालीस", "पैतालीस", "paintalis", "paitalis");
add(46, "छियालीस", "chhiyalis", "chhiyalees");
add(47, "सैंतालीस", "सैतालीस", "saintalis", "saitalis");
add(48, "अड़तालीस", "अड़तालीस", "adtalis", "adtalees");
add(49, "उनचास", "unchaas", "unchas");
add(50, "पचास", "pachas", "pachaas");
add(51, "इक्यावन", "ikyavan", "ikyawan");
add(52, "बावन", "bavan", "baawan");
add(53, "तिरपन", "तिरेपन", "tirpan", "tirepan");
add(54, "चौवन", "chauvan", "chauwan");
add(55, "पचपन", "pachpan", "pachapan");
add(56, "छप्पन", "chhappan", "chhapan");
add(57, "सत्तावन", "sattavan", "sattawan");
add(58, "अट्ठावन", "अठावन", "atthavan", "athawan");
add(59, "उनसठ", "unsath", "unsat");
add(60, "साठ", "saath", "sath");
add(61, "इकसठ", "iksath", "iksat");
add(62, "बासठ", "basath", "basat");
add(63, "तिरसठ", "तिरेसठ", "tirsath", "tiresath");
add(64, "चौंसठ", "चौसठ", "chaunsath", "chausath");
add(65, "पैंसठ", "पैसठ", "painsath", "paisath");
add(66, "छियासठ", "chhiyasath", "chhiyasat");
add(67, "सड़सठ", "sadsath", "sarsath");
add(68, "अड़सठ", "adsath", "arsath");
add(69, "उनहत्तर", "unhattar", "unahattar");
add(70, "सत्तर", "sattar");
add(71, "इकहत्तर", "ikhattar", "ikahattar");
add(72, "बहत्तर", "bahattar", "bahattar");
add(73, "तिहत्तर", "tihattar", "tihattar");
add(74, "चौहत्तर", "chauhattar", "chauhattar");
add(75, "पचहत्तर", "pachhattar", "pachahattar");
add(76, "छिहत्तर", "chhihattar", "chhihhattar");
add(77, "सतहत्तर", "satahattar", "sathattar");
add(78, "अठहत्तर", "athhattar", "athahattar");
add(79, "उनासी", "unasi", "unasee");
add(80, "अस्सी", "assi", "asee");
add(81, "इक्यासी", "ikyasi", "ikyasee");
add(82, "बयासी", "bayasi", "bayasee");
add(83, "तिरासी", "tirasi", "tirasee");
add(84, "चौरासी", "chaurasi", "chaurasee");
add(85, "पचासी", "pachasi", "pachasee");
add(86, "छियासी", "chhiyasi", "chhiyasee");
add(87, "सत्तासी", "sattasi", "sattasee");
add(88, "अट्ठासी", "अठासी", "atthasi", "athasee");
add(89, "नवासी", "navasi", "navasee");
add(90, "नब्बे", "nabbe", "nabbe");
add(91, "इक्यानवे", "ikyanave", "ikyanve");
add(92, "बानवे", "banave", "banve");
add(93, "तिरानवे", "tiranave", "tiranve");
add(94, "चौरानवे", "chauranave", "chauranve");
add(95, "पचानवे", "pachanave", "pachanve");
add(96, "छियानवे", "chhiyanave", "chhiyanve");
add(97, "सत्तानवे", "sattanave", "sattanve");
add(98, "अट्ठानवे", "अठानवे", "atthanave", "athanve");
add(99, "निन्यानवे", "ninyanave", "ninyanve");
add(100, "सौ", "sau", "hundred");

const MULTIPLIERS = new Set(["सौ", "sau", "hundred"]);

/**
 * Turn an utterance into a single integer.
 * @param {string} text
 * @param {{exclude?: number[]}} opts numbers to ignore (e.g. the question's operands)
 */
export function spokenNumber(text, { exclude = [] } = {}) {
  const norm = normalise(text);
  if (!norm) return null;

  const digitRuns = [...norm.matchAll(/\d+/g)].map((m) => Number(m[0]));
  if (digitRuns.length) {
    const usable = digitRuns.filter((n) => !exclude.includes(n));
    return (usable.length ? usable : digitRuns).at(-1);
  }

  const tokens = norm.split(/[^a-z\u0900-\u097f]+/).filter(Boolean);
  const runs = [];
  let acc = 0;
  for (const token of tokens) {
    if (MULTIPLIERS.has(token)) {
      acc = (acc || 1) * 100;
      continue;
    }
    const value = LEXICON.get(token);
    if (value !== undefined) {
      acc += value;
      continue;
    }
    if (acc) {
      runs.push(acc);
      acc = 0;
    }
  }
  if (acc) runs.push(acc);
  if (!runs.length) return null;
  const usable = runs.filter((n) => !exclude.includes(n));
  return (usable.length ? usable : runs).at(-1);
}

/** Only the words we can actually pronounce as a number (used by tests). */
export function knownNumberWordCount() {
  return LEXICON.size;
}
