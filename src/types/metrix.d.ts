interface MetrixPanelState {
  open?: boolean;
  mode?: "flyout" | "dialog" | "window" | null;
  source?: string | null;
  alwaysOnTop?: boolean;
  alwaysOnTopSupported?: boolean;
  alwaysOnTopEffective?: boolean | null;
}

interface MetrixOutputsSnapshot {
  tray?: boolean;
  panel?: boolean;
  notch?: "compact" | "minimal" | "expanded";
  widget?: { known: boolean; families: ("small" | "medium" | "large")[] };
}

interface MetrixFileActionItem {
  path: string;
  name: string;
  size: number;
  mtime: number;
  type: "file" | "directory";
  read?: (options?: { offset?: number; length?: number }) => Promise<Uint8Array>;
}

interface MetrixFileActionPayload {
  id: string;
  items: MetrixFileActionItem[];
  inputs: Record<string, unknown>;
  waitUntil?: (task: Promise<unknown>) => void;
}

interface MetrixSelectionActionPayload {
  id: string;
  text: string;
  truncated?: boolean;
  app?: string;
  inputs?: Record<string, unknown>;
  waitUntil?: (task: Promise<unknown>) => void;
}

interface MetrixShareActionItem {
  type: "url" | "text" | "image" | "file";
  url?: string;
  text?: string;
  name?: string;
  size?: number;
  mimeType?: string;
  read?: (options?: { offset?: number; length?: number }) => Promise<Uint8Array>;
}

interface MetrixShareActionPayload {
  id: string;
  sourceApp?: string;
  items: MetrixShareActionItem[];
  inputs?: Record<string, unknown>;
  waitUntil?: (task: Promise<unknown>) => void;
}

interface MetrixShortcutPayload {
  accelerator?: string;
}

interface MetrixClipboardItem {
  types: readonly string[];
  getType(type: string): Promise<Blob>;
}

declare const $metrix: {
  readonly appVersion: string;
  readonly platform?: "darwin" | "windows" | "linux" | "js";
  readonly timeZone: string;
  caniuse(name: string, options?: Record<string, unknown>): Promise<boolean>;
  outputs?: () => MetrixOutputsSnapshot;
  system(command: "app.locale"): Promise<string>;
  system(command: "desktop.captureRegion"): Promise<ArrayBuffer | null>;
  system(command: string, args?: Record<string, unknown>): Promise<unknown>;
  invalidate(): void;
  schedule(delayMs: number | null): void;
  waitUntil?: (task: Promise<unknown>) => void;
  log(...args: unknown[]): void;
  openURL(url: string): void;
  secret(name: string): string;
  registerShortcut?: (accelerator: string) => Promise<void> | void;
  unregisterShortcut?: (accelerator: string) => Promise<void> | void;
  settings?: {
    open(options?: { section?: string }): Promise<void> | void;
  };
  showOpenDialog(options?: {
    title?: string;
    multiple?: boolean;
    directory?: boolean;
    filters?: { name: string; extensions: string[] }[];
  }): Promise<string[]>;
  files: {
    read(path: string, options?: { offset?: number; length?: number }): Promise<Uint8Array>;
    stat(path: string): Promise<{
      type?: "file" | "directory";
      size: number;
      mtime: number;
      identity: string | null;
    }>;
  };
  image?: {
    load(
      source: string | ArrayBuffer | ArrayBufferView,
    ): Promise<{ src: string; width: number; height: number; format: "png" }>;
  };
  panel?: {
    open(): Promise<MetrixPanelState>;
    close(): Promise<MetrixPanelState>;
    toggle(): Promise<MetrixPanelState>;
    state(): Promise<MetrixPanelState>;
    setAlwaysOnTop(value: boolean): Promise<MetrixPanelState>;
  };
};

interface Navigator {
  clipboard: {
    readText?: () => Promise<string>;
    writeText(text: string): Promise<void>;
    read(): Promise<MetrixClipboardItem[]>;
    paste?: () => Promise<MetrixClipboardItem[]>;
  };
  share?: (data: { title?: string; text?: string; url?: string; files?: File[] }) => Promise<void>;
  canShare?: (data?: { title?: string; text?: string; url?: string; files?: File[] }) => boolean;
}

declare class Notification {
  constructor(title: string, options?: { body?: string; tag?: string; silent?: boolean });
  onclick: (() => void) | null;
  close(): void;
}
