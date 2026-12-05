import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge, Button, IconButton, Mono } from "./primitives";
import { DiffView } from "./DiffView";
import { api } from "../lib/engine";
import { t, tf } from "../lib/i18n";
import { useI18n } from "../lib/useI18n";
import { useToast } from "../lib/toast";
import type { Entry } from "../lib/reducer";
import type { ContentBlock } from "../lib/protocol";

function blockText(b: ContentBlock): string {
  if (b.type === "text") return String(b.text ?? "");
  if (b.type === "thinking") return String(b.thinking ?? "");
  return "";
}

function summarize(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return String(value);
  }
}

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const { t: tr } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="k-codeblock" dir="ltr">
      <div className="k-codeblock__head">
        <span>{lang || "code"}</span>
        <Button size="sm" variant="ghost" onClick={() => void copy()}>
          {copied ? tr("تم النسخ") : tr("نسخ")}
        </Button>
      </div>
      <pre className="k-codeblock__pre"><code>{code}</code></pre>
    </div>
  );
}

function renderInline(text: string): ReactNode[] {
  const token = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\n]+\*)/g;
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = token.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const raw = m[0];
    if (raw.startsWith("`") && raw.endsWith("`") && raw.length > 2) {
      out.push(<code key={k++} className="k-inline-code" dir="ltr">{raw.slice(1, -1)}</code>);
    } else if (raw.startsWith("**") && raw.endsWith("**") && raw.length > 4) {
      out.push(<strong key={k++}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith("[")) {
      const sep = raw.indexOf("](");
      const label = raw.slice(1, sep);
      const href = raw.slice(sep + 2, -1);
      out.push(
        <a key={k++} className="k-md-link" href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      );
    } else if (raw.startsWith("*") && raw.endsWith("*") && raw.length > 2) {
      out.push(<em key={k++}>{raw.slice(1, -1)}</em>);
    } else {
      out.push(raw);
    }
    last = token.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function splitTableCells(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());
}

function renderMarkdownBlocks(body: string, baseKey: number): ReactNode[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(---|\*\*\*|___)$/.test(trimmed)) {
      blocks.push(<hr key={`${baseKey}-${key++}`} className="k-md-hr" />);
      i++;
      continue;
    }

    // Headings (#, ##, ###)
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2]);
      if (level === 1) blocks.push(<h1 key={`${baseKey}-${key++}`} className="k-md-h1" dir="auto">{content}</h1>);
      else if (level === 2) blocks.push(<h2 key={`${baseKey}-${key++}`} className="k-md-h2" dir="auto">{content}</h2>);
      else blocks.push(<h3 key={`${baseKey}-${key++}`} className="k-md-h3" dir="auto">{content}</h3>);
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`${baseKey}-${key++}`} className="k-md-table-wrap" dir="auto">
          <table className="k-md-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{renderInline(r[ci] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <blockquote key={`${baseKey}-${key++}`} className="k-md-quote" dir="auto">
          {quoteLines.map((ql, qi) => (
            <Fragment key={qi}>
              {qi > 0 ? <br /> : null}
              {renderInline(ql)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`${baseKey}-${key++}`} className="k-md-list" dir="auto">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`${baseKey}-${key++}`} className="k-md-list k-md-list--ol" dir="auto">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (coalesce consecutive plain lines)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+|---$|\*\*\*$)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`${baseKey}-${key++}`} className="k-text" dir="auto">
        {para.map((pl, pi) => (
          <Fragment key={pi}>
            {pi > 0 ? <br /> : null}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return blocks;
}

function RichText({ text }: { text: string }) {
  const segments: { kind: "text" | "code"; lang?: string; body: string }[] = [];
  const fence = /```([^\n`]*)\n([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text)) !== null) {
    if (match.index > last) {
      segments.push({ kind: "text", body: text.slice(last, match.index) });
    }
    segments.push({ kind: "code", lang: match[1].trim(), body: match[2].replace(/\n$/, "") });
    last = fence.lastIndex;
  }
  if (last < text.length) {
    segments.push({ kind: "text", body: text.slice(last) });
  }

  return (
    <div className="k-prose">
      {segments.map((seg, i) =>
        seg.kind === "code" ? (
          <CodeBlock key={i} lang={seg.lang ?? ""} code={seg.body} />
        ) : (
          <Fragment key={i}>{renderMarkdownBlocks(seg.body, i)}</Fragment>
        ),
      )}
    </div>
  );
}

function ElementRow({
  name,
  input,
  result,
  isError,
  durationMs,
  status,
}: {
  name: string;
  input: unknown;
  result?: unknown;
  isError?: boolean;
  durationMs?: number;
  status: "running" | "done" | "error" | "denied" | "stopped";
}) {
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const path = typeof obj.file_path === "string" ? obj.file_path : undefined;
  const cmd = typeof obj.command === "string" ? obj.command : undefined;
  const oldText = typeof obj.old_string === "string" ? obj.old_string : undefined;
  const newText = typeof obj.new_string === "string" ? obj.new_string : undefined;
  const preview = path ?? cmd ?? "";

  const statusBadge =
    status === "running"
      ? <Badge variant="running"><span className="k-dot" aria-hidden="true" />{t("يعمل")}</Badge>
      : status === "denied"
      ? <Badge variant="warning">{t("مرفوض")}</Badge>
      : status === "stopped"
      ? <Badge variant="warning">{t("متوقف")}</Badge>
      : isError || status === "error"
      ? <Badge variant="danger">{t("فشل")}</Badge>
      : <Badge variant="success">{t("تمّ")}</Badge>;

  return (
    <details className="k-tool" open={status === "running" || Boolean(isError)}>
      <summary>
        <span className="k-tool-name">{name}</span>
        {preview ? <Mono>{preview}</Mono> : null}
        {statusBadge}
        {durationMs ? <Mono>{formatDuration(durationMs)}</Mono> : null}
        <svg className="k-tool__chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      {name === "Edit" && oldText !== undefined && newText !== undefined ? (
        <div className="k-diffblock">
          <DiffView oldText={oldText} newText={newText} />
        </div>
      ) : (
        <pre dir="ltr"><code>{summarize(input)}</code></pre>
      )}
      {result !== undefined ? (
        <pre dir="ltr" className={isError ? "k-pre--error" : undefined}><code>{summarize(result)}</code></pre>
      ) : null}
    </details>
  );
}

function transcriptMarkdown(entries: Entry[], liveText: string): string {
  const user = t("المستخدم");
  const assistant = t("المساعد");
  const blocks = entries.map((entry) => {
    if (entry.kind === "user") return `## ${user}\n\n${entry.text}`;
    if (entry.kind === "assistant") {
      const text = entry.blocks.filter((block) => block.type === "text").map(blockText).join("");
      return text ? `## ${assistant}\n\n${text}` : "";
    }
    if (entry.kind === "tool") {
      const input = JSON.stringify(entry.input, null, 2) ?? "";
      const result = typeof entry.result === "string" ? entry.result : JSON.stringify(entry.result, null, 2) ?? "";
      return [`### ${entry.name}`, "```json", input, "```", result ? "```text" : "", result, result ? "```" : ""].filter(Boolean).join("\n");
    }
    if (entry.kind === "system" || entry.kind === "notice") return `> ${entry.text}`;
    if (entry.kind === "boundary") {
      return `---\n${tf("حدّ السياق: {pre} → {post}", { pre: entry.preTokens, post: entry.postTokens })}`;
    }
    return "";
  });
  if (liveText) blocks.push(`## ${assistant}\n\n${liveText}`);
  return blocks.filter(Boolean).join("\n\n");
}

export function Transcript({
  entries,
  live = {},
  liveThinking = {},
  onRetry,
  canRetry = false,
  busy = false,
  projectId,
  sessionId,
  title,
  onOpenInspector,
  onQuickPrompt,
}: {
  entries: Entry[];
  live?: Record<number, string>;
  liveThinking?: Record<number, string>;
  onRetry?: () => void;
  canRetry?: boolean;
  busy?: boolean;
  projectId?: string;
  sessionId?: string;
  title?: string;
  onOpenInspector?: () => void;
  onQuickPrompt?: (text: string) => void;
}) {
  const { t: tr, tf: trf } = useI18n();
  const [copyState, setCopyState] = useState("");
  const [scrolledUp, setScrolledUp] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const liveKeys = Object.keys(live);
  const liveThinkKeys = Object.keys(liveThinking);
  const liveText =
    liveKeys.length > 0
      ? liveKeys.map(Number).sort((a, b) => a - b).map((k) => live[k]).join("")
      : "";
  const liveThought =
    liveThinkKeys.length > 0
      ? liveThinkKeys.map(Number).sort((a, b) => a - b).map((k) => liveThinking[k]).join("")
      : "";

  async function copyTranscript() {
    try {
      await navigator.clipboard.writeText(transcriptMarkdown(entries, liveText));
      setCopyState(tr("تم النسخ"));
      useToast.getState().push(tr("تم نسخ المحادثة"), "success");
      setTimeout(() => setCopyState(""), 1800);
    } catch {
      setCopyState(tr("تعذّر النسخ"));
      useToast.getState().push(tr("تعذّر النسخ"), "error");
    }
  }

  async function exportTranscript() {
    if (!projectId || !sessionId) return;
    try {
      const md = await api.exportSession(projectId, sessionId);
      const { save } = await import("@tauri-apps/plugin-dialog");
      const target = await save({
        defaultPath: `${sessionId}.md`,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!target) return;
      await api.writeExport(target, md);
      setCopyState(tr("تم التصدير"));
      useToast.getState().push(tr("تم تصدير المحادثة"), "success");
      setTimeout(() => setCopyState(""), 1800);
    } catch {
      setCopyState(tr("تعذّر التصدير"));
      useToast.getState().push(tr("تعذّر التصدير"), "error");
    }
  }

  type ToolEntry = Extract<Entry, { kind: "tool" }>;
  type GroupedItem =
    | { kind: "entry"; entry: Entry }
    | { kind: "tool_group"; id: string; tools: ToolEntry[]; totalMs: number };

  const groupedEntries = useMemo<GroupedItem[]>(() => {
    const out: GroupedItem[] = [];
    let toolRun: ToolEntry[] = [];

    function flushRun() {
      if (toolRun.length === 0) return;
      const canCollapse = toolRun.length > 1 && toolRun.every((item) => item.status !== "running" && !item.isError);
      if (canCollapse) {
        const totalMs = toolRun.reduce((sum, item) => sum + (item.durationMs ?? 0), 0);
        out.push({ kind: "tool_group", id: toolRun[0].id, tools: toolRun, totalMs });
      } else {
        for (const item of toolRun) out.push({ kind: "entry", entry: item });
      }
      toolRun = [];
    }

    for (const entry of entries) {
      if (entry.kind === "tool") {
        toolRun.push(entry);
      } else {
        flushRun();
        out.push({ kind: "entry", entry });
      }
    }
    flushRun();
    return out;
  }, [entries]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [entries, liveText, liveThought]);

  return (
    <div className="k-transcript-shell">
      <div className="k-toolbar" role="toolbar" aria-label={tr("أدوات المحادثة")}>
        <span className="k-toolbar__title">{title || tr("محادثة جديدة")}</span>
        {busy ? <Badge variant="running"><span className="k-dot" aria-hidden="true" />{tr("يعمل")}</Badge> : null}
        <span className="k-copy-state" role="status">{copyState}</span>
        <span className="k-spacer" />
        {onOpenInspector ? (
          <IconButton label={tr("المهام والوكلاء")} onClick={onOpenInspector}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm9 3a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 20v-1.5a4.5 4.5 0 0 1 9 0V20H3Zm12 0v-1a5 5 0 0 0-1-3 3.5 3.5 0 0 1 7 2.5V20h-6Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </IconButton>
        ) : null}
        <IconButton label={tr("تصدير المحادثة Markdown")} disabled={!projectId || !sessionId || entries.length === 0} onClick={() => void exportTranscript()}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 2v8m0 0 3-3M8 10 5 7M3 12v1a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </IconButton>
        <IconButton label={tr("إعادة آخر طلب")} disabled={!canRetry || busy} onClick={onRetry}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 6a5 5 0 1 1 .5 5M3 2v4h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </IconButton>
        <IconButton label={tr("نسخ المحادثة Markdown")} disabled={entries.length === 0 && !liveText} onClick={() => void copyTranscript()}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="5" y="2" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M11 13H4a2 2 0 0 1-2-2V5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </IconButton>
      </div>

      <div
        className={`k-transcript k-scroll ${
          entries.length === 0 && !liveText && !liveThought ? "k-transcript--empty" : ""
        }`}
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          stickToBottom.current = atBottom;
          setScrolledUp(!atBottom);
        }}
      >
        <div className="k-conversation">
          {entries.length === 0 && !liveText && !liveThought ? (
            <div className="k-hero">
              <div className="k-hero__badge" aria-hidden="true">k</div>
              <h2>{tr("ابدأ أول محادثة")}</h2>
              <p>{tr("اكتب أول رسالة أو أرفق ملفًا لبدء المحادثة.")}</p>
              {onQuickPrompt ? (
                <div className="k-hero__grid">
                  <button type="button" className="k-hero__card" onClick={() => onQuickPrompt(tr("افحص بنية المشروع واشرح لي كيف تعمل أجزائه"))}>
                    <strong>{tr("فهم المشروع")}</strong>
                    <span>{tr("تحليل الملفات والبنية الحالية")}</span>
                  </button>
                  <button type="button" className="k-hero__card" onClick={() => onQuickPrompt(tr("ابحث عن الأخطاء والمشاكل المحتملة في الكود واقترح إصلاحات"))}>
                    <strong>{tr("فحص الأخطاء")}</strong>
                    <span>{tr("مراجعة الجودة واكتشاف المشاكل")}</span>
                  </button>
                  <button type="button" className="k-hero__card" onClick={() => onQuickPrompt(tr("اكتب اختبارات وحدة شاملة للملفات الأساسية"))}>
                    <strong>{tr("بناء الاختبارات")}</strong>
                    <span>{tr("التحقق من استقرار الوظائف")}</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {groupedEntries.map((item) => {
            if (item.kind === "tool_group") {
              const dur = formatDuration(item.totalMs);
              return (
                <details key={`grp-${item.id}`} className="k-stepgroup">
                  <summary className="k-stepgroup__summary">
                    <span>{trf("{count} خطوات أدوات", { count: item.tools.length })}</span>
                    {dur ? <span className="k-stepgroup__dur"><Mono>{dur}</Mono></span> : null}
                  </summary>
                  <div className="k-stepgroup__list">
                    {item.tools.map((tool) => (
                      <div key={tool.id} className="k-tool-wrap">
                        <ElementRow
                          name={tool.name}
                          input={tool.input}
                          result={tool.result}
                          isError={tool.isError}
                          durationMs={tool.durationMs}
                          status={tool.status}
                        />
                      </div>
                    ))}
                  </div>
                </details>
              );
            }
            const e = item.entry;
            switch (e.kind) {
              case "user":
                return (
                  <article key={e.id} className="k-msg k-msg--user" aria-label={tr("رسالة المستخدم")}>
                    <p>{e.text}</p>
                  </article>
                );
              case "assistant": {
                const text = e.blocks.filter((b) => (b as any).type === "text").map(blockText).join("");
                const thinking = e.blocks.filter((b): b is any => (b as any).type === "thinking");
                if (!text && thinking.length === 0) return null;
                return (
                  <article key={e.id} className="k-msg" aria-label={trf("{model} · رد", { model: e.model || tr("النموذج") })}>
                    <div className="k-meta">
                      <Badge variant="neutral"><Mono>{e.model || "—"}</Mono></Badge>
                      {e.cut ? <span className="k-cut">{tr("انقطع الرد")}</span> : null}
                      {text ? (
                        <div className="k-msg__actions">
                          <IconButton
                            label={tr("نسخ الرد")}
                            onClick={() => {
                              void navigator.clipboard.writeText(text).then(
                                () => useToast.getState().push(tr("تم النسخ"), "success"),
                                () => useToast.getState().push(tr("تعذّر النسخ"), "error"),
                              );
                            }}
                          >
                            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <rect x="5" y="2" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
                              <path d="M11 13H4a2 2 0 0 1-2-2V5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                            </svg>
                          </IconButton>
                        </div>
                      ) : null}
                    </div>
                    {thinking.length > 0 ? (
                      <details className="k-thinking">
                        <summary>{tr("طيّ التفكير")}</summary>
                        <pre dir="ltr"><code>{thinking.map((x) => String(x.thinking ?? "")).join("\n")}</code></pre>
                      </details>
                    ) : null}
                    {text ? <RichText text={text} /> : null}
                  </article>
                );
              }
              case "tool":
                return (
                  <div key={e.id} className="k-tool-wrap">
                    <ElementRow
                      name={e.name}
                      input={e.input}
                      result={e.result}
                      isError={e.isError}
                      durationMs={e.durationMs}
                      status={e.status}
                    />
                  </div>
                );
              case "system":
                return (
                  <div key={e.id} className="k-system-bar">
                    <span>{e.subtype}</span>
                    <span>{e.text}</span>
                  </div>
                );
              case "notice":
                return (
                  <div key={e.id} className={`k-notice k-notice--${e.level}`} role={e.level === "error" ? "alert" : "status"}>
                    {e.text}
                  </div>
                );
              case "boundary":
                return (
                  <div key={e.id} className="k-boundary">
                    <span>{tr("حدّ السياق")}</span>
                    <Mono>{`${e.preTokens} → ${e.postTokens} tokens`}</Mono>
                  </div>
                );
              default:
                return null;
            }
          })}

          {liveThought || liveText ? (
            <article className="k-msg k-msg--live" aria-live="polite">
              {liveThought ? (
                <details className="k-thinking" open>
                  <summary>{tr("التفكير")}</summary>
                  <pre dir="ltr"><code>{liveThought}</code></pre>
                </details>
              ) : null}
              {liveText ? (
                <div className="k-live-body">
                  <RichText text={liveText} />
                  <span className="k-caret" aria-hidden="true" />
                </div>
              ) : null}
            </article>
          ) : null}
        </div>
      </div>

      {scrolledUp && (entries.length > 0 || liveText) ? (
        <Button
          size="sm"
          variant="secondary"
          className="k-jump-bottom"
          onClick={() => {
            const el = scrollRef.current;
            if (el) {
              stickToBottom.current = true;
              el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
              setScrolledUp(false);
            }
          }}
        >
          ↓ {tr("الانتقال للأسفل")}
        </Button>
      ) : null}
    </div>
  );
}
