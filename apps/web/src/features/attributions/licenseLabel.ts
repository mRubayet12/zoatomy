/** "CC-BY-SA-4.0" → "CC BY-SA 4.0"; other labels unchanged. Pure. */
export function licenseLabel(id: string): string {
  const m = /^CC-([A-Z-]+?)-(\d+\.\d+)$/.exec(id);
  if (m) return `CC ${m[1]} ${m[2]}`;
  if (id === "CC0-1.0") return "CC0 1.0";
  return id;
}
