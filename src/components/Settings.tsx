import { useEffect, useState } from "react";
import { api, type SettingRow } from "../lib/engine";
import { Badge, Button, EmptyState, Mono } from "./primitives";
import { originLabel } from "../lib/labels";
import { useStore } from "../lib/store";
import { useI18n, useT } from "../lib/useI18n";
import { LANGS, type Lang } from "../lib/i18n";
import { ProvidersCard } from "./Providers";
import { Consoles } from "./Consoles";
import { ModelRoutingTab } from "./settings/ModelRoutingTab";
import { GuardrailsTab } from "./settings/GuardrailsTab";
import { SandboxTab } from "./settings/SandboxTab";
import { AutomationsTab } from "./settings/AutomationsTab";

type Theme = "light" | "dark" | "system";
type SettingsTab =
  | "general"
  | "providers"
  | "routing"
  | "guardrails"
  | "sandbox"
  | "automations"
  | "extensions"
  | "shortcuts"
  | "privacy";

interface CustomColors {
  preset: string;
  bg: string;
  fg: string;
  accent: string;
}

const PRESETS: Record<string, { theme: Theme; bg: string; fg: string; accent: string }> = {
  "default-dark": { theme: "dark", bg: "#070708", fg: "#FFFFFF", accent: "#2F71E3" },
  "default-light": { theme: "light", bg: "#FFFFFF", fg: "#0A0A0C", accent: "#2F75C3" },
  "midnight": { theme: "dark", bg: "#090A0F", fg: "#F3F4F6", accent: "#7C83FF" },
};

function applyCustomColors(c: CustomColors | null) {
  const root = document.documentElement;
  if (!c) {
    root.style.removeProperty("--k-bg");
    root.style.removeProperty("--k-text");
    root.style.removeProperty("--k-accent");
    return;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(c.bg)) root.style.setProperty("--k-bg", c.bg);
  if (/^#[0-9a-fA-F]{6}$/.test(c.fg)) root.style.setProperty("--k-text", c.fg);
  if (/^#[0-9a-fA-F]{6}$/.test(c.accent)) root.style.setProperty("--k-accent", c.accent);
}

export function SettingsScreen() {
  const t = useT();
  const project = useStore((s) => s.activeProject);
  const [tab, setTab] = useState<SettingsTab>("general");

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "general", label: t("عام والمظهر") },
    { id: "providers", label: t("المزوّدون والنماذج") },
    { id: "routing", label: t("توجيه النماذج") },
    { id: "guardrails", label: t("الحدود والميزانية") },
    { id: "sandbox", label: t("العزل والأمان") },
    { id: "automations", label: t("المهام المجدولة") },
    { id: "extensions", label: t("الوكلاء و MCP") },
    { id: "shortcuts", label: t("الاختصارات") },
    { id: "privacy", label: t("الخصوصية والمشروع") },
  ];

  return (
    <main className="k-main k-main--page">
      <section className="k-page">
        <header className="k-page__head">
          <div>
            <h1>{t("الإعدادات")}</h1>
            <p className="k-note">
              {t("مفتاح النموذج في مخزن النظام. لا يمرّ عبر الواجهة عند القراءة.")}
            </p>
          </div>
        </header>

        <div className="k-settings-layout">
          <nav className="k-settings-nav" aria-label={t("الإعدادات")}>
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`k-settings-nav__btn ${tab === item.id ? "is-active" : ""}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="k-settings-content">
            {tab === "general" ? <GeneralAppearanceSection /> : null}
            {tab === "providers" ? (
              <div className="k-settings-content">
                <ProvidersCard />
              </div>
            ) : null}
            {tab === "routing" ? <ModelRoutingTab /> : null}
            {tab === "guardrails" ? <GuardrailsTab /> : null}
            {tab === "sandbox" ? <SandboxTab /> : null}
            {tab === "automations" ? <AutomationsTab /> : null}
            {tab === "extensions" ? (
              <div className="k-settings-section">
                <Consoles />
              </div>
            ) : null}
            {tab === "shortcuts" ? <ShortcutsSection /> : null}
            {tab === "privacy" ? (
              <div className="k-settings-content">
                <PrivacySection />
                {project ? (
                  <SettingsTable projectId={project.id} />
                ) : (
                  <EmptyState title={t("لا مشروع")} body={t("افتح مجلدًا لعرض إعدادات المشروع المحفوظة.")} />
                )}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}

function GeneralAppearanceSection() {
  const t = useT();
  const { lang, setLang } = useI18n();
  const [theme, setTheme] = useState<Theme>(() => {
    return (document.documentElement.getAttribute("data-theme") ?? "dark") as Theme;
  });
  const [previewOpen, setPreviewOpen] = useState(false);
  const [colors, setColors] = useState<CustomColors>(() => {
    try {
      const raw = localStorage.getItem("kiri.theme.custom");
      if (raw) return JSON.parse(raw) as CustomColors;
    } catch { /* ignore */ }
    return theme === "light"
      ? { preset: "default-light", ...PRESETS["default-light"] }
      : { preset: "default-dark", ...PRESETS["default-dark"] };
  });

  useEffect(() => {
    try { localStorage.setItem("kiri.theme", theme); } catch { /* ignore */ }
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  function updateColors(next: CustomColors) {
    setColors(next);
    applyCustomColors(next);
    try { localStorage.setItem("kiri.theme.custom", JSON.stringify(next)); } catch { /* ignore */ }
  }

  function pickPreset(presetId: string) {
    const p = PRESETS[presetId];
    if (!p) return;
    setTheme(p.theme);
    const next = { preset: presetId, bg: p.bg, fg: p.fg, accent: p.accent };
    setColors(next);
    applyCustomColors(null);
    try { localStorage.removeItem("kiri.theme.custom"); } catch { /* ignore */ }
  }

  return (
    <div className="k-settings-content">
      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("المظهر")}</h2>
        <div className="k-settings-group">
          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("الوضع")}</span>
              <span className="k-settings-row__desc">{t("اختر المظهر الداكن أو الفاتح أو متابعة النظام")}</span>
            </div>
            <div className="k-formrow">
              {(["dark", "light", "system"] as Theme[]).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={theme === value ? "primary" : "secondary"}
                  onClick={() => pickPreset(value === "light" ? "default-light" : "default-dark")}
                >
                  {value === "light" ? t("فاتحة") : value === "dark" ? t("داكنة") : t("حسب النظام")}
                </Button>
              ))}
            </div>
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("القالب الجاهز")}</span>
            </div>
            <select
              className="k-select"
              value={colors.preset}
              onChange={(e) => pickPreset(e.target.value)}
            >
              <option value="default-dark">Default Dark (#070708)</option>
              <option value="default-light">Default Light (#FFFFFF)</option>
              <option value="midnight">Midnight Indigo (#090A0F)</option>
            </select>
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("لون الخلفية")}</span>
            </div>
            <label className="k-color-pill" dir="ltr">
              <input type="color" value={colors.bg} onChange={(e) => updateColors({ ...colors, bg: e.target.value.toUpperCase() })} />
              <input className="k-color-pill__hex" value={colors.bg} onChange={(e) => updateColors({ ...colors, bg: e.target.value })} />
            </label>
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("لون النص الأساسي")}</span>
            </div>
            <label className="k-color-pill" dir="ltr">
              <input type="color" value={colors.fg} onChange={(e) => updateColors({ ...colors, fg: e.target.value.toUpperCase() })} />
              <input className="k-color-pill__hex" value={colors.fg} onChange={(e) => updateColors({ ...colors, fg: e.target.value })} />
            </label>
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("اللون المميّز (Accent)")}</span>
            </div>
            <label className="k-color-pill" dir="ltr">
              <input type="color" value={colors.accent} onChange={(e) => updateColors({ ...colors, accent: e.target.value.toUpperCase() })} />
              <input className="k-color-pill__hex" value={colors.accent} onChange={(e) => updateColors({ ...colors, accent: e.target.value })} />
            </label>
          </div>

          <button
            type="button"
            className="k-settings-row"
            style={{ inlineSize: "100%", background: "transparent", border: 0, cursor: "pointer", textAlign: "start" }}
            onClick={() => setPreviewOpen((v) => !v)}
          >
            <span className="k-settings-row__desc">{t("معاينة الكود")}</span>
            <span className="k-note">{previewOpen ? "▾" : "▸"}</span>
          </button>
          {previewOpen ? (
            <div className="k-settings-preview" dir="ltr">
              <pre><code>{`async function greet(user: string) {\n  return \`Hello, \${user}!\`;\n}`}</code></pre>
            </div>
          ) : null}
        </div>
      </section>

      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("اللغة")}</h2>
        <div className="k-settings-group">
          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("لغة الواجهة")}</span>
              <span className="k-settings-row__desc">{t("تتبدل الواجهة واتجاه النصوص فوراً")}</span>
            </div>
            <div className="k-formrow" role="group" aria-label={t("اللغة")}>
              {LANGS.map((code: Lang) => {
                const label = code === "ar" ? t("العربية") : t("الإنجليزية");
                return (
                  <Button
                    key={code}
                    size="sm"
                    variant={lang === code ? "primary" : "secondary"}
                    aria-pressed={lang === code}
                    onClick={() => setLang(code)}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function ShortcutsSection() {
  const t = useT();
  const rows = [
    { key: "Ctrl + K", label: t("لوحة الأوامر") },
    { key: "Ctrl + `", label: t("الطرفية والمشكلات") },
    { key: "Ctrl + B", label: t("طيّ أو فتح القائمة الجانبية") },
    { key: "Ctrl + Shift + D", label: t("تبديل المظهر (داكن / فاتح)") },
    { key: "Enter", label: t("إرسال الرسالة") },
    { key: "Shift + Enter", label: t("إدراج سطر جديد") },
    { key: "Escape", label: t("إغلاق النوافذ والقوائم المنبثقة") },
    { key: "Tab", label: t("التنقل بين عناصر التحكم") },
  ];
  return (
    <section className="k-settings-section">
      <h2 className="k-settings-section__title">{t("الاختصارات")}</h2>
      <div className="k-settings-group">
        {rows.map((r) => (
          <div className="k-settings-row" key={r.key}>
            <span className="k-settings-row__label">{r.label}</span>
            <span className="k-chip" dir="ltr"><Mono>{r.key}</Mono></span>
          </div>
        ))}
      </div>
    </section>
  );
}

function PrivacySection() {
  const t = useT();
  return (
    <section className="k-settings-section">
      <h2 className="k-settings-section__title">{t("الخصوصية والأمان")}</h2>
      <div className="k-settings-group">
        <div className="k-settings-row">
          <div className="k-settings-row__info">
            <span className="k-settings-row__label">{t("مخزن المفاتيح المشفّر")}</span>
            <span className="k-settings-row__desc">{t("تُحفظ مفاتيح API في مدير بيانات النظام ولا تخرج للواجهة.")}</span>
          </div>
          <Badge variant="success">{t("مفعّل")}</Badge>
        </div>
        <div className="k-settings-row">
          <div className="k-settings-row__info">
            <span className="k-settings-row__label">{t("تخزين المحادثات محلياً")}</span>
            <span className="k-settings-row__desc">{t("جميع السجلات وقاعدة SQLite محفوظة محلياً داخل جهازك فقط.")}</span>
          </div>
          <Badge variant="info">{t("محلي")}</Badge>
        </div>
      </div>
    </section>
  );
}

function SettingsTable({ projectId }: { projectId: string }) {
  const t = useT();
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [error, setError] = useState<string>();
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");

  async function save() {
    if (!key.trim()) return;
    try {
      await api.setSetting(projectId, key.trim(), value);
      setKey("");
      setValue("");
      await load();
    } catch (e) {
      setError(String(e));
    }
  }

  async function load() {
    try {
      const next = await api.listSettings(projectId);
      setRows(next);
      setError(undefined);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void load();
  }, [projectId]);

  return (
    <section className="k-card k-card--wide">
      <header className="k-card__head">
        <h2>{t("إعدادات المشروع")}</h2>
      </header>
      <div className="k-formrow">
        <label className="k-field">
          <span className="k-label">{t("المفتاح")}</span>
          <input className="k-input k-input--mono" dir="ltr" value={key} onChange={(event) => setKey(event.target.value)} />
        </label>
        <label className="k-field k-field--grow">
          <span className="k-label">{t("القيمة")}</span>
          <input className="k-input k-input--mono" dir="ltr" value={value} onChange={(event) => setValue(event.target.value)} />
        </label>
        <Button variant="secondary" disabled={!key.trim()} onClick={() => void save()}>{t("حفظ")}</Button>
      </div>
      {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}
      {rows.length === 0 ? (
        <p className="k-note">
          {t("لا إعدادات مخصّصة محفوظة لهذا المشروع؛ يعمل المحرك على القيم الافتراضية.")}
        </p>
      ) : (
        <div className="k-tablewrap">
          <table className="k-table">
            <thead>
              <tr>
                <th>{t("المفتاح")}</th>
                <th>{t("القيمة")}</th>
                <th>{t("المصدر")}</th>
                <th>{t("الملف")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key + i}>
                  <td><Mono>{r.key}</Mono></td>
                  <td><Mono>{r.value}</Mono></td>
                  <td><Badge variant="neutral">{originLabel(r.source)}</Badge></td>
                  <td className="k-path">{r.filePath ? <Mono>{r.filePath}</Mono> : <span className="k-note">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
