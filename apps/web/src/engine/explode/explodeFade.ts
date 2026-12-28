/**
 * What the exploded view fades (owner review 8, ADR 0040): the skin and structures that span
 * regions as the whole body explodes, or the rest of the body when only a selection explodes.
 * Display only: the visibility controller multiplies these structures' opacity, so user settings
 * are untouched. `amount` steps (0, ¼, ½, ¾, 1) so materials change a few times, not every frame.
 */
type Listener = () => void;
export const explodeFade = {
  ids: new Set<string>() as ReadonlySet<string>,
  /** Opacity left when fully faded (0: gone). */
  floor: 0,
  /** 0 = not faded, 1 = fully faded. */
  amount: 0,
  listeners: new Set<Listener>(),
  set(ids: ReadonlySet<string>, floor: number, amount: number) {
    const step = Math.round(Math.min(1, Math.max(0, amount)) * 4) / 4;
    if (ids === this.ids && floor === this.floor && step === this.amount) return;
    this.ids = ids;
    this.floor = floor;
    this.amount = step;
    for (const l of this.listeners) l();
  },
  /** Opacity factor for a structure (1 when not faded). */
  factor(id: string): number {
    if (!this.amount || !this.ids.has(id)) return 1;
    return 1 - this.amount * (1 - this.floor);
  },
  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  },
};
