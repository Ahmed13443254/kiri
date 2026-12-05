// Provider registry UI.
//
// The product promise is "any provider", so this screen is deliberately generic:
// a name, a protocol kind, a base URL, and a model list the user types in. kiri
// ships two built-ins as starting points and never invents a catalogue — an
// unknown provider is just a row the user filled in.
//
// The key crosses this boundary one way only: it goes in through `saveProvider`,
// and only `key_present` comes back. There is no "reveal existing key" path.

import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "../lib/focus";
import {
  api,
  type ModelEntry,
  type ProviderKind,
  type ProviderRow,
  type ProviderTest,
} from "../lib/engine";
import { useStore } from "../lib/store";
import { useT } from "../lib/useI18n";
import { Badge, Button, EmptyState, IconButton, Mono } from "./primitives";

type Draft = {
  id: string;
  name: string;
  kind: ProviderKind;
  base_url: string;
  default_model: string;
  models: ModelEntry[];
  is_builtin: boolean;
};

const BLANK: Draft = {
  id: "",
  name: "",
  kind: "openai",
  base_url: "",
  default_model: "",
  models: [],
  is_builtin: false,
};

/** A stable id from the display name, so the user never types one. */
function slug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `provider-${Date.now().toString(36)}`;
}

function toDraft(row: ProviderRow): Draft {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    base_url: row.base_url,
    default_model: row.default_model,
    models: row.models ?? [],
    is_builtin: row.is_builtin,
  };
}

export function ProvidersCard() {
  const t = useT();
  const providers = useStore((s) => s.providers);
  const activeProvider = useStore((s) => s.activeProvider);
  const loadProviders = useStore((s) => s.loadProviders);
  const setProvider = useStore((s) => s.setProvider);

  const [editing, setEditing] = useState<Draft | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState<ProviderRow | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [test, setTest] = useState<Record<string, ProviderTest | "running">>({});
  const confirmRef = useRef<HTMLDivElement>(null);
  useFocusTrap(confirmRef, Boolean(confirmDelete), () => setConfirmDelete(undefined));

  useEffect(() => {
    if (providers.length === 0) void loadProviders();
  }, [providers.length, loadProviders]);

  async function save(draft: Draft, apiKey: string) {
    setBusy(true);
    setError(undefined);
    try {
      const row = await api.saveProvider(
        {
          id: draft.id || slug(draft.name),
          name: draft.name.trim(),
          kind: draft.kind,
          base_url: draft.base_url.trim(),
          default_model: draft.default_model.trim(),
          models: draft.models.filter((m) => m.id.trim()),
          is_builtin: draft.is_builtin,
        },
        apiKey.trim() || undefined,
      );
      await loadProviders();
      if (!activeProvider) await setProvider(row.id);
      setEditing(undefined);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: ProviderRow) {
    setConfirmDelete(undefined);
    setBusy(true);
    setError(undefined);
    try {
      await api.deleteProvider(row.id);
      await loadProviders();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runTest(row: ProviderRow) {
    setTest((prev) => ({ ...prev, [row.id]: "running" }));
    try {
      const result = await api.testProvider(row.id);
      setTest((prev) => ({ ...prev, [row.id]: result }));
    } catch (e) {
      setTest((prev) => ({ ...prev, [row.id]: { ok: false, message: String(e) } }));
    }
  }

  return (
    <section className="k-card k-card--wide">
      <header className="k-card__head">
        <h2>{t("المزوّدون")}</h2>
        <Button variant="secondary" size="sm" onClick={() => setEditing({ ...BLANK })}>
          {t("أضف مزوّدًا")}
        </Button>
      </header>
      <p className="k-note">
        {t("أي خدمة تدعم واجهة OpenAI أو Anthropic يمكن إضافتها هنا: اكتب عنوانها ونماذجها.")}
      </p>

      {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

      {providers.length === 0 ? (
        <EmptyState title={t("لا مزوّدون")} body={t("أضف مزوّدًا للبدء.")} />
      ) : (
        <ul className="k-providers">
          {providers.map((row) => {
            const state = test[row.id];
            const isActive = activeProvider?.id === row.id;
            return (
              <li key={row.id} className="k-provider" data-active={isActive || undefined}>
                <div className="k-provider__head">
                  <span className="k-provider__name">
                    <strong>{row.name}</strong>
                    {isActive ? <Badge variant="success">{t("مزوّد نشط")}</Badge> : null}
                    {row.key_present ? (
                      <Badge variant="neutral">{t("المفتاح محفوظ")}</Badge>
                    ) : (
                      <Badge variant="danger">{t("لا مفتاح")}</Badge>
                    )}
                  </span>
                  <span className="k-provider__kind">
                    {row.kind === "anthropic" ? t("متوافق مع Anthropic") : t("متوافق مع OpenAI")}
                  </span>
                </div>

                <div className="k-provider__url">
                  <Mono>{row.base_url}</Mono>
                </div>

                <div className="k-provider__models">
                  <span className="k-label">{t("النماذج")}</span>
                  <span className="k-provider__chips">
                    {row.models.length === 0 ? (
                      <span className="k-note">—</span>
                    ) : (
                      row.models.map((m) => (
                        <span key={m.id} className={`k-chip ${m.id === row.default_model ? "is-default" : ""}`}>
                          {m.label || m.id}
                        </span>
                      ))
                    )}
                  </span>
                </div>

                <div className="k-provider__actions">
                  {!isActive ? (
                    <Button variant="secondary" size="sm" onClick={() => void setProvider(row.id)} disabled={busy}>
                      {t("مزوّد نشط")}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void runTest(row)}
                    disabled={state === "running"}
                  >
                    {state === "running" ? t("جارٍ الاختبار…") : t("اختبار الاتصال")}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setEditing(toDraft(row))} disabled={busy}>
                    {t("تعديل المزوّد")}
                  </Button>
                  <IconButton
                    label={t("حذف المزوّد")}
                    onClick={() => setConfirmDelete(row)}
                    disabled={busy || providers.length <= 1}
                  >
                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8h5.8l.6-8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </IconButton>
                </div>

                {state && state !== "running" ? (
                  <p
                    className={`k-note ${state.ok ? "k-note--ok" : "k-note--bad"}`}
                    role="status"
                  >
                    {state.ok ? t("نجح الاتصال") : t("فشل الاتصال")}
                    {state.status ? ` · HTTP ${state.status}` : ""}
                    {state.message ? ` · ${state.message}` : ""}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {editing ? (
        <ProviderForm
          draft={editing}
          busy={busy}
          onCancel={() => setEditing(undefined)}
          onSave={save}
        />
      ) : null}

      {confirmDelete ? (
        <div className="k-scrim" onClick={(e) => { if (e.target === e.currentTarget) setConfirmDelete(undefined); }}>
          <div ref={confirmRef} className="k-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-provider-title">
            <h2 id="delete-provider-title">{t("حذف المزوّد")}</h2>
            <p>{t("حذف المزوّد ومفتاحه من مخزن النظام؟")}</p>
            <div className="k-dialog__actions">
              <Button variant="secondary" onClick={() => setConfirmDelete(undefined)}>{t("إلغاء")}</Button>
              <Button variant="danger" onClick={() => void remove(confirmDelete)}>{t("حذف")}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ProviderForm(props: {
  draft: Draft;
  busy: boolean;
  onCancel: () => void;
  onSave: (draft: Draft, apiKey: string) => Promise<void>;
}) {
  const t = useT();
  const [draft, setDraft] = useState<Draft>(props.draft);
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  const isNew = !props.draft.id;

  function patch(next: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  function setModel(index: number, next: Partial<ModelEntry>) {
    setDraft((prev) => ({
      ...prev,
      models: prev.models.map((m, i) => (i === index ? { ...m, ...next } : m)),
    }));
  }

  function addModel() {
    setDraft((prev) => ({ ...prev, models: [...prev.models, { id: "", label: "" }] }));
  }

  function dropModel(index: number) {
    setDraft((prev) => ({ ...prev, models: prev.models.filter((_, i) => i !== index) }));
  }

  async function submit() {
    if (!draft.name.trim()) return setError(t("اسم المزوّد مطلوب."));
    if (!/^https?:\/\//i.test(draft.base_url.trim())) {
      return setError(t("عنوان الخدمة يجب أن يبدأ بـ http:// أو https://"));
    }
    const cleanModels = draft.models
      .map((m) => ({ id: m.id.trim(), label: m.label.trim() || m.id.trim() }))
      .filter((m) => m.id.length > 0);
    const defaultModel = draft.default_model.trim() || cleanModels[0]?.id || "";
    if (!defaultModel) return setError(t("النموذج الافتراضي مطلوب."));
    if (!cleanModels.some((m) => m.id === defaultModel)) {
      cleanModels.unshift({ id: defaultModel, label: defaultModel });
    }
    setError(undefined);
    await props.onSave({ ...draft, default_model: defaultModel, models: cleanModels }, apiKey);
  }

  return (
    <div className="k-provider-form" role="group" aria-label={isNew ? t("مزوّد جديد") : t("تعديل المزوّد")}>
      <header className="k-card__head">
        <h3>{isNew ? t("مزوّد جديد") : t("تعديل المزوّد")}</h3>
      </header>

      {error ? <div className="k-notice k-notice--error" role="alert">{error}</div> : null}

      <div className="k-formrow">
        <label className="k-field k-field--grow">
          <span className="k-label">{t("الاسم")}</span>
          <input
            className="k-input"
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="OpenRouter"
            autoComplete="off"
          />
        </label>
        <label className="k-field">
          <span className="k-label">{t("النوع")}</span>
          <select
            className="k-select"
            value={draft.kind}
            onChange={(e) => patch({ kind: e.target.value as ProviderKind })}
          >
            <option value="openai">{t("متوافق مع OpenAI")}</option>
            <option value="anthropic">{t("متوافق مع Anthropic")}</option>
          </select>
        </label>
      </div>

      <label className="k-field">
        <span className="k-label">{t("عنوان الخدمة")}</span>
        <input
          className="k-input k-input--mono"
          dir="ltr"
          value={draft.base_url}
          onChange={(e) => patch({ base_url: e.target.value })}
          placeholder={draft.kind === "anthropic" ? "https://api.anthropic.com" : "https://openrouter.ai/api/v1"}
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <label className="k-field">
        <span className="k-label">{t("النموذج الافتراضي")}</span>
        <input
          className="k-input k-input--mono"
          dir="ltr"
          value={draft.default_model}
          onChange={(e) => patch({ default_model: e.target.value })}
          placeholder="anthropic/claude-sonnet-4.5"
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <label className="k-field">
        <span className="k-label">
          {isNew ? t("مفتاح جديد (اتركه فارغًا للإلغاء)") : t("مفتاح جديد (اتركه فارغًا للإبقاء على الحالي)")}
        </span>
        <input
          className="k-input k-input--mono"
          dir="ltr"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="sk-..."
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <div className="k-provider-models">
        <div className="k-provider-models__head">
          <span className="k-label">{t("النماذج")}</span>
          <Button variant="secondary" size="sm" onClick={addModel}>
            {t("أضف نموذجًا")}
          </Button>
        </div>
        {draft.models.length === 0 ? (
          <p className="k-note">
            {t("أضف نموذجًا واحدًا على الأقل، أو اكتب المعرّف في حقل النموذج الافتراضي أعلاه.")}
          </p>
        ) : (
          draft.models.map((m, i) => (
            <div className="k-provider-models__row" key={i}>
              <input
                className="k-input k-input--mono"
                dir="ltr"
                value={m.id}
                onChange={(e) => setModel(i, { id: e.target.value })}
                placeholder={t("معرّف النموذج")}
                aria-label={t("معرّف النموذج")}
                spellCheck={false}
              />
              <input
                className="k-input"
                value={m.label}
                onChange={(e) => setModel(i, { label: e.target.value })}
                placeholder={t("اسم العرض")}
                aria-label={t("اسم العرض")}
              />
              <IconButton label={t("حذف")} onClick={() => dropModel(i)}>
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </IconButton>
            </div>
          ))
        )}
      </div>

      <div className="k-formrow k-formrow--end">
        <Button variant="secondary" onClick={props.onCancel} disabled={props.busy}>
          {t("إلغاء")}
        </Button>
        <Button variant="primary" onClick={() => void submit()} disabled={props.busy}>
          {t("حفظ")}
        </Button>
      </div>
    </div>
  );
}
