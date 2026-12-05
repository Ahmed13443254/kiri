import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]):not([aria-disabled="true"]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keep Tab and Shift+Tab inside a modal for as long as it is open, and give
 * Escape a single owner.
 *
 * Two corrections over the first version:
 *  - the trap read `ref.current` once when the effect ran and then closed over
 *    that value, so a dialog that mounted before its node was assigned trapped
 *    nothing. It reads `ref.current` inside the handler now.
 *  - `onEscape` is optional but, when given, is the only Escape handler, which
 *    stops a parent and a child from both acting on one keypress.
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active = true,
  onEscape?: () => void,
) {
  useEffect(() => {
    if (!active) return;

    function onKey(event: KeyboardEvent) {
      const node = ref.current;
      if (!node) return;

      if (event.key === "Escape" && onEscape) {
        event.preventDefault();
        onEscape();
        return;
      }
      if (event.key !== "Tab") return;

      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!current || current === first || !node.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!current || current === last || !node.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ref, active, onEscape]);
}

/**
 * Put focus on `ref` when the dialog opens and give it back on close.
 *
 * A modal that does not return focus strands the keyboard user at the top of
 * the document. `returnTo` defaults to whatever had focus before the trap
 * mounted, which is the control that opened the dialog.
 */
export function useInitialFocus(
  ref: RefObject<HTMLElement | null>,
  deps: unknown[] = [],
) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      // `isConnected` guards the common case where the opener was unmounted.
      if (previous?.isConnected) previous.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
