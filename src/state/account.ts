import {
  deleteFile,
  deleteShortUrl,
  deleteTextShare,
  errorText,
  getApi,
  listOf,
  waitWithSignal,
  type FileItem,
  type LinkItem,
  type TextItem,
  type Usage,
} from "../api/see.ts";
import {
  canDeleteShare,
  formatShare,
  type CopyFormat,
  type ListTab,
  type ShareItem,
} from "../domain/stats.ts";
import { clearToast, emptyAccount, showToast, store, tr, writeStored } from "./store.ts";
import { dropThumb, resetThumbs, scheduleThumbEnrich } from "./thumbs.ts";

const TAB_KEY = "see.tab";

export function setListTab(next: ListTab): void {
  if (store.listTab === next) return;
  store.listExpanded = false;
  store.listTab = next;
  writeStored(TAB_KEY, next);
  if (next === "recent") scheduleThumbEnrich();
  $metrix.invalidate();
}

export function cancelActiveUpload(): void {
  if (store.batch && store.batch.phase !== "done") {
    store.batch.controller.abort();
  }
}

export function stop(): void {
  store.inflight?.abort();
  store.inflight = null;
  store.refreshJob = null;
  store.composerAbort?.abort();
  store.composerAbort = null;
  for (const ctl of store.activeRequests) ctl.abort();
  store.activeRequests.clear();
  clearToast();
  cancelActiveUpload();
  resetThumbs();
}

export function setToken(value: string): void {
  if (store.token === value) return;
  stop();
  store.sessionVersion++;
  store.draftRevision++;
  store.clipboardEpoch++;
  store.token = value;
  store.listExpanded = false;
  store.account = emptyAccount();
  store.composer = { kind: "idle", error: "" };
  store.batch = null;
  store.qrFor = "";
  store.confirmDelete = null;
  resetThumbs();
}

export async function copyText(
  value: string,
  options: { quiet?: boolean; toastMessage?: string } = {},
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    if (!options.quiet) showToast(options.toastMessage ?? tr("已复制", "Copied"), "success");
    return true;
  } catch {
    if (!options.quiet) showToast(tr("复制失败，请重试", "Couldn't copy"), "error");
    return false;
  }
}

export function copyShare(
  share: ShareItem,
  format: CopyFormat = store.copyFormat,
): Promise<boolean> {
  return copyText(formatShare(format, share), {
    toastMessage:
      format === "url"
        ? tr("已复制链接", "Link copied")
        : tr(`已复制 ${format.toUpperCase()}`, `Copied as ${format.toUpperCase()}`),
  });
}

export async function notifyBackground(title: string, body: string): Promise<void> {
  if (!store.support.notify) return;
  let visible = $metrix.platform !== "linux" && $metrix.outputs?.()?.notch === "expanded";
  try {
    visible ||= Boolean((await $metrix.panel?.state())?.open);
  } catch {
    // Ignore panel state failures in headless runs.
  }
  if (visible) return;
  try {
    const note = new Notification(title, { body, tag: "see-bar" });
    note.onclick = () => void $metrix.panel?.open().catch(() => undefined);
  } catch {
    // Notifications are best-effort.
  }
}

export function refresh(): Promise<void> {
  if (store.refreshJob) return store.refreshJob;
  if (!store.token) return Promise.resolve();

  const controller = new AbortController();
  const access = store.token;
  const version = store.sessionVersion;
  store.inflight = controller;
  $metrix.invalidate();

  const job = (async () => {
    for (const target of ["usage", "links", "texts", "files"] as const) {
      if (controller.signal.aborted || version !== store.sessionVersion) return;
      try {
        const data = await getApi<unknown>(
          access,
          store.lang,
          target === "usage" ? "/usage" : `/${target}?page=1`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted || version !== store.sessionVersion) return;
        if (target === "usage") {
          store.account.usage = data as Usage;
          store.account.updatedAt = Date.now();
          store.account.error = "";
        } else {
          if (target === "links") store.account.links = listOf<LinkItem>(data);
          if (target === "texts") store.account.texts = listOf<TextItem>(data);
          if (target === "files") {
            store.account.files = listOf<FileItem>(data);
            scheduleThumbEnrich();
          }
          delete store.account.listErrors[target];
        }
      } catch (error) {
        if (controller.signal.aborted || version !== store.sessionVersion) return;
        const msg = errorText(error);
        if (target === "usage") store.account.error = msg;
        else store.account.listErrors[target] = msg;
      }
      if (target !== "files") {
        try {
          await waitWithSignal(100, controller.signal);
        } catch {
          return;
        }
      }
    }
  })().finally(() => {
    if (store.inflight === controller) {
      store.inflight = null;
      store.refreshJob = null;
      $metrix.invalidate();
    }
  });

  store.refreshJob = job;
  return job;
}

export async function deleteShare(share: ShareItem): Promise<void> {
  if (!store.token || !canDeleteShare(share)) return;
  const version = store.sessionVersion;
  const ctl = new AbortController();
  store.activeRequests.add(ctl);
  try {
    if (share.kind === "link") {
      await deleteShortUrl(store.token, store.lang, share.domain!, share.slug!, ctl.signal);
      if (ctl.signal.aborted || version !== store.sessionVersion) return;
      store.account.links = store.account.links.filter(
        (item) => !(item.domain === share.domain && item.slug === share.slug),
      );
    } else if (share.kind === "text") {
      await deleteTextShare(store.token, store.lang, share.domain!, share.slug!, ctl.signal);
      if (ctl.signal.aborted || version !== store.sessionVersion) return;
      store.account.texts = store.account.texts.filter(
        (item) => !(item.domain === share.domain && item.slug === share.slug),
      );
    } else {
      await deleteFile(store.token, store.lang, share.hash!, ctl.signal);
      if (ctl.signal.aborted || version !== store.sessionVersion) return;
      store.account.files = store.account.files.filter((item) => item.hash !== share.hash);
      dropThumb(share.url);
    }
    if (store.qrFor === share.url) store.qrFor = "";
    showToast(tr("已删除", "Deleted"), "success");
    void refresh();
  } catch (error) {
    if (ctl.signal.aborted || version !== store.sessionVersion) return;
    showToast(errorText(error), "error");
  } finally {
    store.activeRequests.delete(ctl);
  }
}
