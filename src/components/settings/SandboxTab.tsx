import { useEffect, useState } from "react";
import { api } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { useT } from "../../lib/useI18n";
import { useToast } from "../../lib/toast";
import { Button, EmptyState } from "../primitives";

interface SandboxState {
  enabled: boolean;
  failIfUnavailable: boolean;
  autoAllowSandboxed: boolean;
  allowUnsandboxedFallback: boolean;
  deniedPathsText: string;
  excludedCommandsText: string;
  writableRootsText: string;
}

const DEFAULT_SANDBOX: SandboxState = {
  enabled: false,
  failIfUnavailable: false,
  autoAllowSandboxed: false,
  allowUnsandboxedFallback: true,
  deniedPathsText: "~/.ssh\n~/.aws\n**/.env*",
  excludedCommandsText: "",
  writableRootsText: "",
};

function toLines(arr: unknown): string {
  if (!Array.isArray(arr)) return "";
  return arr.filter((x): x is string => typeof x === "string").join("\n");
}

function fromLines(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function SandboxTab() {
  const t = useT();
  const project = useStore((s) => s.activeProject);
  const pushToast = useToast((s) => s.push);

  const [state, setState] = useState<SandboxState>(DEFAULT_SANDBOX);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!project) return;
    let alive = true;
    setLoading(true);
    void api
      .getV2Config<Record<string, unknown>>(project.id, "sandbox_config")
      .then((res) => {
        if (!alive) return;
        const hasKeys = res && Object.keys(res).length > 0;
        if (!hasKeys) {
          setState(DEFAULT_SANDBOX);
          return;
        }
        setState({
          enabled: Boolean(res.enabled),
          failIfUnavailable: Boolean(res.failIfUnavailable),
          autoAllowSandboxed: Boolean(res.autoAllowSandboxed),
          allowUnsandboxedFallback:
            res.allowUnsandboxedFallback === undefined ? true : Boolean(res.allowUnsandboxedFallback),
          deniedPathsText:
            res.deniedPaths !== undefined ? toLines(res.deniedPaths) : DEFAULT_SANDBOX.deniedPathsText,
          excludedCommandsText: toLines(res.excludedCommands),
          writableRootsText: toLines(res.writableRoots),
        });
        setError(undefined);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [project?.id]);

  async function save() {
    if (!project) return;
    setSaving(true);
    setError(undefined);
    try {
      await api.saveV2Config(project.id, "sandbox_config", {
        enabled: state.enabled,
        failIfUnavailable: state.failIfUnavailable,
        autoAllowSandboxed: state.autoAllowSandboxed,
        allowUnsandboxedFallback: state.allowUnsandboxedFallback,
        deniedPaths: fromLines(state.deniedPathsText),
        excludedCommands: fromLines(state.excludedCommandsText),
        writableRoots: fromLines(state.writableRootsText),
      });
      pushToast(t("تم حفظ إعدادات العزل والأمان"), "success");
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  if (!project) {
    return (
      <EmptyState
        title={t("لا مشروع")}
        body={t("افتح مجلدًا لضبط إعدادات عزل أوامر الصدفة لهذا المشروع.")}
      />
    );
  }

  return (
    <div className="k-settings-content">
      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("عزل أوامر الصدفة (OS Sandbox)")}</h2>
        <p className="k-note">
          {t("يستخدم bwrap على Linux و sandbox-exec على macOS و Job Objects مع حارس المسارات على Windows.")}
        </p>

        <div className="k-settings-group">
          <label className="k-settings-row" style={{ cursor: "pointer" }}>
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("تفعيل العزل لأداة Bash")}</span>
              <span className="k-settings-row__desc">{t("تقييد أوامر الصدفة بالمسارات المسموح بها ومنع قراءة الأسرار.")}</span>
            </div>
            <input
              type="checkbox"
              checked={state.enabled}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, enabled: e.target.checked }))}
            />
          </label>

          <label className="k-settings-row" style={{ cursor: "pointer" }}>
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("سماح تلقائي للأوامر المعزولة بالكامل")}</span>
              <span className="k-settings-row__desc">{t("يسري فقط على الأنظمة ذات العزل الكامل لنظام الملفات (Linux bwrap / macOS).")}</span>
            </div>
            <input
              type="checkbox"
              checked={state.autoAllowSandboxed}
              disabled={loading || saving || !state.enabled}
              onChange={(e) => setState((s) => ({ ...s, autoAllowSandboxed: e.target.checked }))}
            />
          </label>

          <label className="k-settings-row" style={{ cursor: "pointer" }}>
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("رفض التنفيذ إذا لم يتوفر محرك العزل")}</span>
              <span className="k-settings-row__desc">{t("يمنع الرجوع للتنفيذ العادي إذا كان العزل غير متاح على الجهاز.")}</span>
            </div>
            <input
              type="checkbox"
              checked={state.failIfUnavailable}
              disabled={loading || saving || !state.enabled}
              onChange={(e) =>
                setState((s) => ({
                  ...s,
                  failIfUnavailable: e.target.checked,
                  allowUnsandboxedFallback: e.target.checked ? false : s.allowUnsandboxedFallback,
                }))
              }
            />
          </label>
        </div>
      </section>

      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("المسارات والاستثناءات")}</h2>
        <div className="k-settings-group" style={{ padding: 14, display: "grid", gap: 12 }}>
          <label className="k-field">
            <span className="k-label">{t("المسارات المحظورة (مسار في كل سطر)")}</span>
            <textarea
              className="k-input k-input--mono"
              dir="ltr"
              rows={3}
              value={state.deniedPathsText}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, deniedPathsText: e.target.value }))}
            />
          </label>

          <label className="k-field">
            <span className="k-label">{t("الأوامر المستثناة من العزل (أمر في كل سطر)")}</span>
            <textarea
              className="k-input k-input--mono"
              dir="ltr"
              rows={2}
              placeholder="docker *"
              value={state.excludedCommandsText}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, excludedCommandsText: e.target.value }))}
            />
          </label>

          <label className="k-field">
            <span className="k-label">{t("جذور الكتابة الإضافية (اتركها فارغة لاستخدام مجلد المشروع فقط)")}</span>
            <textarea
              className="k-input k-input--mono"
              dir="ltr"
              rows={2}
              value={state.writableRootsText}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, writableRootsText: e.target.value }))}
            />
          </label>
        </div>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        <div className="k-formrow" style={{ marginTop: 12 }}>
          <Button variant="primary" busy={saving} disabled={loading || saving} onClick={() => void save()}>
            {t("حفظ")}
          </Button>
          <Button
            variant="ghost"
            disabled={loading || saving}
            onClick={() => setState(DEFAULT_SANDBOX)}
          >
            {t("إعادة للافتراضي")}
          </Button>
        </div>
      </section>
    </div>
  );
}
