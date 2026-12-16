import { MiB, fileShareUrl, mimeOf, type FileSource } from "../api/see.ts";
import { mergeRecentShares, num, type ShareItem } from "../domain/stats.ts";
import { store } from "./store.ts";

const THUMB_MAX = 8;
const THUMB_BYTES = 8 * MiB;
const THUMB_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);
const THUMB_ORIGINS = new Set([
  "https://s.ee",
  "https://files.seeusercontent.com",
  "https://i.see.you",
  "https://s2.loli.net",
]);

export const thumbs = new Map<string, string | null>();
let enriching = false;
let enrichTimer: ReturnType<typeof setTimeout> | null = null;
let generation = 0;

// Scoped per-render tracking closed inside renderWithThumbs(); never mutated externally.
let renderContext: { allowed: Set<string>; emitted: Set<string> } | null = null;

function allowedThumbUrl(raw?: string): string {
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return THUMB_ORIGINS.has(parsed.origin) ? parsed.href : "";
  } catch {
    return "";
  }
}

function storeThumb(url: string, src: string | null): void {
  if (thumbs.has(url)) thumbs.delete(url);
  thumbs.set(url, src);
  let retained = 0;
  for (const value of thumbs.values()) {
    if (typeof value === "string") retained++;
  }
  if (retained > THUMB_MAX) {
    for (const [key, value] of thumbs.entries()) {
      if (typeof value === "string") {
        thumbs.delete(key);
        if (--retained <= THUMB_MAX) break;
      }
    }
  }
}

/** Exact set of image URLs eligible for thumbnail rendering in the current UI state. */
export function visibleThumbUrls(): Set<string> {
  const urls = new Set<string>();
  if (!store.token || !store.support.image) return urls;
  const shares = mergeRecentShares(
    store.account.links,
    store.account.texts,
    store.account.files,
    store.lang,
  );
  const collect = (list: ShareItem[]) => {
    for (const share of list) {
      if (share.kind !== "file" || !share.url) continue;
      if (!THUMB_TYPES.has(share.mime || mimeOf(share.title))) continue;
      urls.add(share.url);
      if (urls.size >= THUMB_MAX) return;
    }
  };
  if (store.listTab === "recent") collect(shares.slice(0, 25));
  if (
    $metrix.platform !== "linux" &&
    $metrix.outputs?.()?.notch === "expanded" &&
    urls.size < THUMB_MAX
  ) {
    collect(shares.slice(0, 3));
  }
  return urls;
}

/** Wraps a full render pass so unreferenced `metrix-image://` handles are pruned before host eviction. */
export function renderWithThumbs<T>(build: () => T): T {
  const ctx = { allowed: visibleThumbUrls(), emitted: new Set<string>() };
  renderContext = ctx;
  try {
    return build();
  } finally {
    renderContext = null;
    for (const [url, value] of thumbs.entries()) {
      if (typeof value === "string" && !ctx.emitted.has(url)) thumbs.delete(url);
    }
  }
}

/** Resolves a cached thumbnail handle if allowed in the current render pass and records its usage. */
export function takeThumb(shareUrl: string): string | null {
  const src = thumbs.get(shareUrl);
  if (typeof src !== "string") return null;
  if (renderContext && !renderContext.allowed.has(shareUrl)) return null;
  renderContext?.emitted.add(shareUrl);
  return src;
}

export function resetThumbs(): void {
  generation++;
  if (enrichTimer) {
    clearTimeout(enrichTimer);
    enrichTimer = null;
  }
  enriching = false;
  thumbs.clear();
}

export function dropThumb(url: string): void {
  thumbs.delete(url);
}

export function scheduleThumbEnrich(): void {
  if (enriching || !store.support.image || !$metrix.image?.load) return;
  if (!visibleThumbUrls().size) return;
  enriching = true;
  enrichTimer = setTimeout(() => {
    enrichTimer = null;
    void enrichRemoteThumbnails();
  }, 0);
}

export async function enrichRemoteThumbnails(): Promise<void> {
  const gen = generation;
  try {
    if (!store.support.image || !$metrix.image?.load) return;
    const byUrl = new Map<string, string>();
    for (const item of store.account.files) {
      const mime = item.mime_type || mimeOf(item.filename);
      if (!THUMB_TYPES.has(mime)) continue;
      const shareUrl = fileShareUrl(item);
      const src =
        allowedThumbUrl(item.thumb_url) ||
        (num(item.size) <= THUMB_BYTES ? allowedThumbUrl(item.url) : "");
      if (shareUrl && src && !byUrl.has(shareUrl)) byUrl.set(shareUrl, src);
    }

    for (const shareUrl of visibleThumbUrls()) {
      if (gen !== generation) return;
      if (thumbs.has(shareUrl)) continue;
      const src = byUrl.get(shareUrl);
      if (!src) continue;
      try {
        const loaded = await $metrix.image.load(src);
        if (gen !== generation || !visibleThumbUrls().has(shareUrl)) continue;
        storeThumb(shareUrl, loaded.src);
        $metrix.invalidate();
      } catch {
        if (gen !== generation) return;
        storeThumb(shareUrl, null);
      }
    }
  } finally {
    enriching = false;
  }
}

export async function cacheLocalThumb(source: FileSource, shareUrl: string): Promise<void> {
  const gen = generation;
  if (!store.support.image || !$metrix.image?.load) return;
  if (!THUMB_TYPES.has(source.mime) || !source.size || source.size > THUMB_BYTES) return;
  if (!visibleThumbUrls().has(shareUrl)) return;
  try {
    const data = source.bytes ?? (await source.read({ offset: 0, length: source.size }));
    if (gen !== generation || data.byteLength > THUMB_BYTES || !visibleThumbUrls().has(shareUrl)) {
      return;
    }
    const loaded = await $metrix.image.load(data);
    if (gen !== generation || !visibleThumbUrls().has(shareUrl)) return;
    storeThumb(shareUrl, loaded.src);
    $metrix.invalidate();
  } catch {
    // Thumbnails are progressive enhancement.
  }
}
