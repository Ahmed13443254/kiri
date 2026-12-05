// S09 Resume & fork picker.
//
// "Open a conversation" must open month-old transcripts as readily as live
// ones (recon, F03): the engine resumes from a session id or an absolute
// .jsonl path, and this screen lists the files on disk so a session the index
// never saw is still reachable.

import { useEffect, useRef, useState } from "react";
import { api, type SessionRow, type TranscriptRow } from "../lib/engine";
import { Badge, Button, EmptyState, Mono } from "./primitives";
import { sessionTitle, statusLabel } from "../lib/labels";
import { currentLang, t } from "../lib/i18n";
import { useStore } from "../lib/store";

type Tab = "index" | "files";

export function ResumePicker() {
  const project = useStore((s) => s.activeProject);
  const sessions = useStore((s) => s.sessions);
  const [files, setFiles] = useState<TranscriptRow[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [tab, setTab] = useState<Tab>("index");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!project) {
        setFiles([]);
        return;
      }
      try {
        const next = await api.listTranscripts(project.id);
        if (alive) {
          setFiles(next);
          setError(undefined);
        }
      } catch (e) {
        if (alive) setError(String(e));
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [project?.id]);

  async function resume(target: string, fork: boolean) {
    if (!project) return;
    setBusy(target + (fork ? ":fork" : ":resume"));
    try {
      const p = await api.spawnSession({
        projectId: project.id,
        cwd: project.path,
        permissionMode: "default",
        resume: target,
        forkOf: fork ? target : undefined,
      });
      const sessions = await api.listSessions(project.id);
      const row = sessions.find((s) => s.id === p.sessionId);
      useStore.setState({ sessions, screen: "s01" });
      if (row) await useStore.getState().selectSession(row);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(undefined);
    }
  }

  // Arrow-key movement is the other half of the tab pattern: a tablist that
  // only responds to clicks is announced as tabs and behaves as buttons.
  function onTabKey(event: React.KeyboardEvent, index: number) {
    const order: Tab[] = ["index", "files"];
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % order.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + order.length) % order.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = order.length - 1;
    else return;
    event.preventDefault();
    setTab(order[next]);
    tabs.current[next]?.focus();
  }

  if (!project) {
    return (
      <main className="k-main k-main--page k-main--center">
        <section className="k-page">
          <EmptyState title={t("لا مشروع مفتوح")} body={t("استخدم زر «فتح مجلد» في الأعلى لاختيار مشروع.")} />
        </section>
      </main>
    );
  }

  const order: Tab[] = ["index", "files"];

  return (
    <main className="k-main k-main--page">
      <section className="k-page">
        <header className="k-page__head">
          <h1>{t("استئناف أو تفرّع")}</h1>
          <p className="k-note">
            {t("الاستئناف يعيد فتح الجلسة نفسها على ملف السيرة ذاته. التفرّع ينسخ التاريخ إلى معرّف جديد ويترك الأصل كما هو.")}
          </p>
        </header>

        <div className="k-tabs" role="tablist" aria-label={t("مصدر الاستئناف")}>
          <button
            ref={(el) => { tabs.current[0] = el; }}
            type="button"
            role="tab"
            id="resume-tab-index"
            aria-controls="resume-panel"
            aria-selected={tab === "index"}
            tabIndex={tab === "index" ? 0 : -1}
            className={`k-tab ${tab === "index" ? "is-selected" : ""}`}
            onClick={() => setTab("index")}
            onKeyDown={(event) => onTabKey(event, 0)}
          >
            {t("من الفهرس")}
          </button>
          <button
            ref={(el) => { tabs.current[1] = el; }}
            type="button"
            role="tab"
            id="resume-tab-files"
            aria-controls="resume-panel"
            aria-selected={tab === "files"}
            tabIndex={tab === "files" ? 0 : -1}
            className={`k-tab ${tab === "files" ? "is-selected" : ""}`}
            onClick={() => setTab("files")}
            onKeyDown={(event) => onTabKey(event, 1)}
          >
            {t("ملفات السيرة")}
          </button>
        </div>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        <div
          id="resume-panel"
          role="tabpanel"
          aria-labelledby={`resume-tab-${order[tab === "index" ? 0 : 1]}`}
        >
          {tab === "index" ? (
            <SessionTable sessions={sessions} busy={busy} onResume={resume} />
          ) : (
            <FileTable files={files} busy={busy} onResume={resume} />
          )}
        </div>
      </section>
    </main>
  );
}

function SessionTable(props: {
  sessions: SessionRow[];
  busy?: string;
  onResume: (target: string, fork: boolean) => Promise<void>;
}) {
  const { sessions, busy, onResume } = props;
  if (sessions.length === 0) {
    return (
      <EmptyState
        title={t("لا جلسات في الفهرس")}
        body={t("جرّب تبويب ملفات السيرة؛ الملف الذي كتبه المحرك موجود حتى لو لم يُفهرس بعد.")}
      />
    );
  }
  return (
    <div className="k-tablewrap">
      <table className="k-table">
        <thead>
          <tr>
            <th>{t("العنوان")}</th>
            <th>{t("النموذج")}</th>
            <th>{t("الحالة")}</th>
            <th>{t("الأدوار")}</th>
            <th>{t("آخر تحديث")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td>{sessionTitle(s.title)}</td>
              <td><Mono>{s.model}</Mono></td>
              <td>
                <Badge
                  variant={
                    s.missingTranscript
                      ? "danger"
                      : s.status === "active"
                        ? "running"
                        : s.status === "error"
                          ? "danger"
                          : s.status === "done"
                            ? "success"
                            : "neutral"
                  }
                >
                  {s.missingTranscript ? t("بلا ملف") : statusLabel(s.status)}
                </Badge>
              </td>
              <td>{s.turnCount}</td>
              <td><Mono>{shortTime(s.updatedAt)}</Mono></td>
              <td className="k-table__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  busy={busy === s.id + ":resume"}
                  disabled={busy != null || s.missingTranscript}
                  onClick={() => void onResume(s.id, false)}
                >
                  {t("استئناف")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  busy={busy === s.id + ":fork"}
                  disabled={busy != null || s.missingTranscript}
                  onClick={() => void onResume(s.id, true)}
                >
                  {t("تفرّع")}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FileTable(props: {
  files: TranscriptRow[];
  busy?: string;
  onResume: (target: string, fork: boolean) => Promise<void>;
}) {
  const { files, busy, onResume } = props;
  if (files.length === 0) {
    return (
      <EmptyState
        title={t("لا ملفات سيرة")}
        body={t("لم يكتب المحرك أي .jsonl لهذا المشروع بعد. أرسل أول رسالة وستظهر هنا.")}
      />
    );
  }
  return (
    <div className="k-tablewrap">
      <table className="k-table">
        <thead>
          <tr>
            <th>{t("المعرّف")}</th>
            <th>{t("المسار")}</th>
            <th>{t("الحجم")}</th>
            <th>{t("آخر كتابة")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.path}>
              <td><Mono>{f.sessionId}</Mono></td>
              <td className="k-path"><Mono>{f.path}</Mono></td>
              <td>{fmtBytes(f.bytes)}</td>
              <td><Mono>{shortTime(f.updatedAt)}</Mono></td>
              <td className="k-table__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  busy={busy === f.sessionId + ":resume"}
                  disabled={busy != null}
                  onClick={() => void onResume(f.sessionId, false)}
                >
                  {t("استئناف")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  busy={busy === f.sessionId + ":fork"}
                  disabled={busy != null}
                  onClick={() => void onResume(f.sessionId, true)}
                >
                  {t("تفرّع")}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function shortTime(iso: string): string {
  try {
    // Follow the interface language, not a hard-coded locale: an English user
    // reading Arabic-Indic digits and a Hijri-style order is a bug.
    return new Date(iso).toLocaleString(currentLang(), {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}
