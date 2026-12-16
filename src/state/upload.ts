import { clamp, sumBy, uniq } from "es-toolkit";
import {
  MAX_BATCH,
  MAX_TEXT,
  createShortUrl,
  createTextShare,
  MAX_FILES,
  SeeError,
  errorText,
  fileShareUrl,
  mimeOf,
  uploadStreaming,
  type FileItem,
  type FileSource,
} from "../api/see.ts";
import { bytesFile, screenshotName, validURL } from "../domain/payload.ts";
import { bytes, formatShare, stripProtocol, type ShareItem, type Tone } from "../domain/stats.ts";
import { cancelActiveUpload, copyText, notifyBackground, refresh } from "./account.ts";
import {
  clearToast,
  isPrivateUpload,
  requireToken,
  showToast,
  store,
  tr,
  type BatchSource,
  type UploadBatch,
  type UploadItem,
  type UploadOutcome,
} from "./store.ts";
import { cacheLocalThumb } from "./thumbs.ts";

const JOB_MS = 29 * 60 * 1000;

export const uploadActive = () => Boolean(store.batch && store.batch.phase !== "done");
export const isUploading = () => store.batch?.phase === "uploading";

export function uploadSentBytes(): number {
  if (!store.batch) return 0;
  return sumBy(store.batch.items, (item) =>
    item.status === "done" || item.status === "failed" ? item.size : item.sent,
  );
}

export function uploadProgress(): number {
  if (!store.batch?.total) return 0;
  return clamp(uploadSentBytes() / store.batch.total, 0, 1);
}

export function batchNeedsAttention(): boolean {
  const job = store.batch;
  if (!job || job.phase !== "done") return false;
  return job.outcome !== "ok" || !job.copied;
}

export function retryableUploadItems(): UploadItem[] {
  const job = store.batch;
  if (!job || job.phase !== "done") return [];
  return job.items.filter((item) => item.status !== "done" && item.retryable);
}

export function updatePanelState(next: MetrixPanelState): void {
  store.panelState = { ...store.panelState, ...next };
  if (!next.open && store.batch?.phase === "done" && !batchNeedsAttention()) {
    store.batch = null;
  }
  $metrix.invalidate();
}

export function cancelUpload(): void {
  cancelActiveUpload();
}

export function dismissBatch(): void {
  if (uploadActive()) return;
  store.batch = null;
  clearToast();
  $metrix.invalidate();
}

export function batchSummary(job: UploadBatch): {
  tone: Tone;
  icon: "checkCircle" | "alert" | "warning" | "closeCircle";
  title: string;
  detail: string;
} {
  const done = job.records.length;
  const failed = job.items.filter((item) => item.status === "failed");

  switch (job.outcome) {
    case "canceled":
      return {
        tone: "muted",
        icon: "closeCircle",
        title: tr("已取消上传", "Upload canceled"),
        detail: done ? tr(`已完成 ${done} 个文件`, `${done} uploaded`) : "",
      };
    case "timeout":
      return {
        tone: "danger",
        icon: "alert",
        title: tr("上传超时", "Upload timed out"),
        detail: job.error,
      };
    case "failed":
      return {
        tone: "danger",
        icon: "alert",
        title:
          failed.length > 1
            ? tr(`${failed.length} 项失败`, `${failed.length} items failed`)
            : tr("上传失败", "Upload failed"),
        detail: job.error || failed[0]?.error || "",
      };
    case "partial":
      return {
        tone: "warning",
        icon: "warning",
        title: tr(
          `${done} 个成功，${failed.length} 个失败`,
          `${done} uploaded, ${failed.length} failed`,
        ),
        detail: "",
      };
    default:
      return {
        tone: "success",
        icon: "checkCircle",
        title: job.copied
          ? done > 1
            ? tr(`已复制 ${done} 个链接`, `${done} links copied`)
            : tr("已上传并复制链接", "Link copied")
          : done > 1
            ? tr(`已分享 ${done} 项`, `${done} items shared`)
            : tr("已上传 1 个文件", "1 file uploaded"),
        detail: done === 1 ? (job.records[0]?.url ?? "") : "",
      };
  }
}

export async function pathFiles(paths: string[]): Promise<FileSource[]> {
  const out: FileSource[] = [];
  for (const filePath of uniq(paths)) {
    const snapshot = await $metrix.files.stat(filePath);
    if (snapshot.type === "directory") continue;
    const name = filePath.split(/[/\\]/).pop() || "file";
    out.push({
      name,
      size: snapshot.size,
      mime: mimeOf(name),
      retryable: true,
      async read(range) {
        const current = await $metrix.files.stat(filePath);
        if (
          current.identity !== snapshot.identity ||
          current.size !== snapshot.size ||
          current.mtime !== snapshot.mtime
        ) {
          throw new SeeError(tr("文件已更改，请重新选择", "File changed; select it again"));
        }
        return $metrix.files.read(filePath, range);
      },
    });
  }
  return out;
}

export function actionFiles(items: MetrixFileActionItem[]): FileSource[] {
  return items
    .filter((item) => item.type === "file" && typeof item.read === "function")
    .map((item) => ({
      name: item.name,
      size: item.size,
      mime: mimeOf(item.name),
      retryable: false,
      read: item.read!,
    }));
}

export function shareActionSources(items: MetrixShareActionItem[]): BatchSource[] {
  return items.map((item, index): BatchSource => {
    if (item.type === "url" || item.type === "text") {
      const content = item.url ?? item.text ?? "";
      const url = validURL(content);
      if (item.type === "url" && !url) throw new SeeError(tr("不支持此链接", "Unsupported URL"));
      return {
        name: url || content.trim().split(/\r?\n/, 1)[0]!.slice(0, 60) || tr("未命名", "Untitled"),
        content: url || content,
        kind: url ? "link" : "text",
        size: new TextEncoder().encode(content).length,
        mime: "text/plain",
        retryable: false,
      };
    }
    if (!item.read) throw new SeeError(tr("无法读取分享的文件", "Cannot read shared file"));
    const mime = item.mimeType || (item.name ? mimeOf(item.name) : "application/octet-stream");
    const ext = mime.startsWith("image/")
      ? mime.slice(6).replace(/[^a-z0-9]/gi, "") || "png"
      : "bin";
    const name =
      item.name ||
      (item.type === "image" ? `shared-image-${index + 1}.${ext}` : `shared-file-${index + 1}`);
    return {
      name,
      size: item.size ?? 0,
      mime,
      retryable: false,
      read: item.read,
    };
  });
}

async function runUploadJob(
  job: UploadBatch,
  access: string,
  domain: string,
  isPrivate: boolean,
  version: number,
  makeFiles: () => Promise<BatchSource[] | null>,
  previous: UploadBatch | null,
): Promise<void> {
  const { signal } = job.controller;
  let timedOut = false;
  job.timer = setTimeout(() => {
    timedOut = true;
    job.controller.abort();
  }, JOB_MS);

  try {
    signal.throwIfAborted();
    const list = await makeFiles();
    signal.throwIfAborted();
    if (version !== store.sessionVersion) return;
    if (list === null) {
      if (store.batch === job) store.batch = previous;
      return;
    }
    if (!list.length) throw new SeeError(tr("没有可上传的文件", "No files to upload"));

    const total = sumBy(list, (item) => item.size);
    if (list.length > MAX_FILES || total > MAX_BATCH) {
      throw new SeeError(
        tr("每次最多 256 个文件、共 1 GiB", "Up to 256 files and 1 GiB per batch"),
      );
    }

    job.items = list.map((source, id) => ({
      id,
      name: source.name,
      size: source.size,
      mime: source.mime,
      source,
      retryable: source.retryable,
      sent: 0,
      status: "queued",
    }));
    job.total = total;
    job.phase = "uploading";
    $metrix.invalidate();

    for (const item of job.items) {
      signal.throwIfAborted();
      if (version !== store.sessionVersion) return;
      item.status = "uploading";
      $metrix.invalidate();
      try {
        const source = item.source;
        if ("content" in source) {
          if (source.kind === "text" && source.size > MAX_TEXT)
            throw new SeeError(tr("文本超过 900 KB 上限", "Text exceeds the 900 KB limit"));
          const created =
            source.kind === "link"
              ? await createShortUrl(
                  access,
                  store.lang,
                  { targetUrl: source.content, domain },
                  signal,
                )
              : await createTextShare(
                  access,
                  store.lang,
                  {
                    title: source.name,
                    content: source.content,
                    textType: "plain_text",
                    domain: domain || undefined,
                  },
                  signal,
                );
          if (version !== store.sessionVersion) return;
          signal.throwIfAborted();
          const url = created.short_url || created.short_link || created.url;
          if (!url) throw new SeeError(tr("未返回分享链接", "No share link returned"));
          item.status = "done";
          item.url = url;
          job.records.push({
            id: source.kind + ":" + url,
            kind: source.kind,
            title: source.name,
            url,
            subtitle: stripProtocol(url),
            meta: "",
            createdAt: Date.now(),
          });
          $metrix.invalidate();
          continue;
        }
        const res = await uploadStreaming(
          access,
          store.lang,
          source,
          { isPrivate, domain: domain || undefined },
          (delta) => {
            if (version !== store.sessionVersion) return;
            item.sent = Math.min(item.size, item.sent + delta);
            $metrix.invalidate();
          },
          signal,
        );
        if (version !== store.sessionVersion) return;
        if (!res.url) throw new SeeError(tr("未返回分享链接", "No share link returned"));
        item.status = "done";
        item.url = res.url;
        const share: ShareItem = {
          id: `file:${res.file?.hash || res.file?.file_id || res.url}`,
          kind: "file",
          title: item.name,
          url: res.url,
          subtitle: stripProtocol(res.url),
          meta: bytes(item.size),
          createdAt: Date.now(),
          size: item.size,
          mime: item.mime,
          hash: res.file?.hash,
        };
        job.records.push(share);

        // Optimistically prepend so the uploaded image is rendered on the next commit and retained.
        const uploadedFile: FileItem = {
          file_id: res.file?.file_id,
          filename: res.file?.filename || item.name,
          size: res.file?.size ?? item.size,
          created_at: res.file?.created_at || Math.floor(Date.now() / 1000),
          url: res.file?.url || res.url,
          short_link: res.file?.short_link,
          page: res.file?.page,
          hash: res.file?.hash,
          mime_type: res.file?.mime_type || item.mime,
          thumb_url: res.file?.thumb_url,
        };
        store.account.files = [
          uploadedFile,
          ...store.account.files.filter((existing) => fileShareUrl(existing) !== res.url),
        ];
        void cacheLocalThumb(source, res.url);
      } catch (error) {
        if (signal.aborted) throw error;
        item.status = "failed";
        item.error = errorText(error);
      }
      $metrix.invalidate();
    }

    if (job.records.length && store.autoCopy) {
      const formatted = job.records.map((r) => formatShare(store.copyFormat, r)).join("\n");
      if (await copyText(formatted, { quiet: true })) job.copied = store.copyFormat;
    }
    signal.throwIfAborted();
    if (version !== store.sessionVersion) return;

    const failedCount = job.items.filter((i) => i.status === "failed").length;
    job.outcome =
      failedCount === 0
        ? "ok"
        : job.records.length === 0
          ? "failed"
          : ("partial" satisfies UploadOutcome);

    if (job.records.length === 1 && job.records[0]?.kind === "file") {
      store.composer = {
        kind: "done",
        url: job.records[0]!.url,
        label: tr("文件已上传", "File uploaded"),
        copied: Boolean(job.copied),
      };
    }

    const info = batchSummary(job);
    showToast(info.title, info.tone === "danger" ? "error" : "success");
    await notifyBackground(
      info.title,
      info.detail ||
        job.items
          .map((i) => i.name)
          .slice(0, 3)
          .join(", "),
    );
    void refresh();
  } catch (error) {
    if (version !== store.sessionVersion) return;
    if (timedOut) {
      job.outcome = "timeout";
      job.error = tr("上传超时", "Upload timed out");
    } else if (signal.aborted) {
      job.outcome = "canceled";
      job.error = "";
    } else {
      job.outcome = "failed";
      job.error = errorText(error);
    }
    if (job.outcome !== "canceled") {
      showToast(job.error, "error");
      await notifyBackground(tr("上传失败", "Upload failed"), job.error);
    }
  } finally {
    if (job.timer) clearTimeout(job.timer);
    if (version === store.sessionVersion) {
      job.phase = "done";
      $metrix.invalidate();
    }
  }
}

export function beginUpload(
  makeFiles: () => Promise<BatchSource[] | null>,
  options: {
    waitUntil?: ((task: Promise<unknown>) => void) | null;
    selecting?: boolean;
    isPrivate?: boolean;
  } = {},
): Promise<void> {
  if (!requireToken()) return Promise.resolve();
  if (uploadActive()) {
    showToast(tr("正在上传，请稍候", "Upload already in progress"));
    return Promise.resolve();
  }

  const previous = store.batch;
  const controller = new AbortController();
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `job-${Date.now()}`;
  const job: UploadBatch = {
    id,
    controller,
    phase: options.selecting ? "selecting" : "uploading",
    error: "",
    items: [],
    records: [],
    total: 0,
    copied: "",
    expiresAt: Date.now() + JOB_MS,
  };
  const access = store.token;
  const domain = store.customDomain;
  const isPrivate = options.isPrivate ?? isPrivateUpload();
  const version = store.sessionVersion;

  let resolveWait: (() => void) | null = null;
  const taskPromise = new Promise<void>((resolve) => {
    resolveWait = resolve;
  });

  const register = options.waitUntil === undefined ? $metrix.waitUntil : options.waitUntil;
  if (typeof register === "function") {
    try {
      register(taskPromise);
    } catch {
      // Fallback if waitUntil is unavailable outside a native hook.
    }
  }

  store.batch = job;
  $metrix.invalidate();

  const run = () =>
    runUploadJob(job, access, domain, isPrivate, version, makeFiles, previous).finally(() =>
      resolveWait?.(),
    );

  // Defer I/O off the initiating hook's short synchronous deadline when waitUntil is registered.
  if (typeof register === "function") {
    setTimeout(() => void run(), 0);
    return taskPromise;
  }
  return run();
}

export function dropFiles(paths: string[]): Promise<void> {
  store.dropHover = false;
  store.trayHover = false;
  return paths.length ? beginUpload(() => pathFiles(paths)) : Promise.resolve();
}

export function pickFiles(): Promise<void> {
  return beginUpload(
    async () => {
      const paths = await $metrix.showOpenDialog({
        title: tr("选择文件上传到 S.EE", "Choose files to share via S.EE"),
        multiple: true,
      });
      return paths?.length ? pathFiles(paths) : null;
    },
    { selecting: true },
  );
}

export function retryUpload(): Promise<void> {
  const sources = retryableUploadItems().map((item) => item.source);
  return sources.length ? beginUpload(async () => sources) : Promise.resolve();
}

let capturing = false;

export async function captureAndUpload(): Promise<void> {
  if (!requireToken()) return;
  if (capturing || uploadActive()) {
    showToast(tr("正在上传，请稍候", "Upload already in progress"));
    return;
  }
  const version = store.sessionVersion;
  capturing = true;
  let png: ArrayBuffer | null;
  try {
    png = await $metrix.system("desktop.captureRegion");
  } catch (error) {
    if (version !== store.sessionVersion) return;
    const detail = errorText(error);
    showToast(
      detail
        ? `${tr("无法截取屏幕", "Couldn't capture screen")}: ${detail}`
        : tr("无法截取屏幕", "Couldn't capture screen"),
      "error",
    );
    return;
  } finally {
    capturing = false;
  }
  if (!png || version !== store.sessionVersion || !store.token) return;
  await beginUpload(async () => [bytesFile(screenshotName(), new Uint8Array(png), "image/png")]);
}

export async function copyBatchRecords(): Promise<void> {
  const job = store.batch;
  if (!job?.records.length) return;
  const text = job.records.map((r) => formatShare(store.copyFormat, r)).join("\n");
  const ok = await copyText(text, {
    toastMessage:
      job.records.length > 1
        ? tr(`已复制 ${job.records.length} 个链接`, `${job.records.length} links copied`)
        : tr("已复制链接", "Link copied"),
  });
  if (ok) {
    job.copied = store.copyFormat;
    $metrix.invalidate();
  }
}
