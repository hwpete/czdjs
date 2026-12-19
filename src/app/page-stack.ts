import type { Page } from "./types.ts";

export interface PageStack {
  push(page: Page): void;
  replace(page: Page): Page | null;
  pop(): Page | null;
  popToRoot(): Page | null;
  current(): Page | null;
  depth(): number;
  pages(): readonly Page[];
}

export function createPageStack(root?: Page): PageStack {
  const entries: Page[] = [];
  if (root) {
    entries.push(root);
  }

  return {
    push(page) {
      entries.push(page);
    },
    replace(page) {
      const previous = entries.length > 0 ? entries[entries.length - 1] : null;
      if (entries.length === 0) {
        entries.push(page);
      } else {
        entries[entries.length - 1] = page;
      }
      return previous ?? null;
    },
    pop() {
      if (entries.length === 0) {
        return null;
      }
      return entries.pop() ?? null;
    },
    popToRoot() {
      if (entries.length <= 1) {
        return null;
      }
      const removed = entries.splice(1, entries.length - 1);
      return removed[removed.length - 1] ?? null;
    },
    current() {
      return entries.length > 0 ? entries[entries.length - 1] : null;
    },
    depth() {
      return entries.length;
    },
    pages() {
      return entries.slice();
    },
  };
}
