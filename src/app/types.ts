import type { PlatformCanvas2DContext } from "../platform/types.ts";
import type { Viewport } from "../view/canvas/viewport.ts";
import type { UiArtRenderer } from "../view/ui/assets.ts";

export type TouchInputType =
  | "start"
  | "move"
  | "end"
  | "cancel"
  | "tap"
  | "longPress";

export interface TouchInput {
  readonly type: TouchInputType;
  readonly x: number;
  readonly y: number;
  readonly screenX: number;
  readonly screenY: number;
  readonly pointerId: number;
  readonly timestamp: number;
  readonly durationMs: number;
}

export interface RenderContext {
  readonly context: PlatformCanvas2DContext;
  readonly viewport: Viewport;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly now: number;
  readonly uiArt?: UiArtRenderer | null;
}

export interface Page {
  readonly id: string;
  onEnter?(): void;
  onExit?(): void;
  onPause?(): void;
  onResume?(): void;
  update?(deltaMs: number, now: number): void;
  render(frame: RenderContext): void;
  onInput?(input: TouchInput): boolean | void;
  handleBack?(): boolean;
}

export interface Overlay {
  readonly id: string;
  readonly dismissible?: boolean;
  readonly modal?: boolean;
  onOpen?(): void;
  onClose?(): void;
  update?(deltaMs: number, now: number): void;
  render(frame: RenderContext): void;
  onInput?(input: TouchInput): boolean | void;
  handleBack?(): boolean;
}
