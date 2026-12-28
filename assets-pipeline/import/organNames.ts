/** Names for HuBMAP organ parts from their source node names (ADR 0022). Pure. */

export type PartName = {
  /** Display text without the side, e.g. "Renal papilla a". */
  text: string;
  side?: "left" | "right";
  /**
   * The source tells the part apart only by a letter (renal papilla "a", "b", …). Letters are the
   * source's labels, not anatomical names, and the same letter on the left and right isn't
   * necessarily the same papilla, so lettered parts are never paired.
   */
  lettered: boolean;
};

/**
 * "VH_M_renal_papilla_L_a" → { text: "Renal papilla a", side: "left", lettered: true }
 * "VH_M_left_kidney" → { text: "Left kidney", side: "left" } (the side is part of the name here)
 * "VH_M_renal_pyramid_a" → { text: "Renal pyramid a", side: inherited, lettered: true }
 * `overrides` replaces the text, keyed by the node name or by the node name without its side token
 * ("VH_M_renal_pyramid" also covers "VH_M_renal_pyramid_L"); the side is still read from the node.
 */
export function organPartName(
  node: string,
  opts: { overrides?: Record<string, string>; inheritedSide?: "left" | "right" } = {},
): PartName {
  let raw = node.replace(/^VH_[MF]_/, "");
  let side: "left" | "right" | undefined;
  let letter: string | undefined;
  const m = /^(.*?)(?:_([LR]))?(?:_([a-z]))?$/.exec(raw);
  if (m) {
    raw = m[1]!;
    if (m[2]) side = m[2] === "L" ? "left" : "right";
    letter = m[3];
  }
  if (!side && /^left_/.test(raw)) side = "left";
  if (!side && /^right_/.test(raw)) side = "right";
  side ??= opts.inheritedSide;
  const words = raw.replace(/_+/g, " ").trim();
  const override = opts.overrides?.[node] ?? opts.overrides?.[sideless(node)];
  let text = override ?? words.charAt(0).toUpperCase() + words.slice(1);
  if (letter && !override) text = `${text} ${letter}`;
  return { text, ...(side ? { side } : {}), lettered: Boolean(letter) };
}

/** "VH_M_renal_pyramid_L" → "VH_M_renal_pyramid"; "VH_M_renal_papilla_L_a" → "VH_M_renal_papilla_a". */
export function sideless(node: string): string {
  return node.replace(/_[LR](?=_|$)/, "");
}
