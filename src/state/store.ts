import { safeDestr } from "destr";
import {
  normalizeDomain,
  type FileItem,
  type FileSource,
  type LinkItem,
  type TextItem,
  type Usage,
} from "../api/see.ts";
import { t, type Lang } from "../config/i18n.ts";
import { validURL } from "../domain/payload.ts";
import {
  COPY_FORMATS,
  type CopyFormat,
  type ListTab,
  type RangeKind,
  type ShareItem,
} from "../domain/stats.ts";

export const REFRESH_MS = 300_000;

const RANGE_KEY = "see.range";
const TAB_KEY = "see.tab";
const FORMAT_KEY = "see.format";

// Explicit state machine for the quick-share composer.
export type ComposerState =
  | { kind: "idle"; error: string }
  | { kind: "busy" }
  | { kind: "done"; url: string; label: string; copied: boolean };

// Explicit outcome for a completed upload batch (no magic "canceled" strings).
export type UploadOutcome = "ok" | "partial" | "failed" | "canceled" | "timeout";

export type BatchSource =
  | FileSource
  | {
      name: string;
      size: number;
      mime: string;
      retryable: false;
      content: string;
      kind: "link" | "text";
    };

export interface UploadItem {
  id: number;
  name: string;
  size: number;
  mime: string;
  source: BatchSource;
  retryable: boolean;
  sent: number;
  status: "queued" | "uploading" | "done" | "failed";
  url?: string;
  error?: string;
}

export interface UploadBatch {
  id: string;
  controller: AbortController;
  phase: "selecting" | "uploading" | "done";
  outcome?: UploadOutcome;
  error: string;
  items: UploadItem[];
  records: ShareItem[];
  total: number;
  copied: CopyFormat | "";
  expiresAt: number;
  timer?: ReturnType<typeof setTimeout>;
}

export interface ToastState {
  text: string;
  tone: "info" | "success" | "error";
}

export interface SupportFlags {
  paste: boolean;
  panelTransfer: boolean;
  notchTransfer: boolean;
  transferDragOver: boolean;
  image: boolean;
  notify: boolean;
  capture: boolean;
  topmost: boolean;
  share: boolean;
}

export interface AccountData {
  usage: Usage | null;
  links: LinkItem[];
  texts: TextItem[];
  files: FileItem[];
  updatedAt: number;
  error: string;
  listErrors: Partial<Record<"links" | "texts" | "files", string>>;
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ((safeDestr<T>(raw) as T | null) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is optional; the dashboard keeps working without it.
  }
}

export function emptyAccount(): AccountData {
  return {
    usage: null,
    links: [],
    texts: [],
    files: [],
    updatedAt: 0,
    error: "",
    listErrors: {},
  };
}

export const store = {
  lang: "en" as Lang,
  token: "",
  customDomain: "",
  autoCopy: true,
  privateDefault: false,
  privateOverride: null as boolean | null,

  range: ((): RangeKind => {
    const saved = readStored<string>(RANGE_KEY, "today");
    return saved === "today" || saved === "month" ? saved : "today";
  })(),
  listExpanded: false,
  listTab: ((): ListTab => {
    const saved = readStored<string>(TAB_KEY, "recent");
    return saved === "recent" || saved === "top" ? saved : "recent";
  })(),
  copyFormat: ((): CopyFormat => {
    const saved = readStored<string>(FORMAT_KEY, "url");
    return saved === "url" || saved === "markdown" || saved === "html" ? saved : "url";
  })(),

  account: emptyAccount(),
  draft: "",
  composer: { kind: "idle", error: "" } as ComposerState,
  batch: null as UploadBatch | null,

  dropHover: false,
  trayHover: false,
  toast: null as ToastState | null,
  qrFor: "",
  confirmDelete: null as ShareItem | null,
  panelState: {} as MetrixPanelState,

  support: {
    paste: false,
    panelTransfer: false,
    notchTransfer: false,
    transferDragOver: false,
    image: false,
    notify: false,
    capture: false,
    topmost: false,
    share: false,
  } as SupportFlags,

  // Internal lifecycle & concurrency guards.
  sessionVersion: 0,
  draftRevision: 0,
  clipboardEpoch: 0,
  inflight: null as AbortController | null,
  refreshJob: null as Promise<void> | null,
  composerAbort: null as AbortController | null,
  activeRequests: new Set<AbortController>(),
  toastTimer: null as ReturnType<typeof setTimeout> | null,
};

export const tr = (zh: string, en: string) => t(store.lang, zh, en);
export const isRefreshing = () => Boolean(store.refreshJob);
export const isPrivateUpload = () => store.privateOverride ?? store.privateDefault;
export const isStale = () =>
  store.account.updatedAt > 0 && Date.now() - store.account.updatedAt > REFRESH_MS * 2;

export function showToast(text: string, tone: ToastState["tone"] = "info"): void {
  store.toast = { text, tone };
  if (store.toastTimer) clearTimeout(store.toastTimer);
  store.toastTimer = setTimeout(() => {
    store.toastTimer = null;
    if (store.toast?.text === text) {
      store.toast = null;
      $metrix.invalidate();
    }
  }, 3000);
  $metrix.invalidate();
}

export function clearToast(): void {
  if (store.toastTimer) {
    clearTimeout(store.toastTimer);
    store.toastTimer = null;
  }
  if (!store.toast) return;
  store.toast = null;
  $metrix.invalidate();
}

export function requireToken(): boolean {
  if (store.token) return true;
  showToast(tr("请先在设置中配置 API 令牌", "Configure your API token first"), "error");
  return false;
}

export function setLang(value: Lang): void {
  store.lang = value;
}

export function setRange(next: RangeKind): void {
  if (store.range === next) return;
  store.range = next;
  writeStored(RANGE_KEY, next);
  $metrix.invalidate();
}

export function setCopyFormat(next: CopyFormat): void {
  if (store.copyFormat === next) return;
  store.copyFormat = next;
  writeStored(FORMAT_KEY, next);
  $metrix.invalidate();
}

export function cycleCopyFormat(): void {
  const idx = COPY_FORMATS.indexOf(store.copyFormat);
  setCopyFormat(COPY_FORMATS[(idx + 1) % COPY_FORMATS.length] ?? "url");
}

export function setPrivateUpload(value: boolean): void {
  store.privateOverride = value;
  $metrix.invalidate();
}

export function setQrFor(url: string): void {
  store.qrFor = store.qrFor === url ? "" : url;
  $metrix.invalidate();
}

export function openQrFor(url: string): void {
  store.qrFor = url;
  $metrix.invalidate();
}

export function setConfirmDelete(target: ShareItem | null): void {
  store.confirmDelete = target;
  $metrix.invalidate();
}

export function setDropHover(over: boolean): void {
  if (store.dropHover === over) return;
  store.dropHover = over;
  $metrix.invalidate();
}

export function setTrayHover(over: boolean): void {
  if (store.trayHover === over) return;
  store.trayHover = over;
  $metrix.invalidate();
}

export function bumpClipboardEpoch(): void {
  store.clipboardEpoch++;
}

export function openUrl(url: string): void {
  const safe = validURL(url);
  if (!safe) return;
  $metrix.openURL(safe);
}

let desiredShortcut = "";
let registeredShortcut = "";
let syncingShortcut = false;

export async function syncShortcut(next: string): Promise<void> {
  desiredShortcut = next.trim();
  if (syncingShortcut || !$metrix.registerShortcut) return;
  syncingShortcut = true;
  try {
    while (registeredShortcut !== desiredShortcut) {
      if (registeredShortcut) {
        await $metrix.unregisterShortcut?.(registeredShortcut);
        registeredShortcut = "";
      }
      const target = desiredShortcut;
      if (!target) break;
      try {
        await $metrix.registerShortcut(target);
        registeredShortcut = target;
      } catch {
        // A conflict can clear before the next input sync.
        if (target === desiredShortcut) break;
      }
    }
  } catch {
    // Keep ownership until the host confirms unregistration.
  } finally {
    syncingShortcut = false;
  }
}

export function syncInputs(inputs: Record<string, unknown> | undefined): void {
  if (!inputs) return;
  store.customDomain = normalizeDomain(inputs.domain);
  store.autoCopy = inputs.auto_copy !== false;
  if (
    typeof inputs.private_upload === "boolean" &&
    inputs.private_upload !== store.privateDefault
  ) {
    store.privateDefault = inputs.private_upload;
    store.privateOverride = null;
  }
  void syncShortcut(typeof inputs.captureShortcut === "string" ? inputs.captureShortcut : "");
}

export async function togglePin(): Promise<void> {
  try {
    if ($metrix.panel?.setAlwaysOnTop) {
      store.panelState = await $metrix.panel.setAlwaysOnTop(!store.panelState.alwaysOnTop);
    }
  } catch {
    // Platform rejected topmost; retain previous state.
  }
  $metrix.invalidate();
}

export async function initCapabilities(onImageReady?: () => void): Promise<void> {
  if (typeof $metrix.caniuse !== "function") return;
  const checks = [
    "navigator.clipboard.paste",
    "render.panel.transfer",
    "render.notch.transfer",
    "render.transferDragOver",
    "image.load",
    "notification",
    "desktop.captureRegion",
    "panel.setAlwaysOnTop",
    "navigator.share",
  ] as const;
  const results = await Promise.all(checks.map((name) => $metrix.caniuse(name).catch(() => false)));
  store.support.paste = results[0] ?? false;
  store.support.panelTransfer = results[1] ?? false;
  store.support.notchTransfer = results[2] ?? false;
  store.support.transferDragOver = results[3] ?? false;
  store.support.image = results[4] ?? false;
  store.support.notify = results[5] ?? false;
  store.support.capture = results[6] ?? false;
  store.support.topmost = results[7] ?? false;
  store.support.share = results[8] ?? false;
  try {
    if ($metrix.panel?.state) store.panelState = await $metrix.panel.state();
  } catch {
    // Panel state is unavailable in headless/sandbox environments.
  }
  if (store.support.image && store.account.files.length) onImageReady?.();
  $metrix.invalidate();
}
