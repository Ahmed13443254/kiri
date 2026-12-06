import { useEffect, useState } from "react";
import { api } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { useT } from "../../lib/useI18n";
import { useToast } from "../../lib/toast";
import { Button, EmptyState } from "../primitives";

interface ModelRoutingConfig {
  mainModel: string;
  planModel: string;
  subagentModel: string;
  fastModel: string;
}

const EMPTY_ROUTING: ModelRoutingConfig = {
  mainModel: "",
  planModel: "",
  subagentModel: "",
  fastModel: "",
};

export function ModelRoutingTab() {
  const t = useT();
  const project = useStore((s) => s.activeProject);
  const activeProvider = useStore((s) => s.activeProvider);
  const pushToast = useToast((s) => s.push);

  const [cfg, setCfg] = useState<ModelRoutingConfig>(EMPTY_ROUTING);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const knownModels = (activeProvider?.models ?? []).map((m) => m.id).filter(Boolean);

  useEffect(() => {
    if (!project) return;
    let alive = true;
    setLoading(true);
    void api
      .getV2Config<Partial<ModelRoutingConfig>>(project.id, "model_routing")
      .then((res) => {
        if (!alive) return;
        setCfg({
          mainModel: res?.mainModel ?? "",
          planModel: res?.planModel ?? "",
          subagentModel: res?.subagentModel ?? "",
          fastModel: res?.fastModel ?? "",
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
      const payload = {
        mainModel: cfg.mainModel.trim() || null,
        planModel: cfg.planModel.trim() || null,
        subagentModel: cfg.subagentModel.trim() || null,
        fastModel: cfg.fastModel.trim() || null,
      };
      await api.saveV2Config(project.id, "model_routing", payload);
      pushToast(t("تم حفظ إعدادات توجيه النماذج"), "success");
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
        body={t("افتح مجلدًا لتخصيص توجيه النماذج لهذا المشروع.")}
      />
    );
  }

  const fields: {
    key: keyof ModelRoutingConfig;
    label: string;
    desc: string;
    placeholder: string;
  }[] = [
    {
      key: "mainModel",
      label: t("النموذج الرئيسي (Main)"),
      desc: t("يُستخدم في المحادثة والتنفيذ القياسي عند عدم تحديد نموذج للجلسة."),
      placeholder: activeProvider?.default_model || "claude-opus-5-5",
    },
    {
      key: "planModel",
      label: t("نموذج التخطيط (Plan)"),
      desc: t("يُستخدم تلقائياً عند تفعيل وضع الخطة لتحليل المعمارية قبل التعديل."),
      placeholder: activeProvider?.default_model || "claude-opus-5-5",
    },
    {
      key: "subagentModel",
      label: t("نموذج الوكلاء الفرعيين (Subagent)"),
      desc: t("النموذج الافتراضي للوكلاء الفرعيين ما لم يحدد ملف الوكيل نموذجاً خاصاً."),
      placeholder: "claude-sonnet-5-5",
    },
    {
      key: "fastModel",
      label: t("النموذج السريع (Fast)"),
      desc: t("يُستخدم لضغط السياق التلقائي وتقييم خطافات الصلاحيات لتقليل التكلفة."),
      placeholder: "claude-haiku-5-5",
    },
  ];

  return (
    <div className="k-settings-content">
      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("توجيه النماذج حسب الدور")}</h2>
        <p className="k-note">
          {t("اترك أي حقل فارغاً لاستخدام النموذج النشط للجلسة. تُطبَّق التغييرات فوراً على الجلسات الحيّة.")}
        </p>

        {knownModels.length > 0 ? (
          <datalist id="k-provider-models">
            {knownModels.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        ) : null}

        <div className="k-settings-group">
          {fields.map((f) => (
            <div className="k-settings-row" key={f.key}>
              <div className="k-settings-row__info">
                <span className="k-settings-row__label">{f.label}</span>
                <span className="k-settings-row__desc">{f.desc}</span>
              </div>
              <input
                className="k-input k-input--mono"
                dir="ltr"
                list={knownModels.length > 0 ? "k-provider-models" : undefined}
                value={cfg[f.key]}
                disabled={loading || saving}
                placeholder={f.placeholder}
                onChange={(e) => setCfg((prev) => ({ ...prev, [f.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        <div className="k-formrow" style={{ marginTop: 12 }}>
          <Button variant="primary" busy={saving} disabled={loading || saving} onClick={() => void save()}>
            {t("حفظ")}
          </Button>
          <Button
            variant="ghost"
            disabled={loading || saving}
            onClick={() => setCfg(EMPTY_ROUTING)}
          >
            {t("إعادة للافتراضي")}
          </Button>
        </div>
      </section>
    </div>
  );
}
