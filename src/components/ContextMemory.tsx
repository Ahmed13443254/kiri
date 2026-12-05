// S13 Context & memory meter.
//
// The two honest meters: the engine's own `getContextUsage` breakdown (by
// category, skill and tool) and the cost rollup the host computes from
// `usage` rows. Neither is estimated in the renderer.

import { useEffect, useState } from "react";
import { api, type CostRollup } from "../lib/engine";
import { Badge, Button, EmptyState, Mono } from "./primitives";
import { formatCost } from "../lib/labels";
import { currentLang, t, tf } from "../lib/i18n";
import { useStore } from "../lib/store";

interface ContextUsage {
  total_tokens?: number;
  context_window?: number;
  percent?: number;
  categories?: Record<string, number>;
  skills?: Record<string, number>;
  tools?: Record<string, number>;
  estimated?: boolean;
}

export function ContextMemory() {
  const session = useStore((s) => s.activeSession);
  const project = useStore((s) => s.activeProject);
  const [usage, setUsage] = useState<ContextUsage>();
  const [memory, setMemory] = useState<{ path: string; scope: string }[]>([]);
  const [cost, setCost] = useState<CostRollup>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!session || !project) return;
    setBusy(true);
    try {
      const [next, files, rollup] = await Promise.all([
        api.contextUsage(session.id) as Promise<ContextUsage>,
        api.listMemory(project.id).catch(() => []),
        api.costRollup(project.id).catch(() => undefined),
      ]);
      setUsage(next);
      setMemory(files);
      setCost(rollup);
      setError(undefined);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  async function compact() {
    if (!session) return;
    setBusy(true);
    try {
      await api.compactSession(session.id);
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const pct = usage?.percent ?? 0;
  const sessionMicros =
    cost?.sessions.find((row) => row.sessionId === session?.id)?.costMicros ??
    session?.costMicros ??
    0;

  return (
    <main className="k-main k-main--page">
      <section className="k-page">
        <header className="k-page__head">
          <h1>{t("السياق والذاكرة")}</h1>
          <p className="k-note">
            {t("نسبةً إلى نافذة النموذج. المصدر هو المحرك (getContextUsage)، لا عدّ محلي في الواجهة.")}
          </p>
        </header>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        {!session ? (
          <EmptyState title={t("لا جلسة مفتوحة")} body={t("افتح جلسة لعرض استهلاك نافذة السياق.")} />
        ) : (
          <>
            <section className="k-meter-block" aria-label={t("استهلاك السياق")}>
              {usage ? (
                <div
                  className="k-meter"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={usage.context_window ?? 1}
                  aria-valuenow={usage.total_tokens ?? 0}
                  aria-valuetext={tf("{pct}% من النافذة، {used} من {window} رمز", {
                    pct,
                    used: fmt(usage.total_tokens),
                    window: fmt(usage.context_window),
                  })}
                  aria-label={t("استهلاك السياق")}
                >
                  <span className={pct >= 80 ? "k-meter__fill k-meter__fill--near" : "k-meter__fill"} style={{ inlineSize: `${Math.min(100, pct)}%` }} />
                </div>
              ) : (
                <div className="k-meter" aria-label={t("استهلاك السياق غير متاح")}>
                  <span className="k-meter__fill" style={{ inlineSize: "0%" }} />
                </div>
              )}
              <p className="k-meta">
                <Mono>{`${pct}% · ${fmt(usage?.total_tokens)} / ${fmt(usage?.context_window)}`}</Mono>
                <span className="k-sr-only">{t("رمز")}</span>
                {pct >= 80 ? <Badge variant="warning">{t("قرب الحد")}</Badge> : null}
                {usage?.estimated ? <Badge variant="neutral">{t("تقديري")}</Badge> : null}
              </p>
              <Button variant="secondary" size="sm" busy={busy} onClick={() => void refresh()}>
                {t("تحديث")}
              </Button>
              <Button variant="ghost" size="sm" busy={busy} onClick={() => void compact()}>
                {t("ضغط السياق")}
              </Button>
            </section>

            <section className="k-card">
              <header className="k-card__head">
                <h2>{t("التكلفة")}</h2>
              </header>
              <table className="k-table k-table--compact">
                <tbody>
                  <tr>
                    <th scope="row">{t("هذه الجلسة")}</th>
                    <td className="k-num"><Mono>{formatCost(sessionMicros)}</Mono></td>
                  </tr>
                  <tr>
                    <th scope="row">{t("المشروع")}</th>
                    <td className="k-num"><Mono>{formatCost(cost?.projectMicros ?? 0)}</Mono></td>
                  </tr>
                </tbody>
              </table>
              <p className="k-note">{t("تُحسب من صفوف الاستخدام في الفهرس، لا من جمع عائم في الواجهة.")}</p>
            </section>

            <h2 className="k-section-title">{t("حسب الفئة")}</h2>
            <BreakdownTable rows={usage?.categories} />

            <h2 className="k-section-title">{t("حسب المهارة")}</h2>
            <BreakdownTable rows={usage?.skills} />

            <h2 className="k-section-title">{t("حسب الأداة")}</h2>
            <BreakdownTable rows={usage?.tools} />

            <h2 className="k-section-title">{t("ملفات الذاكرة")}</h2>
            {memory.length === 0 ? (
              <p className="k-note">{t("لا ملفات CLAUDE.md أو KIRI.md أو AGENTS.md مكتشفة لهذا المشروع.")}</p>
            ) : (
              <ul className="k-filelist" role="list">
                {memory.map((file) => (
                  <li key={file.path}>
                    <Mono>{file.path}</Mono>
                    <Badge variant="neutral">{file.scope === "user" ? t("مستخدم") : t("مشروع")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function BreakdownTable({ rows }: { rows?: Record<string, number> }) {
  const entries = Object.entries(rows ?? {}).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    return <p className="k-note">{t("لا بيانات بعد.")}</p>;
  }
  const max = Math.max(...entries.map((e) => e[1]), 1);
  return (
    <div className="k-tablewrap">
      <table className="k-table k-table--compact">
        <tbody>
          {entries.map(([k, v]) => (
            <tr key={k}>
              <td className="k-mono" dir="ltr">{k}</td>
              <td className="k-barcell">
                <span className="k-bar" style={{ inlineSize: `${(v / max) * 100}%` }} />
              </td>
              <td className="k-num">{v.toLocaleString(currentLang())}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fmt(n?: number): string {
  if (!n) return "—";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(n >= 10_000 ? 0 : 1) + "k";
  return String(n);
}
