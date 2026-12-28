/** True when the browser can create a WebGL 2 context (CLAUDE.md §4.7). */
export function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!canvas.getContext("webgl2");
  } catch {
    return false;
  }
}
