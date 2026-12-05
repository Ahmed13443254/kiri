// React binding for the copy layer.
//
// The language lives in the store (so every screen re-renders on change) but
// the translation itself stays a plain function, which keeps non-component code
// — the store's error strings, for instance — able to translate too.

import { useCallback } from "react";
import { useStore } from "./store";
import { applyLang, currentLang, isRtl, storeLang, t, tf, tn, type Lang } from "./i18n";

export type { Lang };

/** Subscribe to the language and get the translators. */
export function useI18n() {
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  return {
    lang,
    dir: isRtl(lang) ? ("rtl" as const) : ("ltr" as const),
    t: useCallback((ar: string) => t(ar, lang), [lang]),
    tf: useCallback(
      (ar: string, vars: Record<string, string | number>) => tf(ar, vars, lang),
      [lang],
    ),
    tn: useCallback((ar: string, en: string, n: number) => tn(ar, en, n, lang), [lang]),
    setLang,
  };
}

/** Shorthand for components that only need the translator. */
export function useT() {
  const lang = useStore((s) => s.lang);
  return useCallback((ar: string) => t(ar, lang), [lang]);
}

/**
 * Persist and apply a language. Kept outside the store's action set so the
 * store module does not import the DOM-touching helper at module load.
 */
export function switchLang(lang: Lang): void {
  storeLang(lang);
  applyLang(lang);
}

export { currentLang, isRtl, t, tf, tn };
