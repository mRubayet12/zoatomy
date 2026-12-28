import type { LocalizedText } from "@zoatomy/anatomy-schema";
import { en, type MessageKey } from "./messages.en";

/** Active UI language. English only at launch (D-02 is open). */
const lang = "en";
const catalogs: Record<string, Partial<Record<MessageKey, string>>> = { en };

/** Translate a UI message key, filling `{param}` placeholders. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = catalogs[lang]?.[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in params ? String(params[name]) : m,
  );
}

/** Pick the active language from a data field, falling back to English. */
export function localize(text: LocalizedText | undefined): string {
  if (!text) return "";
  return (text as Record<string, string>)[lang] ?? text.en;
}
