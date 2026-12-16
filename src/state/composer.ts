import {
  MAX_TEXT,
  SeeError,
  createShortUrl,
  createTextShare,
  errorText,
  type TextKind,
} from "../api/see.ts";
import {
  extractTransferPayload,
  isServiceLink,
  readClipboardItems,
  validURL,
  type ExtractedPayload,
  type TransferDropEvent,
} from "../domain/payload.ts";
import { copyText, notifyBackground, refresh } from "./account.ts";
import { requireToken, showToast, store, tr } from "./store.ts";
import { beginUpload, pathFiles, shareActionSources } from "./upload.ts";

const composerBusy = () => store.composer.kind === "busy";

export function draftKind(): "" | "link" | "text" {
  const value = store.draft.trim();
  if (!value) return "";
  return validURL(value) ? "link" : "text";
}

export function textTitle(source = store.draft): string {
  return (source.trim().split(/\r?\n/)[0] ?? "").slice(0, 60) || tr("未命名", "Untitled");
}

export function setDraft(value: string): void {
  if (composerBusy()) return;
  store.draftRevision++;
  store.draft = value;
  store.composer = { kind: "idle", error: "" };
}

export function dismissComposerResult(): void {
  if (store.composer.kind !== "done") return;
  store.composer = { kind: "idle", error: "" };
  $metrix.invalidate();
}

/** Shared publish pipeline for composer submissions, drops, and clipboard actions. */
async function publishShare(
  input: { kind: "link"; url: string } | { kind: "text"; content: string; textType: TextKind },
  options: { fromComposer?: boolean; notify?: boolean } = {},
): Promise<void> {
  if (!requireToken()) return;
  if (input.kind === "text" && new TextEncoder().encode(input.content).length > MAX_TEXT) {
    const msg = tr("文本超过 900 KB 上限", "Text exceeds the 900 KB limit");
    if (options.fromComposer) {
      store.composer = { kind: "idle", error: msg };
      $metrix.invalidate();
    } else {
      showToast(msg, "error");
    }
    return;
  }

  const version = store.sessionVersion;
  const access = store.token;
  const domain = store.customDomain;
  const submittedDraft = options.fromComposer ? store.draft : null;
  const ctl = new AbortController();
  store.activeRequests.add(ctl);

  if (options.fromComposer) {
    store.composerAbort = ctl;
    store.composer = { kind: "busy" };
    $metrix.invalidate();
  }

  try {
    const created =
      input.kind === "link"
        ? await createShortUrl(
            access,
            store.lang,
            { targetUrl: input.url, domain: domain || "s.ee" },
            ctl.signal,
          )
        : await createTextShare(
            access,
            store.lang,
            {
              title: textTitle(input.content),
              content: input.content,
              textType: input.textType,
              domain: domain || undefined,
            },
            ctl.signal,
          );
    if (ctl.signal.aborted || version !== store.sessionVersion) return;

    const shortUrl = created.short_url || created.short_link || created.url;
    if (!shortUrl) throw new SeeError(tr("未返回分享链接", "No share link returned"));

    const label =
      input.kind === "link"
        ? tr("短链已创建", "Short link created")
        : tr("文本已分享", "Text shared");
    const copied = store.autoCopy ? await copyText(shortUrl, { quiet: true }) : false;
    if (ctl.signal.aborted || version !== store.sessionVersion) return;

    store.composer = { kind: "done", url: shortUrl, label, copied };
    const headline = copied
      ? input.kind === "link"
        ? tr("短链已复制", "Short link copied")
        : tr("文本链接已复制", "Text link copied")
      : label;
    showToast(headline, "success");
    if (options.notify) await notifyBackground(headline, shortUrl);

    if (submittedDraft !== null && store.draft === submittedDraft) {
      store.draft = "";
    }
    void refresh();
  } catch (error) {
    if (ctl.signal.aborted || version !== store.sessionVersion) return;
    const msg = errorText(error);
    if (options.fromComposer) {
      store.composer = { kind: "idle", error: msg };
    } else {
      showToast(msg, "error");
      if (options.notify) {
        await notifyBackground(
          input.kind === "link"
            ? tr("创建短链失败", "Couldn't shorten link")
            : tr("文本分享失败", "Couldn't share text"),
          msg,
        );
      }
    }
  } finally {
    store.activeRequests.delete(ctl);
    if (store.composerAbort === ctl) store.composerAbort = null;
    if (version === store.sessionVersion) $metrix.invalidate();
  }
}

export async function submitComposer(): Promise<void> {
  if (!store.token || store.composer.kind === "busy") return;
  if (store.composer.kind === "done") {
    const ok = await copyText(store.composer.url, {
      toastMessage: tr("已复制链接", "Link copied"),
    });
    if (ok && store.composer.kind === "done") {
      store.composer = { ...store.composer, copied: true };
      $metrix.invalidate();
    }
    return;
  }
  const kind = draftKind();
  if (!kind) {
    store.composer = {
      kind: "idle",
      error: tr("请输入网址或文本", "Enter a URL or text to share"),
    };
    $metrix.invalidate();
    return;
  }
  await publishShare(
    kind === "link"
      ? { kind: "link", url: store.draft.trim() }
      : { kind: "text", content: store.draft, textType: "plain_text" },
    { fromComposer: true },
  );
}

export async function prefillFromClipboard(): Promise<void> {
  if (!store.token || composerBusy()) return;
  const epoch = ++store.clipboardEpoch;
  const revision = store.draftRevision;
  let candidate = "";
  try {
    if (typeof navigator.clipboard.readText === "function") {
      candidate = await navigator.clipboard.readText();
    } else if (typeof navigator.clipboard.read === "function") {
      const payload = extractTransferPayload(
        await readClipboardItems(await navigator.clipboard.read()),
      );
      candidate = payload.url || payload.plain;
    }
  } catch {
    return;
  }
  const url = validURL(candidate);
  const currentUrl = store.composer.kind === "done" ? store.composer.url : "";
  if (
    epoch !== store.clipboardEpoch ||
    revision !== store.draftRevision ||
    composerBusy() ||
    !url ||
    isServiceLink(url, store.customDomain) ||
    url === currentUrl
  ) {
    return;
  }
  setDraft(url);
  $metrix.invalidate();
}

async function dispatchPayload(
  payload: ExtractedPayload,
  options: { notify?: boolean } = {},
): Promise<boolean> {
  if (payload.paths.length || payload.images.length) {
    await beginUpload(async () => [
      ...(payload.paths.length ? await pathFiles(payload.paths) : []),
      ...payload.images,
    ]);
    return true;
  }
  const targetUrl = payload.url || validURL(payload.plain);
  if (targetUrl) {
    await publishShare({ kind: "link", url: targetUrl }, { notify: options.notify });
    return true;
  }
  if (payload.markdown.trim()) {
    await publishShare(
      { kind: "text", content: payload.markdown, textType: "markdown" },
      { notify: options.notify },
    );
    return true;
  }
  if (payload.plain.trim()) {
    await publishShare(
      { kind: "text", content: payload.plain, textType: "plain_text" },
      { notify: options.notify },
    );
    return true;
  }
  return false;
}

export async function handleTransferDrop(event: TransferDropEvent): Promise<void> {
  store.dropHover = false;
  store.trayHover = false;
  if (!event || event.failed || !event.items?.length) {
    $metrix.invalidate();
    return;
  }
  await dispatchPayload(extractTransferPayload(event.items), { notify: event.source === "notch" });
}

export async function shareClipboard(
  options: { preferPaste?: boolean; notify?: boolean } = {},
): Promise<void> {
  if (!requireToken()) return;
  let items: MetrixClipboardItem[] = [];
  let readOk = false;

  if (options.preferPaste && typeof navigator.clipboard.paste === "function") {
    try {
      items = await navigator.clipboard.paste();
      readOk = true;
    } catch {
      // Fall back to regular read when paste gesture is unavailable.
    }
  }
  if (!items.length && typeof navigator.clipboard.read === "function") {
    try {
      items = await navigator.clipboard.read();
      readOk = true;
    } catch {
      // Fall back to readText below.
    }
  }

  const payload = extractTransferPayload(await readClipboardItems(items));
  if (
    !payload.paths.length &&
    !payload.images.length &&
    !payload.url &&
    !payload.markdown.trim() &&
    !payload.plain.trim() &&
    typeof navigator.clipboard.readText === "function"
  ) {
    try {
      payload.plain = await navigator.clipboard.readText();
      readOk = true;
    } catch {
      // Reported below if every clipboard read failed.
    }
  }

  if (await dispatchPayload(payload, { notify: options.notify })) return;
  showToast(
    readOk
      ? tr("剪贴板里没有可分享的内容", "Nothing to share on the clipboard")
      : tr("无法读取剪贴板", "Couldn't read the clipboard"),
    readOk ? "info" : "error",
  );
}

export async function shareNative(url: string, title?: string): Promise<void> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
  try {
    await navigator.share({ url, ...(title ? { title } : {}) });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    showToast(errorText(error) || tr("系统分享失败", "Share failed"), "error");
  }
}

export function handleSelectionAction(action: MetrixSelectionActionPayload): void {
  const text = (action.text ?? "").trim();
  if (!text) return;
  const run = async () => {
    if (action.id === "shorten-url") {
      const url = validURL(text);
      if (!url) {
        showToast(tr("选中的文本不是有效网址", "Selected text is not a valid URL"), "error");
        return;
      }
      await publishShare({ kind: "link", url }, { notify: true });
      return;
    }
    if (action.id === "share-text") {
      await publishShare(
        { kind: "text", content: action.text, textType: "plain_text" },
        { notify: true },
      );
    }
  };
  const task = run();
  action.waitUntil?.(task);
}

export function handleShareAction(action: MetrixShareActionPayload): void {
  const items = action.items ?? [];
  if (!items.length) return;
  if (items.length > 1 || items[0]?.type === "image" || items[0]?.type === "file") {
    void beginUpload(async () => shareActionSources(items), {
      waitUntil: action.waitUntil ?? null,
    });
    return;
  }
  const urlItem = items.find((item) => item.type === "url" && item.url);
  const textItem = items.find((item) => item.type === "text" && item.text?.trim());
  const run = async () => {
    const candidateUrl = validURL(urlItem?.url || textItem?.text || "");
    if (candidateUrl) {
      await publishShare({ kind: "link", url: candidateUrl }, { notify: true });
      return;
    }
    if (textItem?.text?.trim()) {
      await publishShare(
        { kind: "text", content: textItem.text, textType: "plain_text" },
        { notify: true },
      );
    }
  };
  const task = run();
  action.waitUntil?.(task);
}
