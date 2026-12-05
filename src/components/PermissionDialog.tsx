import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Mono } from "./primitives";
import { DiffView } from "./DiffView";
import { useFocusTrap } from "../lib/focus";
import { useI18n } from "../lib/useI18n";
import type { PermissionPrompt as Prompt } from "../lib/reducer";

function titleFor(tool: string, input: unknown): string {
  if (tool === "Bash") return "تشغيل أمر في الصدفة";
  if (tool === "Write") return "كتابة ملف جديد";
  if (tool === "Edit") return "تعديل ملف";
  if (tool === "Read") return "قراءة ملف";
  if (tool === "Glob") return "سرد ملفات";
  if (tool === "Grep") return "بحث في المحتوى";
  if (tool === "WebFetch") return "جلب صفحة ويب";
  if (tool === "NotebookEdit") return "تعديل دفتر Jupyter";
  if (tool.startsWith("mcp__")) return "نداء أداة MCP";
  const description = (input as { description?: unknown } | null)?.description;
  if (description) return String(description);
  return tool;
}

function bodyFor(input: unknown): string {
  if (!input) return "";
  const b = input as Record<string, unknown>;
  if (typeof b.command === "string") return b.command;
  if (typeof b.file_path === "string") return b.file_path;
  if (typeof b.url === "string") return b.url;
  if (typeof b.pattern === "string") return b.pattern;
  return JSON.stringify(input, null, 2);
}

function diffFor(tool: string, input: unknown): { oldText: string; newText: string } | null {
  if (!input) return null;
  const b = input as Record<string, unknown>;
  if (tool === "Edit" && typeof b.old_string === "string" && typeof b.new_string === "string") {
    return { oldText: b.old_string, newText: b.new_string };
  }
  if (tool === "Write" && typeof b.content === "string") {
    return { oldText: "", newText: b.content };
  }
  return null;
}

export function PermissionDialog(props: {
  prompt: Prompt;
  queueLength: number;
  onDecide: (behavior: "allow" | "deny", extra?: Record<string, unknown>) => void;
}) {
  const { prompt, queueLength, onDecide } = props;
  const { t } = useI18n();
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(() => {
    try {
      return JSON.stringify(prompt.input, null, 2);
    } catch {
      return "{}";
    }
  });
  const denyRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const diff = diffFor(prompt.toolName, prompt.input);

  const deny = useCallback(
    () => onDecide("deny", { message: "denied by the user" }),
    [onDecide],
  );
  useFocusTrap(dialogRef, true, deny);

  // Focus lands on the safest control, never Allow.
  useEffect(() => {
    denyRef.current?.focus();
    setEdit(false);
  }, [prompt.requestId]);

  // Alt+A allow, Alt+D deny, Alt+E edit. No bare Y/N: too close to typing.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.altKey && ev.key.toLowerCase() === "a") {
        ev.preventDefault();
        if (!edit) onDecide("allow");
      } else if (ev.altKey && ev.key.toLowerCase() === "d") {
        ev.preventDefault();
        deny();
      } else if (ev.altKey && ev.key.toLowerCase() === "e") {
        ev.preventDefault();
        setEdit((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edit, onDecide, deny]);

  function allowEdited() {
    try {
      const parsed = JSON.parse(draft);
      onDecide("allow", { updatedInput: parsed });
    } catch {
      setDraft(draft); // keep the invalid text for the user to fix
    }
  }

  // Suggestions are keyed on `rule`, but the engine can return two suggestions
  // with the same rule and different destinations -- React then warns and one
  // chip can reuse another's DOM. Fold the destination into the key.
  const suggestionKeys = useMemo(
    () =>
      prompt.suggestions.map((s, i) => {
        const dest = typeof s.destination === "string" ? s.destination : String(i);
        return `${s.rule}::${dest}::${i}`;
      }),
    [prompt.suggestions],
  );

  return (
    // The scrim is a backdrop, not the dialog. Putting the role here made the
    // whole viewport the accessible dialog and left `.k-dialog` -- the thing
    // with the heading and the buttons -- unlabelled.
    <div className="k-scrim">
      <div
        ref={dialogRef}
        className="k-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="perm-title"
        aria-describedby="perm-desc"
        tabIndex={-1}
      >
        <div className="k-dialog__head">
          <Badge variant="warning">{t("يتطلّب موافقتك")}</Badge>
          {queueLength > 1 ? <Badge variant="info">{t("{n} في الانتظار").replace("{n}", String(queueLength))}</Badge> : null}
        </div>
        <h2 id="perm-title">{t(titleFor(prompt.toolName, prompt.input))}</h2>
        <div className="k-dialog__meta" id="perm-desc">
          <span>{t("الأداة")}</span>
          <Mono>{prompt.toolName}</Mono>
          {prompt.permissionMode ? (
            <>
              <span>·</span>
              <span>{t("الوضع")}</span>
              <Mono>{prompt.permissionMode}</Mono>
            </>
          ) : null}
        </div>

        {prompt.reason ? <p className="k-note">{prompt.reason}</p> : null}

        {edit ? (
          <textarea
            className="k-input k-input--mono"
            dir="ltr"
            rows={Math.min(14, Math.max(5, draft.split("\n").length + 1))}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={t("مدخل الأداة القابل للتعديل")}
          />
        ) : diff ? (
          <div dir="rtl">
            <DiffView oldText={diff.oldText} newText={diff.newText} dialog label={t("تغييرات الأداة")} />
          </div>
        ) : (
          <pre className="k-code" dir="ltr">
            <code>{bodyFor(prompt.input)}</code>
          </pre>
        )}

        {prompt.suggestions.length > 0 ? (
          <div className="k-chiprow">
            {prompt.suggestions.map((s, i) => (
              <button
                key={suggestionKeys[i]}
                type="button"
                className="k-chip"
                dir="auto"
                onClick={() => onDecide("allow", { destination: s.destination, rule: s })}
                title={s.rule}
              >
                {s.label}
                <Mono>{s.rule}</Mono>
              </button>
            ))}
          </div>
        ) : null}

        <div className="k-dialog__actions">
          <Button variant="ghost" onClick={() => setEdit((v) => !v)}>
            {edit ? t("إلغاء التعديل") : t("تعديل المدخل")}
          </Button>
          <button
            ref={denyRef}
            type="button"
            className="k-btn k-btn--secondary k-btn--md"
            onClick={deny}
          >
            {t("منع")}
          </button>
          {edit ? (
            <Button variant="primary" onClick={allowEdited}>
              {t("إرسال التعديل")}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => onDecide("allow")}>
              {t("سماح")}
            </Button>
          )}
        </div>
        <p className="k-kbdhint">
          <Mono>Alt+A</Mono> {t("سماح")} · <Mono>Alt+D</Mono> {t("منع")} · <Mono>Alt+E</Mono> {t("تعديل")} · <Mono>Esc</Mono> {t("منع")}
        </p>
      </div>
    </div>
  );
}
