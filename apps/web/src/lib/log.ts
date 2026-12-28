/** Tiny leveled logger (CLAUDE.md §11.6). Debug output is dropped from production builds. */
type Level = "debug" | "info" | "warn" | "error";

function emit(level: Level, msg: string, data?: unknown): void {
  if (level === "debug" && !import.meta.env.DEV) return;
  const line = `[zoatomy] ${msg}`;
  const fn = level === "debug" ? console.debug : console[level];
  if (data === undefined) fn(line);
  else fn(line, data);
}

export const log = {
  debug: (msg: string, data?: unknown) => emit("debug", msg, data),
  info: (msg: string, data?: unknown) => emit("info", msg, data),
  warn: (msg: string, data?: unknown) => emit("warn", msg, data),
  error: (msg: string, data?: unknown) => emit("error", msg, data),
};
