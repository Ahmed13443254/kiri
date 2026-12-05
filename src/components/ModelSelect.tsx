import { useStore } from "../lib/store";
import { useI18n } from "../lib/useI18n";

// The model list is no longer a hard-coded four-entry constant. kiri does not
// ship a model catalogue: models belong to whichever provider the user
// configured, and a build that hard-codes them goes stale the week it ships.
//
// What this control shows, in order of preference:
//   1. the models of the provider the current session is pinned to,
//   2. the models of the active provider,
//   3. the session's own model id, as a single option, so an existing session
//      opened against a provider that has since been deleted still renders.
export function ModelSelect(props: {
  value: string;
  changed: boolean;
  onChange: (model: string) => void;
  providerId?: string;
}) {
  const { t } = useI18n();
  const providers = useStore((s) => s.providers);
  const activeProvider = useStore((s) => s.activeProvider);

  const provider =
    providers.find((p) => p.id === props.providerId) ??
    providers.find((p) => p.id === activeProvider?.id) ??
    providers[0];

  const models = provider?.models ?? [];
  const selected = models.find((m) => m.id === props.value);
  const label = provider ? provider.name : t("مزود غير مُعد");

  return (
    <label className={`k-modelselect ${props.changed ? "is-changed" : ""}`}>
      <span className="k-modelselect__label">{t("النموذج")}</span>
      <span className="k-modelselect__control">
        <select
          value={props.value}
          aria-label={t("النموذج")}
          // The title carries the provider, so the picker answers "which
          // endpoint is this model on?" without a second control.
          title={selected ? `${selected.label} · ${label}` : props.value}
          onChange={(event) => props.onChange(event.target.value)}
          disabled={models.length === 0 && !props.value}
        >
          {/* Keep a value that no longer appears in the provider's list. Dropping
              it would silently change the model of a session on first render. */}
          {!selected && props.value ? <option value={props.value}>{props.value}</option> : null}
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.label || model.id}
            </option>
          ))}
          {models.length === 0 && !props.value ? (
            <option value="">{t("أضف مزودًا في الإعدادات")}</option>
          ) : null}
        </select>
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
    </label>
  );
}
