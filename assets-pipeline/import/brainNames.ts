/** Brain region names from HuBMAP/Allen source node names (ADR 0021). Pure. */

/** "Allen_head_of_caudate_L" → { text: "Head of caudate", side: "left" }. */
export function regionName(node: string): { text: string; side?: "left" | "right" } {
  const m = /^(?:Allen|VH_M)_(.+?)(?:_(L|R))?$/.exec(node);
  const raw = (m?.[1] ?? node).replace(/_/g, " ").trim();
  const text = raw.charAt(0).toUpperCase() + raw.slice(1);
  const side = m?.[2] === "L" ? "left" : m?.[2] === "R" ? "right" : undefined;
  return side ? { text, side } : { text };
}
