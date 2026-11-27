import type { FileSource } from "../api/see.ts";

export const SUPPORTED_TRANSFER_FORMATS = [
  "application/x-mygo-file-list",
  "text/uri-list",
  "image/png",
  "text/markdown",
  "text/plain",
] as const;

export interface TransferRep {
  type: string;
  data: ArrayBuffer | Uint8Array;
}

export interface TransferDropEvent {
  source?: string;
  failed?: boolean;
  items?: TransferRep[][];
}

export interface ExtractedPayload {
  paths: string[];
  images: FileSource[];
  url: string;
  markdown: string;
  plain: string;
}

const decoder = new TextDecoder();
const pad = (n: number) => String(n).padStart(2, "0");

export function screenshotName(now = new Date()): string {
  return `Screenshot-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`;
}

export function bytesFile(name: string, data: Uint8Array, mime = "image/png"): FileSource {
  return {
    name,
    size: data.byteLength,
    mime,
    retryable: true,
    bytes: data,
    async read({ offset, length }) {
      return data.subarray(offset, offset + length);
    },
  };
}

export function validURL(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    const ok =
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password;
    return ok ? parsed.href : "";
  } catch {
    return "";
  }
}

export function isServiceLink(raw: string, customDomain = ""): boolean {
  try {
    const parsed = new URL(raw);
    const own = new Set(["s.ee", "fs.to", "i.see.you"]);
    if (customDomain) own.add(customDomain);
    return own.has(parsed.hostname.toLowerCase()) && parsed.pathname !== "/";
  } catch {
    return false;
  }
}

export function decodeFileUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "file:") return "";
    if (parsed.hostname && parsed.hostname !== "localhost") return "";
    let filePath = decodeURIComponent(parsed.pathname);
    if ($metrix.platform === "windows") {
      filePath = filePath.replace(/^\/(?=[a-z]:)/i, "").replaceAll("/", "\\");
    }
    return filePath;
  } catch {
    return "";
  }
}

export function parseUriLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

/** Unified priority decoder shared by panel/notch drops and clipboard reads. */
export function extractTransferPayload(items: TransferRep[][]): ExtractedPayload {
  const out: ExtractedPayload = { paths: [], images: [], url: "", markdown: "", plain: "" };

  for (const reps of items) {
    const byType = new Map<string, Uint8Array>();
    for (const rep of reps) {
      byType.set(rep.type, rep.data instanceof Uint8Array ? rep.data : new Uint8Array(rep.data));
    }

    const fileList = byType.get("application/x-mygo-file-list");
    const uriList = byType.get("text/uri-list");
    const uriLines = [
      ...(fileList ? parseUriLines(decoder.decode(fileList)) : []),
      ...(uriList ? parseUriLines(decoder.decode(uriList)) : []),
    ];
    let matchedFile = false;
    for (const line of uriLines) {
      if (/^file:/i.test(line)) {
        const path = decodeFileUrl(line);
        if (path) {
          out.paths.push(path);
          matchedFile = true;
        }
      } else if (!out.url) {
        out.url = validURL(line);
      }
    }
    if (matchedFile) continue;

    const png = byType.get("image/png");
    if (png && png.byteLength > 0) {
      out.images.push(bytesFile(screenshotName(), png, "image/png"));
      continue;
    }

    const md = byType.get("text/markdown");
    if (md && !out.markdown) out.markdown = decoder.decode(md);
    const txt = byType.get("text/plain");
    if (txt && !out.plain) out.plain = decoder.decode(txt);
  }

  return out;
}

export async function readClipboardItems(items: MetrixClipboardItem[]): Promise<TransferRep[][]> {
  const wanted = new Set<string>(SUPPORTED_TRANSFER_FORMATS);
  return Promise.all(
    items.map(async (item) => {
      const reps: TransferRep[] = [];
      for (const type of item.types) {
        if (!wanted.has(type)) continue;
        reps.push({ type, data: await (await item.getType(type)).arrayBuffer() });
      }
      return reps;
    }),
  );
}
