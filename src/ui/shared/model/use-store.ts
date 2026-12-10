import { useSyncExternalStore } from "react";
import type { Store } from "../../../core/shared/store";

export function useStore<T>(store: Pick<Store<T>, "get" | "subscribe">): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
