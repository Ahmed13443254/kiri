import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../lib/store";
import { sessionTitle } from "../lib/labels";
import { useFocusTrap } from "../lib/focus";
import { useI18n } from "../lib/useI18n";
import { api } from "../lib/engine";
import { useToast } from "../lib/toast";
import { Mono } from "./primitives";

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  shortcut?: string;
  run: () => void;
}

export function CommandPalette(props: {
  open: boolean;
  onClose: () => void;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
  onOpenResume: () => void;
}) {
  const { t, lang, setLang } = useI18n();
  const s = useStore();
  const pushToast = useToast((st) => st.push);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useFocusTrap(dialogRef, props.open, props.onClose);

  useEffect(() => {
    if (props.open) {
      setQuery("");
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [props.open]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      {
        id: "new-session",
        label: t("+ جلسة جديدة"),
        shortcut: "Ctrl+N",
        run: () => { s.setScreen("s01"); void s.newSession(); },
      },
      {
        id: "nav-chat",
        label: t("المحادثات"),
        hint: t("الانتقال إلى الشاشة"),
        run: () => s.setScreen("s01"),
      },
      {
        id: "nav-diffs",
        label: t("مراجعة التغييرات"),
        hint: t("الانتقال إلى الشاشة"),
        run: () => s.setScreen("s08"),
      },
      {
        id: "nav-rules",
        label: t("القواعد"),
        hint: t("الانتقال إلى الشاشة"),
        run: () => s.setScreen("s06"),
      },
      {
        id: "nav-settings",
        label: t("الإعدادات"),
        hint: t("الانتقال إلى الشاشة"),
        run: () => s.setScreen("s14"),
      },
      {
        id: "toggle-sidebar",
        label: t("طيّ أو فتح القائمة الجانبية"),
        shortcut: "Ctrl+B",
        run: props.onToggleSidebar,
      },
      {
        id: "toggle-inspector",
        label: t("إظهار أو إخفاء المفتش"),
        run: () => { s.setScreen("s01"); props.onToggleInspector(); },
      },
      {
        id: "toggle-theme",
        label: t("تبديل المظهر (داكن / فاتح)"),
        shortcut: "Ctrl+Shift+D",
        run: props.onToggleTheme,
      },
      {
        id: "toggle-lang",
        label: lang === "ar" ? t("التبديل إلى الإنجليزية") : t("التبديل إلى العربية"),
        run: () => setLang(lang === "ar" ? "en" : "ar"),
      },
      {
        id: "open-resume",
        label: t("استئناف جلسة"),
        run: props.onOpenResume,
      },
      {
        id: "open-project",
        label: t("فتح مشروع"),
        run: () => void s.pickProject(),
      },
    ];

    if (s.activeSession) {
      base.push({
        id: "compact-session",
        label: t("ضغط السياق"),
        hint: sessionTitle(s.activeSession.title),
        run: () => {
          void api.compactSession(s.activeSession!.id).then(() => {
            pushToast(t("تم ضغط السياق"), "success");
          }).catch((e) => pushToast(String(e), "error"));
        },
      });
    }

    for (const row of s.sessions.slice(0, 12)) {
      base.push({
        id: `session-${row.id}`,
        label: sessionTitle(row.title),
        hint: t("فتح المحادثة"),
        run: () => { s.setScreen("s01"); void s.selectSession(row); },
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q)),
    );
  }, [query, s, lang, setLang, t, props, pushToast]);

  useEffect(() => {
    setSelected((prev) => Math.min(prev, Math.max(0, items.length - 1)));
  }, [items.length]);

  if (!props.open) return null;

  function runItem(item: PaletteItem) {
    props.onClose();
    item.run();
  }

  return (
    <div className="k-scrim" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div ref={dialogRef} className="k-palette" role="dialog" aria-modal="true" aria-label={t("لوحة الأوامر")}>
        <div className="k-palette__head">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.7" />
            <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            className="k-palette__input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
            placeholder={t("ابحث عن أمر أو جلسة أو شاشة…")}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelected((i) => (items.length ? (i + 1) % items.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelected((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === "Enter" && items[selected]) {
                e.preventDefault();
                runItem(items[selected]);
              }
            }}
          />
          <span className="k-chip"><Mono>Esc</Mono></span>
        </div>
        <ul className="k-palette__list k-scroll" role="listbox">
          {items.length === 0 ? (
            <li className="k-palette__empty">{t("لا توجد نتائج مطابقة.")}</li>
          ) : (
            items.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === selected}
                  className={`k-palette__item ${i === selected ? "is-selected" : ""}`}
                  onMouseEnter={() => setSelected(i)}
                  onClick={() => runItem(item)}
                >
                  <span>{item.label}</span>
                  <span className="k-spacer" />
                  {item.hint ? <small>{item.hint}</small> : null}
                  {item.shortcut ? <span className="k-chip"><Mono>{item.shortcut}</Mono></span> : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
