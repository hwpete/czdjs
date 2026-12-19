import type { Overlay } from "./types.ts";

export interface OverlayManager {
  push(overlay: Overlay): void;
  pop(): Overlay | null;
  remove(id: string): Overlay | null;
  top(): Overlay | null;
  all(): readonly Overlay[];
  isEmpty(): boolean;
  clear(): readonly Overlay[];
}

export function createOverlayManager(): OverlayManager {
  const entries: Overlay[] = [];

  return {
    push(overlay) {
      entries.push(overlay);
    },
    pop() {
      if (entries.length === 0) {
        return null;
      }
      return entries.pop() ?? null;
    },
    remove(id) {
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        if (entries[index]?.id === id) {
          const removed = entries.splice(index, 1);
          return removed[0] ?? null;
        }
      }
      return null;
    },
    top() {
      return entries.length > 0 ? entries[entries.length - 1] : null;
    },
    all() {
      return entries.slice();
    },
    isEmpty() {
      return entries.length === 0;
    },
    clear() {
      return entries.splice(0, entries.length);
    },
  };
}
