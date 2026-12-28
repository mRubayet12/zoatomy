/**
 * Names compared in number order, not alphabetically (owner review 12): "Second rib" before
 * "Eleventh rib", "Vertebra T2" before "Vertebra T10", spinal levels from the head down
 * (C, T, L, S, Co), then everything else by name.
 */
const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
];
const ORDINAL_RX = new RegExp(`\\b(${ORDINALS.join("|")})\\b`, "gi");
// Spinal levels as written in names: C7, T12, L1, S1, Co1 (also inside ranges, "C7–T1").
const LEVEL_RX = /\b(Co|C|T|L|S)(\d{1,2})\b/g;
const LEVEL_RANK: Record<string, number> = { C: 1, T: 2, L: 3, S: 4, Co: 5 };

const pad = (n: number) => String(n).padStart(3, "0");

// The importer names Z-Anatomy's first and fifth "finger of foot" the great and little toe
// (assets-pipeline/sources/z-anatomy.yaml): they sort as the first and fifth toes.
const TOES: [RegExp, string][] = [
  [/\bgreat toe\b/gi, `#${pad(1)} toe`],
  [/\blittle toe\b/gi, `#${pad(5)} toe`],
];

/** The name with ordinals and spinal levels turned into sortable numbers. */
export function numberKey(name: string): string {
  const toes = TOES.reduce((n, [rx, to]) => n.replace(rx, to), name);
  return toes
    .replace(ORDINAL_RX, (w) => `#${pad(ORDINALS.indexOf(w.toLowerCase()) + 1)}`)
    .replace(LEVEL_RX, (_, r: string, n: string) => `#${LEVEL_RANK[r]}${pad(Number(n))}`);
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Compare two names in number order (see above); ties broken by the plain name. */
export function compareNames(a: string, b: string): number {
  return collator.compare(numberKey(a), numberKey(b)) || a.localeCompare(b, "en");
}
