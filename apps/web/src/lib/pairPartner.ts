/**
 * The other side of a left/right pair whose parent holds just the two sides (owner review 13):
 * `pairedWith` when the data says so, else the sibling with the opposite side and the same name
 * apart from the side words ("Left kidney" and "Right kidney"). A parent with other children too
 * (the brain: two hemispheres and the optic chiasm) is not a pair group. Pure; unit-tested.
 */
export interface PairNode {
  id: string;
  laterality?: string | undefined;
  pairedWith?: string | undefined;
  name: string;
}

const sideless = (name: string) =>
  name
    .replace(/\((left|right)\)/gi, "")
    .replace(/\b(left|right)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export function pairPartner(node: PairNode, siblings: readonly PairNode[]): string | undefined {
  if (node.laterality !== "left" && node.laterality !== "right") return undefined;
  if (siblings.length !== 2 || !siblings.some((s) => s.id === node.id)) return undefined;
  if (node.pairedWith && siblings.some((s) => s.id === node.pairedWith)) return node.pairedWith;
  const other = node.laterality === "left" ? "right" : "left";
  const key = sideless(node.name);
  const matches = siblings.filter(
    (s) => s.id !== node.id && s.laterality === other && sideless(s.name) === key,
  );
  return matches.length === 1 ? matches[0]!.id : undefined;
}
