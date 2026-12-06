import { useEffect, useState } from "react";
import { api } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { useT } from "../../lib/useI18n";
import { useToast } from "../../lib/toast";
import { Button, EmptyState } from "../primitives";

interface GuardrailsState {
  maxStepsPerTurn: number;
  maxSubagentDepth: number;
  doomLoopThreshold: number;
  spillCapKb: number;
  sessionBudgetUsd: string;
  dailyBudgetUsd: string;
  budgetAction: "warn" | "pause_for_approval";
}

const DEFAULT_STATE: GuardrailsState = {
  maxStepsPerTurn: 40,
  maxSubagentDepth: 2,
  doomLoopThreshold: 3,
  spillCapKb: 12,
  sessionBudgetUsd: "",
  dailyBudgetUsd: "",
  budgetAction: "warn",
};

export function GuardrailsTab() {
  const t = useT();
  const project = useStore((s) => s.activeProject);
  const pushToast = useToast((s) => s.push);

  const [state, setState] = useState<GuardrailsState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!project) return;
    let alive = true;
    setLoading(true);
    void api
      .getV2Config<Record<string, unknown>>(project.id, "guardrails_config")
      .then((res) => {
        if (!alive) return;
        const capBytes = Number(res?.spillCapBytes ?? 12 * 1024);
        const sessUsd = res?.sessionBudgetUsd;
        const dayUsd = res?.dailyBudgetUsd;
        const act = res?.budgetAction === "pause_for_approval" ? "pause_for_approval" : "warn";
        setState({
          maxStepsPerTurn: Number(res?.maxStepsPerTurn ?? 40),
          maxSubagentDepth: Number(res?.maxSubagentDepth ?? 2),
          doomLoopThreshold: Number(res?.doomLoopThreshold ?? 3),
          spillCapKb: Math.max(1, Math.round(capBytes / 1024)),
          sessionBudgetUsd: typeof sessUsd === "number" ? String(sessUsd) : "",
          dailyBudgetUsd: typeof dayUsd === "number" ? String(dayUsd) : "",
          budgetAction: act,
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
      const parsedSession = state.sessionBudgetUsd.trim()
        ? Number(state.sessionBudgetUsd.trim())
        : null;
      const parsedDaily = state.dailyBudgetUsd.trim()
        ? Number(state.dailyBudgetUsd.trim())
        : null;
      if (parsedSession !== null && (!Number.isFinite(parsedSession) || parsedSession <= 0)) {
        setError(t("ميزانية الجلسة يجب أن تكون رقماً موجباً."));
        setSaving(false);
        return;
      }
      if (parsedDaily !== null && (!Number.isFinite(parsedDaily) || parsedDaily <= 0)) {
        setError(t("الميزانية اليومية يجب أن تكون رقماً موجباً."));
        setSaving(false);
        return;
      }
      await api.saveV2Config(project.id, "guardrails_config", {
        maxStepsPerTurn: Math.max(1, Math.min(200, Math.round(state.maxStepsPerTurn || 40))),
        maxSubagentDepth: Math.max(0, Math.min(6, Math.round(state.maxSubagentDepth || 0))),
        doomLoopThreshold: Math.max(2, Math.min(10, Math.round(state.doomLoopThreshold || 3))),
        spillCapBytes: Math.max(1, Math.round(state.spillCapKb || 12)) * 1024,
        sessionBudgetUsd: parsedSession,
        dailyBudgetUsd: parsedDaily,
        budgetAction: state.budgetAction,
      });
      pushToast(t("تم حفظ إعدادات الحدود والميزانية"), "success");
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
        body={t("افتح مجلدًا لضبط حدود التنفيذ والميزانية لهذا المشروع.")}
      />
    );
  }

  return (
    <div className="k-settings-content">
      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("ضوابط حلقة الوكيل")}</h2>
        <div className="k-settings-group">
          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("الحد الأقصى لخطوات الدور")}</span>
              <span className="k-settings-row__desc">{t("يوقف الدور تلقائياً إذا تجاوز الوكيل هذا العدد من نداءات الأدوات.")}</span>
            </div>
            <input
              type="number"
              min={1}
              max={200}
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 110 }}
              value={state.maxStepsPerTurn}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, maxStepsPerTurn: Number(e.target.value) }))}
            />
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("أقصى عمق للوكلاء الفرعيين")}</span>
              <span className="k-settings-row__desc">{t("يمنع التفويض المتكرر اللانهائي بين الوكلاء الفرعيين.")}</span>
            </div>
            <input
              type="number"
              min={0}
              max={6}
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 110 }}
              value={state.maxSubagentDepth}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, maxSubagentDepth: Number(e.target.value) }))}
            />
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("عتبة كشف الحلقة المفرغة (Doom-Loop)")}</span>
              <span className="k-settings-row__desc">{t("عدد المحاولات الفاشلة المتطابقة المتتالية قبل إيقاف التكرار.")}</span>
            </div>
            <input
              type="number"
              min={2}
              max={10}
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 110 }}
              value={state.doomLoopThreshold}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, doomLoopThreshold: Number(e.target.value) }))}
            />
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("حد تفريغ مخرجات الأدوات للقرص (KB)")}</span>
              <span className="k-settings-row__desc">{t("المخرجات الأكبر من هذا الحد تُحفظ مؤقتاً على القرص لحماية نافذة السياق.")}</span>
            </div>
            <input
              type="number"
              min={1}
              max={512}
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 110 }}
              value={state.spillCapKb}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, spillCapKb: Number(e.target.value) }))}
            />
          </div>
        </div>
      </section>

      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("سقف الميزانية (USD)")}</h2>
        <div className="k-settings-group">
          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("سقف الجلسة الواحدة ($)")}</span>
              <span className="k-settings-row__desc">{t("اتركه فارغاً لعدم تقييد الجلسة بميزانية.")}</span>
            </div>
            <input
              type="text"
              inputMode="decimal"
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 130 }}
              placeholder="2.50"
              value={state.sessionBudgetUsd}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, sessionBudgetUsd: e.target.value }))}
            />
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("السقف اليومي ($)")}</span>
              <span className="k-settings-row__desc">{t("الحد التراكمي للإنفاق اليومي عبر الجلسات.")}</span>
            </div>
            <input
              type="text"
              inputMode="decimal"
              className="k-input k-input--mono"
              dir="ltr"
              style={{ maxInlineSize: 130 }}
              placeholder="10.00"
              value={state.dailyBudgetUsd}
              disabled={loading || saving}
              onChange={(e) => setState((s) => ({ ...s, dailyBudgetUsd: e.target.value }))}
            />
          </div>

          <div className="k-settings-row">
            <div className="k-settings-row__info">
              <span className="k-settings-row__label">{t("الإجراء عند بلوغ الميزانية")}</span>
              <span className="k-settings-row__desc">{t("تنبيه فقط مع الاستمرار، أو إيقاف وطلب موافقتك قبل المتابعة.")}</span>
            </div>
            <select
              className="k-select"
              value={state.budgetAction}
              disabled={loading || saving}
              onChange={(e) =>
                setState((s) => ({
                  ...s,
                  budgetAction: e.target.value === "pause_for_approval" ? "pause_for_approval" : "warn",
                }))
              }
            >
              <option value="warn">{t("تنبيه مع الاستمرار")}</option>
              <option value="pause_for_approval">{t("إيقاف وطلب الموافقة")}</option>
            </select>
          </div>
        </div>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        <div className="k-formrow" style={{ marginTop: 12 }}>
          <Button variant="primary" busy={saving} disabled={loading || saving} onClick={() => void save()}>
            {t("حفظ")}
          </Button>
          <Button
            variant="ghost"
            disabled={loading || saving}
            onClick={() => setState(DEFAULT_STATE)}
          >
            {t("إعادة للافتراضي")}
          </Button>
        </div>
      </section>
    </div>
  );
}
