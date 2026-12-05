// Engine identifiers → screen copy.
//
// These are non-React helpers, so they read the language from the store rather
// than through `useI18n`. The Arabic string is still the dictionary key, which
// keeps this file in the same scheme as the components: adding a status means
// adding an Arabic entry, not a second lookup table.

import { t } from "./i18n";

const STATUS_LABELS: Record<string, string> = {
  active: "تعمل",
  running: "قيد التشغيل",
  in_progress: "قيد التشغيل",
  idle: "خاملة",
  done: "تمّت",
  completed: "مكتملة",
  success: "نجحت",
  interrupted: "متوقفة",
  stopped: "متوقفة",
  cancelled: "ملغاة",
  error: "فشلت",
  failed: "فشلت",
  deleted: "محذوفة",
  pending: "معلّقة",
  connected: "متصل",
  connecting: "يتصل",
  disconnected: "غير متصل",
  answered: "تمت الإجابة",
  timed_out: "انتهت المدة",
};

const ORIGIN_LABELS: Record<string, string> = {
  user: "المستخدم",
  project: "المشروع",
  local: "محلي",
  session: "الجلسة",
  managed: "مُدار",
  always_allow: "سماح دائم",
};

/** Status values are engine identifiers; the screen copy is translated. */
export function statusLabel(status: string): string {
  const arabic = STATUS_LABELS[status];
  return arabic ? t(arabic) : status;
}

export function originLabel(origin: string): string {
  const arabic = ORIGIN_LABELS[origin];
  return arabic ? t(arabic) : origin;
}

/** The host falls back to "(untitled)" before a first prompt arrives. */
export function sessionTitle(title: string | null | undefined): string {
  const value = (title ?? "").trim();
  return !value || value === "(untitled)" ? t("بلا عنوان") : value;
}

export function formatCost(micros: number): string {
  const usd = micros / 1_000_000;
  return `$${usd.toFixed(usd < 1 ? 4 : 2)}`;
}
