import { useEffect, useState } from "react";
import { api, type CronJobRow } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { useT } from "../../lib/useI18n";
import { useToast } from "../../lib/toast";
import { Badge, Button, EmptyState, Mono } from "../primitives";

export function AutomationsTab() {
  const t = useT();
  const project = useStore((s) => s.activeProject);
  const activeSession = useStore((s) => s.activeSession);
  const pushToast = useToast((s) => s.push);

  const [jobs, setJobs] = useState<CronJobRow[]>([]);
  const [cron, setCron] = useState("@daily");
  const [prompt, setPrompt] = useState("");
  const [recurring, setRecurring] = useState(true);
  const [useWorktree, setUseWorktree] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function refresh() {
    if (!project) return;
    try {
      const rows = await api.listCronJobs(project.id);
      setJobs(rows);
      setError(undefined);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!project || !cron.trim() || !prompt.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.createCronJob({
        projectId: project.id,
        cron: cron.trim(),
        prompt: prompt.trim(),
        sessionId: activeSession?.id,
        recurring,
        useWorktree,
      });
      setPrompt("");
      pushToast(t("تمت إضافة المهمة المجدولة"), "success");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(job: CronJobRow) {
    setBusy(true);
    try {
      await api.toggleCronJob(job.id, !job.enabled);
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await api.deleteCronJob(id);
      pushToast(t("تم حذف المهمة المجدولة"), "info");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!project) {
    return (
      <EmptyState
        title={t("لا مشروع")}
        body={t("افتح مجلدًا لإنشاء وإدارة المهام المجدولة المحلية.")}
      />
    );
  }

  return (
    <div className="k-settings-content">
      <section className="k-settings-section">
        <h2 className="k-settings-section__title">{t("المهام المجدولة المحلية (Cron)")}</h2>
        <p className="k-note">
          {t("تعمل محلياً داخل التطبيق بدون أي خادم خارجي. تدعم تعابير Cron القياسية أو @hourly و @daily و @every 2h.")}
        </p>

        <form
          className="k-settings-group"
          style={{ padding: 14, display: "grid", gap: 12 }}
          onSubmit={(e) => void create(e)}
        >
          <div className="k-formrow">
            <label className="k-field">
              <span className="k-label">{t("الجدول الزمني")}</span>
              <input
                className="k-input k-input--mono"
                dir="ltr"
                value={cron}
                onChange={(e) => setCron(e.target.value)}
                placeholder="0 9 * * * / @daily / @every 2h"
                required
              />
            </label>
            <div className="k-formrow" style={{ alignSelf: "end" }}>
              {["@hourly", "@daily", "@weekly", "@every 30m"].map((preset) => (
                <Button
                  key={preset}
                  size="sm"
                  variant={cron === preset ? "primary" : "ghost"}
                  onClick={() => setCron(preset)}
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>

          <label className="k-field">
            <span className="k-label">{t("التعليمات للوكيل")}</span>
            <textarea
              className="k-input"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("مثال: شغّل الاختبارات ولخّص أي فشل جديد في الكود")}
              required
            />
          </label>

          <div className="k-formrow" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div className="k-formrow">
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={recurring}
                  onChange={(e) => setRecurring(e.target.checked)}
                />
                <span className="k-note">{t("مهمة متكررة")}</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={useWorktree}
                  onChange={(e) => setUseWorktree(e.target.checked)}
                />
                <span className="k-note">{t("تشغيل داخل شجرة عمل معزولة (Worktree)")}</span>
              </label>
            </div>
            <Button variant="primary" type="submit" busy={busy} disabled={busy || !cron.trim() || !prompt.trim()}>
              {t("إضافة مهمة مجدولة")}
            </Button>
          </div>
        </form>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        {jobs.length === 0 ? (
          <EmptyState
            title={t("لا مهام مجدولة")}
            body={t("أضف أول مهمة مجدولة أعلاه لتشغيل فحوصات أو تقارير دورية محلياً.")}
          />
        ) : (
          <div className="k-tablewrap" style={{ marginTop: 12 }}>
            <table className="k-table">
              <thead>
                <tr>
                  <th>{t("الجدول الزمني")}</th>
                  <th>{t("التعليمات")}</th>
                  <th>{t("الحالة")}</th>
                  <th>{t("التشغيل القادم")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <Mono>{job.cron}</Mono>
                    </td>
                    <td>{job.prompt}</td>
                    <td>
                      <Badge variant={job.enabled ? "success" : "neutral"}>
                        {job.enabled ? t("مفعّلة") : t("معطّلة")}
                      </Badge>
                    </td>
                    <td>
                      <Mono>{job.nextRun ? job.nextRun.slice(0, 16).replace("T", " ") : "—"}</Mono>
                    </td>
                    <td className="k-table__actions">
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void toggle(job)}>
                        {job.enabled ? t("تعطيل") : t("تفعيل")}
                      </Button>
                      <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => void remove(job.id)}>
                        {t("حذف")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
