/**
 * Search index settings shared by the content build (which builds the index) and the app
 * (which loads it). Both sides must use identical options, so they live here.
 */

/** Lowercase and strip diacritics so "Os pubis" matches "os pübis" (FR-SRCH-02). */
export function normalizeSearchTerm(term: string): string {
  return term
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export const SEARCH_FIELDS = ["name", "latin", "synonyms"] as const;
export const SEARCH_STORE_FIELDS = ["name", "latin", "systems", "laterality"] as const;

export interface SearchDocument {
  id: string;
  name: string;
  latin: string;
  synonyms: string;
  systems: string[];
  laterality: string;
}
