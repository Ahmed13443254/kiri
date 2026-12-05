// S10 Agents, background tasks & MCP.
//
// Recon F05: the task panel is fed by the host's task registry, never by "assume
// there is one"; an empty list still renders, and a resumed session still lists
// its tasks. Every row here has a stop control with a real target.

import { useEffect, useState } from "react";
import { api, type SubagentRow, type TaskRow } from "../lib/engine";
import { Badge, Button, EmptyState, Mono } from "./primitives";
import { statusLabel } from "../lib/labels";
import { currentLang, t, tf } from "../lib/i18n";
import { useStore } from "../lib/store";

interface McpServerRow {
  name?: string;
  transport?: string;
  status?: string;
  last_error?: string | null;
  tools?: { name?: string; description?: string }[];
}

export function AgentsTasks() {
  const session = useStore((s) => s.activeSession);
  const stream = useStore((s) => s.stream);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [agents, setAgents] = useState<SubagentRow[]>([]);
  const [error, setError] = useState<string>();
  const [stopping, setStopping] = useState<string>();

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!session) {
        setTasks([]);
        setAgents([]);
        return;
      }
      try {
        const [nextTasks, nextAgents] = await Promise.all([
          api.listTasks(session.id),
          api.listSubagents(session.id),
        ]);
        if (alive) {
          setTasks(nextTasks);
          setAgents(nextAgents);
          setError(undefined);
        }
      } catch (e) {
        if (alive) setError(String(e));
      }
    }
    void load();
    // Polling a panel nobody is looking at burns an IPC round-trip every three
    // seconds for the whole time the app is open. Stop while hidden and refresh
    // once on return, so a backgrounded window is not a busy loop.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 3000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session?.id]);

  async function stop(id: string) {
    if (!session) return;
    setStopping(id);
    try {
      await api.stopTask(session.id, id);
    } catch (e) {
      setError(String(e));
    } finally {
      setStopping(undefined);
    }
  }

  if (!session) {
    return (
      <main className="k-main k-main--page k-main--center">
        <section className="k-page">
          <EmptyState title={t("لا جلسة مفتوحة")} body={t("اختر جلسة من الشاشة الأولى لعرض مهامها الخلفية ووكلائها وخوادم MCP.")} />
        </section>
      </main>
    );
  }

  const init: any = stream.init ?? {};
  const mcpServers: McpServerRow[] = Array.isArray(init.mcp_servers) ? init.mcp_servers : [];

  return (
    <main className="k-main k-main--page">
      <section className="k-page">
        <header className="k-page__head">
          <h1>{t("المهام والوكلاء و MCP")}</h1>
          <p className="k-note">
            {t("الجدول يسرد ما يعمل الآن في هذه الجلسة. القوائم الفارغة تُعرض كما هي — لا لوحة تختفي عند غياب البيانات.")}
          </p>
        </header>

        {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

        <h2 className="k-section-title">{t("المهام الخلفية")}</h2>
        {tasks.length === 0 ? (
          <EmptyState title={t("لا مهام خلفية")} body={t("عندما يشغّل المحرك أمر Bash في الخلفية أو مراقبًا، يظهر هنا مع زر إيقاف.")} />
        ) : (
          <div className="k-tablewrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>{t("الوصف")}</th>
                  <th>{t("النوع")}</th>
                  <th>{t("الحالة")}</th>
                  <th>{t("بدأت")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tasks.map((row) => (
                  <tr key={row.id}>
                    <td>{row.subject}</td>
                    <td><Badge variant="neutral"><Mono>{row.kind}</Mono></Badge></td>
                    <td><Badge variant={badgeFor(row.status)}>{statusLabel(row.status)}</Badge></td>
                    <td><Mono>{shortTime(row.createdAt)}</Mono></td>
                    <td className="k-table__actions">
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        busy={stopping === row.id}
                        disabled={stopping != null || isTerminal(row.status)}
                        onClick={() => void stop(row.id)}
                      >
                        {t("إيقاف")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h2 className="k-section-title">{t("الوكلاء")}</h2>
        {agents.length === 0 ? (
          <EmptyState title={t("لا وكلاء")} body={t("حين يفوّض المحرك مهمة لأجنت فرعي، يظهر هنا مع تقريره عند الانتهاء.")} />
        ) : (
          <ul className="k-agents" role="list">
            {agents.map((a) => (
              <li key={a.id} className="k-agent">
                <header className="k-agent__head">
                  <Mono>{a.agentName ?? a.agentType}</Mono>
                  <Badge variant={badgeFor(a.status)}>{statusLabel(a.status)}</Badge>
                  {a.isolation ? <Badge variant="info">{a.isolation}</Badge> : null}
                </header>
                <p className="k-agent__meta">
                  <Mono>{a.model ?? "—"}</Mono> · <Mono>{fmtCost(a.costMicros)}</Mono> ·{" "}
                  <Mono>{shortTime(a.createdAt)}</Mono>
                </p>
                {a.result ? <pre className="k-agent__result" dir="auto">{a.result.slice(0, 1200)}</pre> : null}
              </li>
            ))}
          </ul>
        )}

        <h2 className="k-section-title">{t("خوادم MCP")}</h2>
        {mcpServers.length === 0 ? (
          <EmptyState
            title={t("لا خوادم MCP")}
            body={t("تظهر هنا الخوادم التي حمّلها المحرك عند بدء الجلسة، مع أدواتها وحالتها.")}
          />
        ) : (
          <div className="k-tablewrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>{t("الخادم")}</th>
                  <th>{t("النقل")}</th>
                  <th>{t("الحالة")}</th>
                  <th>{t("الأدوات")}</th>
                  <th>{t("آخر خطأ")}</th>
                </tr>
              </thead>
              <tbody>
                {mcpServers.map((server, index) => (
                  <tr key={`${server.name ?? "server"}-${index}`}>
                    <td><Mono>{server.name ?? "—"}</Mono></td>
                    <td><Badge variant="neutral"><Mono>{server.transport ?? "—"}</Mono></Badge></td>
                    <td>
                      <Badge variant={mcpBadge(server.status)}>
                        {statusLabel(server.status ?? "disconnected")}
                      </Badge>
                    </td>
                    <td>
                      {server.tools?.length ? (
                        <details className="k-thinking">
                          <summary>{tf("{n} أداة", { n: server.tools.length })}</summary>
                          <ul className="k-filelist">
                            {server.tools.map((tool) => (
                              <li key={tool.name}><Mono>{tool.name ?? "—"}</Mono></li>
                            ))}
                          </ul>
                        </details>
                      ) : (
                        <span className="k-note">—</span>
                      )}
                    </td>
                    <td className="k-path">
                      {server.last_error ? <Mono>{server.last_error}</Mono> : <span className="k-note">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

function mcpBadge(status?: string): string {
  switch (status) {
    case "connected":
      return "success";
    case "error":
      return "danger";
    case "connecting":
      return "running";
    default:
      return "neutral";
  }
}

function isTerminal(s: string): boolean {
  return s === "completed" || s === "failed" || s === "stopped" || s === "deleted";
}

function badgeFor(s: string): string {
  switch (s) {
    case "running":
    case "in_progress":
      return "running";
    case "failed":
    case "error":
    case "stopped":
      return "danger";
    case "completed":
    case "done":
      return "success";
    default:
      return "neutral";
  }
}

function fmtCost(micros: number): string {
  return "$" + (micros / 1_000_000).toFixed(micros < 1_000_000 ? 4 : 2);
}

function shortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(currentLang(), { timeStyle: "short" });
  } catch {
    return iso;
  }
}
