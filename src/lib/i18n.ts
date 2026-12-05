// Bilingual copy (Arabic default, English opt-in).
//
// The Arabic string IS the dictionary key. That choice is deliberate for a
// single-maintainer codebase: a component cannot reference a key that does not
// exist (the key is right there in the source), a missing translation degrades
// to correct Arabic instead of rendering "settings.title", and adding a string
// never requires touching a second file just to reserve an identifier.
//
// The cost is that renaming Arabic copy silently drops its translation. That is
// a review concern, not a runtime one, and `scripts/check-i18n.mjs` reports it.

export type Lang = "ar" | "en";

export const LANGS: Lang[] = ["ar", "en"];

const DICTS: Record<Lang, Record<string, string>> = {
  ar: {},
  en: {},
};

/**
 * Merge one area's English table into the dictionary. Area files call this at
 * module load so a component only has to import the area it renders.
 */
export function registerEn(table: Record<string, string>): void {
  Object.assign(DICTS.en, table);
}

let current: Lang = "ar";

export function currentLang(): Lang {
  return current;
}

export function isRtl(lang: Lang = current): boolean {
  return lang === "ar";
}

/**
 * Apply a language to the document. `dir` and `lang` are set here rather than
 * in JSX because they belong to the document element, not to a component, and
 * the CSS logical properties key off `dir` alone.
 */
export function applyLang(lang: Lang): void {
  current = lang;
  const root = document.documentElement;
  root.setAttribute("lang", lang);
  root.setAttribute("dir", isRtl(lang) ? "rtl" : "ltr");
}

/**
 * Translate one Arabic string. Unregistered copy returns the Arabic source, so
 * a screen can ship before its translation table does.
 */
export function t(ar: string, lang: Lang = current): string {
  if (lang === "ar") return ar;
  return DICTS.en[ar] ?? ar;
}

/**
 * Interpolate into a translated template. Placeholders are `{name}`.
 * Kept separate from `t` so call sites that need values are obvious.
 */
export function tf(ar: string, vars: Record<string, string | number>, lang: Lang = current): string {
  return t(ar, lang).replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}

/** Count-aware copy: Arabic has six plural forms, English has two. */
export function tn(ar: string, en: string, count: number, lang: Lang = current): string {
  if (lang === "ar") return ar.replace(/\{n\}/g, String(count));
  return en.replace(/\{n\}/g, String(count));
}

export const LANG_STORAGE_KEY = "kiri.lang";

/** Read the persisted choice. Unknown values fall back to Arabic. */
export function readStoredLang(): Lang {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    return raw === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

export function storeLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* storage can be unavailable; the choice still applies this session */
  }
}
