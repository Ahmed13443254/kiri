// S11 Hooks & skills console.
//
// These are the engine's extension surfaces: a hook fires on a lifecycle event
// (a PreToolUse command that exits 2 denies the call), and a skill is a
// SKILL.md listed by name + description and loaded in full only when asked.
// Nothing here is guessed -- the host returns what the engine reported on
// `initialize`, and the screen says so when it has no live session to ask.

import { useRef, useState } from "react";
import { api } from "../lib/engine";
import { Badge, Button, EmptyState, Mono } from "./primitives";
import { useI18n } from "../lib/useI18n";
import { useStore } from "../lib/store";

interface HookRow {
  event: string;
  matcher?: string | null;
  hookType: string;
  command?: string | null;
  url?: string | null;
  timeoutS: number;
  enabled: boolean;
  sourcePath?: string | null;
}

interface SkillRow {
  name: string;
  description: string;
  sourcePath?: string | null;
  allowedTools?: string[];
}

interface PluginRow {
  name: string;
  version?: string | null;
  enabled: boolean;
  path?: string | null;
}

type Tab = "hooks" | "skills" | "plugins";

const TABS: Tab[] = ["hooks", "skills", "plugins"];

export function Consoles() {
  const { t, tf } = useI18n();
  const project = useStore((s) => s.activeProject);
  const session = useStore((s) => s.activeSession);
  const stream = useStore((s) => s.stream);
  const [tab, setTab] = useState<Tab>("hooks");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const [extOpen, setExtOpen] = useState(false);
  const [extKind, setExtKind] = useState<"mcp" | "skill" | "agent" | "tool">("mcp");
  const [extName, setExtName] = useState("");
  const [extDesc, setExtDesc] = useState("");
  const [extCmd, setExtCmd] = useState("");
  const [extArgs, setExtArgs] = useState("");
  const [extBody, setExtBody] = useState("");
  const [extMsg, setExtMsg] = useState<string>();
  const [extErr, setExtErr] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function saveExt() {
    if (!project) return;
    setSaving(true);
    setExtErr(undefined);
    setExtMsg(undefined);
    try {
      const payload =
        extKind === "mcp"
          ? { name: extName, command: extCmd, args: extArgs }
          : extKind === "tool"
          ? { name: extName, description: extDesc, command: extCmd }
          : extKind === "skill"
          ? { name: extName, description: extDesc, body: extBody }
          : { name: extName, description: extDesc, prompt: extBody };
      const res = await api.saveExtension(project.id, extKind, payload);
      setExtMsg(res.path);
      setExtName("");
      setExtDesc("");
      setExtCmd("");
      setExtArgs("");
      setExtBody("");
    } catch (e) {
      setExtErr(String(e));
    } finally {
      setSaving(false);
    }
  }

  // The engine reports its effective extension surfaces in `system:init`.
  // The screen shows exactly what the running engine loaded -- not the files
  // we assume it read.
  const init: any = (stream.init ?? {}) as any;
  const hooks: HookRow[] = init.hooks ?? [];
  const skills: SkillRow[] = init.skills ?? [];
  const plugins: PluginRow[] = init.plugins ?? [];
  const hasInit = Object.keys(init).length > 0;

  function onTabKey(event: React.KeyboardEvent, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next]);
    tabs.current[next]?.focus();
  }

  return (
    <main className="k-main k-main--page">
      <section className="k-page">
        <header className="k-page__head">
          <div>
            <h1>{t("الخطافات والمهارات")}</h1>
            <p className="k-note">
              {t("كلها تُحمّل من .kiri/ عند بدء الجلسة. تعديل ملف على القرص يحتاج إعادة تهيئة (reinitialize) ليسري على الجلسة الحيّة.")}
            </p>
          </div>
          {project ? (
            <Button variant="primary" size="sm" onClick={() => setExtOpen((v) => !v)}>
              {extOpen ? t("إغلاق") : t("+ إضافة توسعة")}
            </Button>
          ) : null}
        </header>

        {extOpen && project ? (
          <section className="k-card k-card--wide">
            <div className="k-formrow">
              {(["mcp", "skill", "agent", "tool"] as const).map((k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={extKind === k ? "primary" : "secondary"}
                  onClick={() => setExtKind(k)}
                >
                  {k === "mcp" ? "MCP" : k === "skill" ? t("مهارة") : k === "agent" ? t("وكيل") : t("أداة مخصصة")}
                </Button>
              ))}
            </div>
            <div className="k-formrow">
              <label className="k-field k-field--grow">
                <span className="k-label">{t("الاسم")}</span>
                <input className="k-input k-input--mono" dir="ltr" value={extName} onChange={(e) => setExtName(e.target.value)} placeholder="my-extension" />
              </label>
              {extKind !== "mcp" ? (
                <label className="k-field k-field--grow">
                  <span className="k-label">{t("الوصف")}</span>
                  <input className="k-input" value={extDesc} onChange={(e) => setExtDesc(e.target.value)} />
                </label>
              ) : null}
            </div>
            {extKind === "mcp" || extKind === "tool" ? (
              <div className="k-formrow">
                <label className="k-field k-field--grow">
                  <span className="k-label">{t("الأمر")}</span>
                  <input className="k-input k-input--mono" dir="ltr" value={extCmd} onChange={(e) => setExtCmd(e.target.value)} placeholder={extKind === "mcp" ? "npx" : "npm test"} />
                </label>
                {extKind === "mcp" ? (
                  <label className="k-field k-field--grow">
                    <span className="k-label">{t("المعاملات")}</span>
                    <input className="k-input k-input--mono" dir="ltr" value={extArgs} onChange={(e) => setExtArgs(e.target.value)} placeholder="-y @modelcontextprotocol/server-filesystem ." />
                  </label>
                ) : null}
              </div>
            ) : (
              <label className="k-field">
                <span className="k-label">{t("التعليمات")}</span>
                <textarea className="k-input" rows={3} value={extBody} onChange={(e) => setExtBody(e.target.value)} />
              </label>
            )}
            {extErr ? <div className="k-notice k-notice--error" role="alert">{extErr}</div> : null}
            {extMsg ? <div className="k-notice k-notice--info" role="status">{extMsg}</div> : null}
            <div className="k-formrow k-formrow--end">
              <Button variant="primary" size="sm" busy={saving} disabled={!extName.trim()} onClick={() => void saveExt()}>
                {t("حفظ")}
              </Button>
            </div>
          </section>
        ) : null}

        {session && !hasInit ? (
          <div className="k-notice k-notice--warning" role="status">
            {t("لا توجد بيانات تهيئة محفوظة لهذه الجلسة (مثلاً بعد إعادة تشغيل التطبيق). ابدأ جلسة جديدة لعرض ما حمّله المحرك فعليًا.")}
          </div>
        ) : null}

        <div className="k-tabs" role="tablist" aria-label={t("لوحة التوسعات")}>
          {TABS.map((id, index) => (
            <Tab
              key={id}
              id={id}
              label={id === "hooks" ? t("الخطافات") : id === "skills" ? t("المهارات") : t("الإضافات")}
              current={tab}
              onPick={setTab}
              buttonRef={(el) => { tabs.current[index] = el; }}
              tabIndex={tab === id ? 0 : -1}
              onKeyDown={(event) => onTabKey(event, index)}
            />
          ))}
        </div>

        {!session ? (
          <EmptyState title={t("لا جلسة مفتوحة")} body={t("افتح جلسة ثم عُد: اللوحة تعرض ما حمّله المحرك فعليًا.")} />
        ) : null}

        <div id="extensions-panel" role="tabpanel" aria-labelledby={`extensions-tab-${tab}`}>
          {session && tab === "hooks" ? (
            hooks.length === 0 ? (
              <EmptyState title={t("لا خطافات")} body={t("أضف خطافًا في settings.json تحت المفتاح hooks، أو في .kiri/settings.local.json.")} />
            ) : (
              <HooksTable hooks={hooks} t={t} />
            )
          ) : null}

          {session && tab === "skills" ? (
            skills.length === 0 ? (
              <EmptyState title={t("لا مهارات")} body={t("يمكن للمحرك قراءة SKILL.md من .kiri/skills/ ومن --plugin-dir.")} />
            ) : (
              <SkillsTable skills={skills} t={t} tf={tf} />
            )
          ) : null}

          {session && tab === "plugins" ? (
            plugins.length === 0 ? (
              <EmptyState title={t("لا إضافات")} body={t("أضف إضافة بـ --plugin-dir أو من ملف الإعدادات.")} />
            ) : (
              <PluginsTable plugins={plugins} t={t} />
            )
          ) : null}
        </div>
      </section>
    </main>
  );
}

function Tab(props: {
  id: string;
  label: string;
  current: string;
  onPick: (id: Tab) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  tabIndex: number;
  onKeyDown: (event: React.KeyboardEvent) => void;
}) {
  const selected = props.current === props.id;
  return (
    <button
      ref={props.buttonRef}
      type="button"
      role="tab"
      id={`extensions-tab-${props.id}`}
      aria-controls="extensions-panel"
      aria-selected={selected}
      tabIndex={props.tabIndex}
      className={`k-tab ${selected ? "is-selected" : ""}`}
      onClick={() => props.onPick(props.id as Tab)}
      onKeyDown={props.onKeyDown}
    >
      {props.label}
    </button>
  );
}

function HooksTable({ hooks, t }: { hooks: HookRow[]; t: (k: string) => string }) {
  return (
    <div className="k-tablewrap">
      <table className="k-table">
        <thead>
          <tr>
            <th>{t("الحدث")}</th>
            <th>{t("المطابق")}</th>
            <th>{t("النوع")}</th>
            <th>{t("الأمر / URL")}</th>
            <th>{t("المهلة")}</th>
            <th>{t("المصدر")}</th>
          </tr>
        </thead>
        <tbody>
          {hooks.map((h, i) => (
            <tr key={i}>
              <td><Mono>{h.event}</Mono></td>
              <td>{h.matcher ? <Mono>{h.matcher}</Mono> : <span className="k-note">{t("الكل")}</span>}</td>
              <td><Badge variant={h.hookType === "command" ? "info" : h.hookType === "http" ? "warning" : "success"}>{h.hookType}</Badge></td>
              <td className="k-path"><Mono>{h.command ?? h.url ?? "—"}</Mono></td>
              <td>{h.timeoutS}s</td>
              <td>{h.sourcePath ? <Mono>{shortPath(h.sourcePath)}</Mono> : <span className="k-note">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SkillsTable({ skills, t, tf }: { skills: SkillRow[]; t: (k: string) => string; tf: (k: string, v: Record<string, string | number>) => string }) {
  return (
    <ul className="k-cards" role="list">
      {skills.map((s) => (
        <li key={s.name} className="k-card">
          <h3>{s.name}</h3>
          {s.description ? <p>{s.description}</p> : null}
          {s.allowedTools?.length ? (
            <p className="k-note">
              {tf("أدوات مسموحة: {tools}", { tools: s.allowedTools.join(t("، ")) })}
            </p>
          ) : null}
          {s.sourcePath ? <Mono>{s.sourcePath}</Mono> : null}
        </li>
      ))}
    </ul>
  );
}

function PluginsTable({ plugins, t }: { plugins: PluginRow[]; t: (k: string) => string }) {
  return (
    <div className="k-tablewrap">
      <table className="k-table">
        <thead>
          <tr>
            <th>{t("الاسم")}</th>
            <th>{t("الإصدار")}</th>
            <th>{t("الحالة")}</th>
            <th>{t("المسار")}</th>
          </tr>
        </thead>
        <tbody>
          {plugins.map((p, i) => (
            <tr key={p.name + i}>
              <td>{p.name}</td>
              <td><Mono>{p.version ?? "—"}</Mono></td>
              <td><Badge variant={p.enabled ? "success" : "neutral"}>{p.enabled ? t("مفعّلة") : t("معطّلة")}</Badge></td>
              <td className="k-path"><Mono>{p.path ?? "—"}</Mono></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function shortPath(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts.slice(-2).join("/");
}
