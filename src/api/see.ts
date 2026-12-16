import { lookup } from "mrmime";
import { hasProtocol, joinURL, parseURL } from "ufo";
import { t, type Lang } from "../config/i18n.ts";

export const API_BASE = "https://s.ee/api/v1";
export const API_ORIGIN = "https://s.ee";
export const API_TIMEOUT_MS = 15_000;
export const TUS_CHUNK_TIMEOUT_MS = 45_000;
export const MiB = 1024 * 1024;
export const MAX_FILES = 256;
export const MAX_BATCH = 1024 * MiB;
export const MAX_TEXT = 900 * 1024;
export const DIRECT_UPLOAD_LIMIT = 4 * MiB;
export const TUS_CHUNK = MiB;

export type TextKind = "plain_text" | "source_code" | "markdown";

export interface Usage {
  api_count_day: number;
  api_count_day_limit: number;
  api_count_month?: number;
  api_count_month_limit?: number;
  link_count_day: number;
  link_count_day_limit?: number;
  link_count_month?: number;
  link_count_month_limit?: number;
  text_count_day: number;
  text_count_day_limit?: number;
  text_count_month?: number;
  text_count_month_limit?: number;
  upload_count_day: number;
  upload_count_day_limit?: number;
  upload_count_month?: number;
  upload_count_month_limit?: number;
  storage_usage_mb: number | string;
  storage_usage_limit_mb: number | string;
  file_count: number;
}

export interface LinkItem {
  created_at: number;
  domain: string;
  short_url: string;
  slug: string;
  target_url: string;
  title?: string;
  visit_count: number;
}

export interface TextItem {
  id: number;
  content_preview: string;
  created_at: number;
  domain: string;
  is_expired: boolean;
  short_url: string;
  slug: string;
  text_type: TextKind;
  title: string;
}

export interface FileItem {
  file_id?: number;
  filename: string;
  size: number;
  created_at: number;
  url: string;
  short_link?: string;
  page?: string;
  hash?: string;
  mime_type?: string;
  thumb_url?: string;
}

export interface CreatedShare {
  short_url?: string;
  short_link?: string;
  url?: string;
  slug?: string;
}

export interface FileSource {
  name: string;
  size: number;
  mime: string;
  retryable: boolean;
  read(range: { offset: number; length: number }): Promise<Uint8Array>;
  bytes?: Uint8Array;
}

interface UploadSession {
  upload_id: string;
  upload_url: string;
  existing_file?: FileItem;
}

export class SeeError extends Error {
  readonly code: number;
  constructor(message: string, code = 0) {
    super(message);
    this.code = code;
  }
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function redact(message: string, secret: string): string {
  return (secret ? message.split(secret).join("•••") : message).slice(0, 200);
}

export function normalizeDomain(raw: unknown): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return "";
  const parsed = parseURL(hasProtocol(trimmed) ? trimmed : `https://${trimmed}`);
  return (parsed.host ?? "").replace(/:\d+$/, "").toLowerCase();
}

export function mimeOf(name: string): string {
  return lookup(name) || "application/octet-stream";
}

export function fileShareUrl(file?: FileItem, shortLink?: string): string {
  const mime = file?.mime_type || (file?.filename ? mimeOf(file.filename) : "");
  if (mime.startsWith("image/") && file?.url) return file.url;
  return shortLink || file?.short_link || file?.url || file?.page || "";
}

export function readToken(): string {
  try {
    return $metrix.secret("token").trim();
  } catch {
    return "";
  }
}

export function listOf<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  const items = (data as { items?: unknown } | null)?.items;
  return Array.isArray(items) ? (items as T[]) : [];
}

export function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = API_TIMEOUT_MS,
  lang: Lang = "en",
): Promise<Response> {
  init.signal?.throwIfAborted();
  const timeoutController = new AbortController();
  let timedOut = false;
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutController.signal])
    : timeoutController.signal;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal });
    // Apply the same deadline to body reads so stalled streams cannot lock refresh or uploads.
    const body = await response.arrayBuffer();
    return new Response(body.byteLength ? body : null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (error) {
    if (timedOut && !init.signal?.aborted) {
      throw new SeeError(t(lang, "请求超时，请稍后重试", "Request timed out; try again"), 408);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function resolveTusUploadUrl(raw: string, lang: Lang): string {
  const candidate = hasProtocol(raw) ? raw : joinURL(API_ORIGIN, raw);
  try {
    const parsed = new URL(candidate);
    if (parsed.origin !== API_ORIGIN || parsed.username || parsed.password) {
      throw new Error("cross-origin");
    }
    return parsed.href;
  } catch {
    throw new SeeError(t(lang, "上传地址无效", "Invalid upload URL"));
  }
}

export async function api<T>(
  token: string,
  lang: Lang,
  path: string,
  init: RequestInit = {},
  timeoutMs = API_TIMEOUT_MS,
): Promise<T> {
  if (!token) throw new SeeError(t(lang, "缺少 API 令牌", "Missing API token"));
  const headers = new Headers(init.headers);
  headers.set("Authorization", token);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetchWithTimeout(API_BASE + path, { ...init, headers }, timeoutMs, lang);
  if (res.status === 401 || res.status === 403) {
    throw new SeeError(
      t(lang, "令牌无效或已过期，请在设置中更新", "Token invalid or expired; update in settings"),
      res.status,
    );
  }
  const body = (await res.json().catch(() => null)) as {
    code?: number | string;
    data?: T;
    message?: string;
    error?: string;
    success?: boolean;
  } | null;

  const code = Number(body?.code);
  const failed =
    !res.ok ||
    !body ||
    body.success === false ||
    (Number.isFinite(code) && code !== 0 && code !== 200);
  if (failed) {
    const detail = redact(
      body?.message || body?.error || `${res.status} ${res.statusText}` || "S.EE error",
      token,
    );
    throw new SeeError(detail, Number.isFinite(code) ? code : res.status);
  }
  return (body.data ?? body) as T;
}

export async function getApi<T>(
  token: string,
  lang: Lang,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  try {
    return await api<T>(token, lang, path, init);
  } catch (error) {
    if (error instanceof SeeError && error.code === 429) {
      await waitWithSignal(900, init.signal ?? undefined);
      return api<T>(token, lang, path, init);
    }
    throw error;
  }
}

export function createShortUrl(
  token: string,
  lang: Lang,
  params: { targetUrl: string; domain?: string },
  signal?: AbortSignal,
): Promise<CreatedShare> {
  return api<CreatedShare>(token, lang, "/shorten", {
    method: "POST",
    signal,
    body: JSON.stringify({
      target_url: params.targetUrl,
      domain: params.domain || "s.ee",
    }),
  });
}

export function createTextShare(
  token: string,
  lang: Lang,
  params: { title: string; content: string; textType: TextKind; domain?: string },
  signal?: AbortSignal,
): Promise<CreatedShare> {
  return api<CreatedShare>(token, lang, "/text", {
    method: "POST",
    signal,
    body: JSON.stringify({
      title: params.title,
      content: params.content,
      text_type: params.textType,
      ...(params.domain ? { domain: params.domain } : {}),
    }),
  });
}

export async function deleteShortUrl(
  token: string,
  lang: Lang,
  domain: string,
  slug: string,
  signal?: AbortSignal,
): Promise<void> {
  await api(token, lang, "/shorten", {
    method: "DELETE",
    signal,
    body: JSON.stringify({ domain, slug }),
  });
}

export async function deleteTextShare(
  token: string,
  lang: Lang,
  domain: string,
  slug: string,
  signal?: AbortSignal,
): Promise<void> {
  await api(token, lang, "/text", {
    method: "DELETE",
    signal,
    body: JSON.stringify({ domain, slug }),
  });
}

export async function deleteFile(
  token: string,
  lang: Lang,
  hash: string,
  signal?: AbortSignal,
): Promise<void> {
  await api(token, lang, `/file/delete/${encodeURIComponent(hash)}`, { method: "GET", signal });
}

/** Reads `[offset, offset + length)` from a FileSource in <= 1 MiB host slices. */
export async function readSlice(
  source: FileSource,
  offset: number,
  length: number,
  signal?: AbortSignal,
  lang: Lang = "en",
): Promise<Uint8Array> {
  if (source.bytes) return source.bytes.subarray(offset, offset + length);
  if (length <= TUS_CHUNK) {
    signal?.throwIfAborted();
    const chunk = await source.read({ offset, length });
    if (chunk.byteLength === 0 && length > 0) {
      throw new SeeError(t(lang, "读取文件时内容已变化", "File changed while reading"));
    }
    return chunk;
  }
  const out = new Uint8Array(length);
  let copied = 0;
  while (copied < length) {
    signal?.throwIfAborted();
    const chunk = await source.read({
      offset: offset + copied,
      length: Math.min(TUS_CHUNK, length - copied),
    });
    if (chunk.byteLength === 0) break;
    out.set(chunk, copied);
    copied += chunk.byteLength;
  }
  return copied === length ? out : out.subarray(0, copied);
}

/** Uploads <= 4 MiB directly via multipart, and larger files in 1 MiB streaming TUS chunks. */
export async function uploadStreaming(
  token: string,
  lang: Lang,
  source: FileSource,
  options: { isPrivate: boolean; domain?: string; forceTus?: boolean },
  onBytes: (sentDelta: number) => void,
  signal: AbortSignal,
): Promise<{ url: string; file?: FileItem }> {
  if (!source.size) throw new SeeError(t(lang, "文件为空", "File is empty"));

  if (!options.forceTus && source.size <= DIRECT_UPLOAD_LIMIT) {
    const bytes = await readSlice(source, 0, source.size, signal, lang);
    signal.throwIfAborted();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const form = new FormData();
    form.append("file", new Blob([copy], { type: source.mime }), source.name);
    form.append("is_private", options.isPrivate ? "1" : "0");
    if (options.domain) form.append("domain", options.domain);
    const uploaded = await api<FileItem>(
      token,
      lang,
      "/file/upload",
      {
        method: "POST",
        body: form,
        signal,
      },
      TUS_CHUNK_TIMEOUT_MS,
    );
    onBytes(source.size);
    return { url: fileShareUrl(uploaded), file: uploaded };
  }

  const session = await api<UploadSession>(token, lang, "/file/large-file/create", {
    method: "POST",
    signal,
    body: JSON.stringify({
      file_name: source.name,
      file_size: source.size,
      mime_type: source.mime,
      is_private: options.isPrivate ? 1 : 0,
      ...(options.domain ? { domain: options.domain } : {}),
    }),
  });
  if (session.existing_file) {
    onBytes(source.size);
    return { url: fileShareUrl(session.existing_file), file: session.existing_file };
  }

  const uploadUrl = resolveTusUploadUrl(session.upload_url, lang);

  try {
    let offset = 0;
    while (offset < source.size) {
      if (signal.aborted) throw new SeeError(t(lang, "已取消上传", "Upload canceled"));
      const chunk = await readSlice(
        source,
        offset,
        Math.min(TUS_CHUNK, source.size - offset),
        signal,
        lang,
      );
      if (!chunk.byteLength) throw new SeeError(t(lang, "文件读取中断", "File read interrupted"));
      const body = new Uint8Array(chunk.byteLength);
      body.set(chunk);
      const res = await fetchWithTimeout(
        uploadUrl,
        {
          method: "PATCH",
          headers: {
            Authorization: token,
            "Tus-Resumable": "1.0.0",
            "Upload-Offset": String(offset),
            "Content-Type": "application/offset+octet-stream",
          },
          body,
          signal,
        },
        TUS_CHUNK_TIMEOUT_MS,
        lang,
      );
      if (!res.ok) {
        throw new SeeError(`${t(lang, "上传失败", "Upload failed")} (${res.status})`, res.status);
      }
      offset += chunk.byteLength;
      onBytes(chunk.byteLength);
    }
    const done = await api<{ file?: FileItem; short_link?: string }>(
      token,
      lang,
      "/file/large-file/complete",
      { method: "POST", body: JSON.stringify({ upload_id: session.upload_id }), signal },
    );
    return { url: fileShareUrl(done.file, done.short_link), file: done.file };
  } catch (error) {
    void fetchWithTimeout(
      uploadUrl,
      {
        method: "DELETE",
        headers: { Authorization: token, "Tus-Resumable": "1.0.0" },
      },
      API_TIMEOUT_MS,
      lang,
    ).catch(() => undefined);
    throw error;
  }
}
