import type { KeyboardEvent } from "react";

export type TabPanelProps = { id: string; role: "tabpanel"; "aria-labelledby": string };

/**
 * Arrow keys, Home and End move between tabs and select the one reached (automatic activation).
 * `tabs` are the selectable values in order; disabled ones are skipped.
 */
export function tabKeyHandler<T>(tabs: readonly T[], current: T, select: (tab: T) => void, isDisabled: (tab: T) => boolean = () => false) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const enabled = tabs.filter(tab => !isDisabled(tab));
    if (!enabled.length) return;
    const index = Math.max(0, enabled.indexOf(current));
    const next =
      event.key === "ArrowRight"
        ? enabled[(index + 1) % enabled.length]
        : event.key === "ArrowLeft"
          ? enabled[(index - 1 + enabled.length) % enabled.length]
          : event.key === "Home"
            ? enabled[0]
            : event.key === "End"
              ? enabled[enabled.length - 1]
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    const list = event.currentTarget;
    queueMicrotask(() => list.querySelector<HTMLElement>(`[role="tab"][aria-selected="true"]`)?.focus());
  };
}
