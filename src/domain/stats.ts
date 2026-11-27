import { clamp, escape, maxBy, orderBy, sumBy } from "es-toolkit";
import prettyBytes from "pretty-bytes";
import { withoutProtocol } from "ufo";
import {
  fileShareUrl,
  mimeOf,
  type FileItem,
  type LinkItem,
  type TextItem,
  type TextKind,
  type Usage,
} from "../api/see.ts";
import { t, type Lang } from "../config/i18n.ts";

export type Tone = "success" | "warning" | "danger" | "accent" | "muted";
export type RangeKind = "today" | "month";
export type ListTab = "recent" | "top";
export type CopyFormat = "url" | "markdown" | "html";
export type ShareKind = "link" | "text" | "file";

export const RANGES: RangeKind[] = ["today", "month"];
export const LIST_TABS: ListTab[] = ["recent", "top"];
export const COPY_FORMATS: CopyFormat[] = ["url", "markdown", "html"];

export interface ShareItem {
  id: string;
  kind: ShareKind;
  title: string;
  url: string;
  subtitle: string;
  meta: string;
  createdAt: number;
  visits?: number;
  size?: number;
  mime?: string;
  textType?: TextKind;
  domain?: string;
  slug?: string;
  hash?: string;
}

export interface MetricCell {
  key: string;
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
}

export interface QuotaAlert {
  text: string;
  tone: "warning" | "danger";
}

export function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function stamp(value: unknown): number {
  const n = num(value);
  return n > 0 && n < 1e12 ? n * 1000 : n;
}

export function bytes(value: unknown): string {
  return prettyBytes(Math.max(0, num(value)));
}

export function formatStorageMb(mb: number): string {
  const safe = Math.max(0, mb);
  if (safe < 0.05) return "0 MB";
  return prettyBytes(safe * 1024 * 1024, {
    binary: true,
    maximumFractionDigits: safe >= 100 ? 1 : 2,
  }).replace("iB", "B");
}

export function compactCount(value: number): string {
  const n = Math.round(num(value));
  const abs = Math.abs(n);
  const short = (x: number) =>
    Math.abs(x) >= 100
      ? String(Math.floor(x))
      : (Math.floor(x * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (abs < 1e4) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (abs < 1e6) return `${short(n / 1e3)}k`;
  if (abs < 1e9) return `${short(n / 1e6)}M`;
  return `${short(n / 1e9)}B`;
}

export function ago(ts: number, lang: Lang): string {
  if (!ts) return t(lang, "从未", "never");
  const seconds = Math.round((ts - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return t(lang, "刚刚", "just now");
  const later = seconds > 0;
  const [value, zh, en] =
    abs < 3600
      ? [Math.round(abs / 60), "分钟", "min"]
      : abs < 86_400
        ? [Math.round(abs / 3600), "小时", "hr"]
        : (() => {
            const d = Math.round(abs / 86_400);
            return [d, "天", d === 1 ? "day" : "days"] as const;
          })();
  return lang === "zh"
    ? `${value} ${zh}${later ? "后" : "前"}`
    : `${value} ${en} ${later ? "from now" : "ago"}`;
}

export function stripProtocol(url: string): string {
  return withoutProtocol(url);
}

export function formatShare(
  format: CopyFormat,
  share: Pick<ShareItem, "title" | "url" | "mime" | "kind">,
): string {
  if (format === "url") return share.url;
  const isImage =
    share.kind === "file" &&
    Boolean(
      share.mime?.startsWith("image/") ||
      /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i.test(share.title || share.url),
    );
  const label = (share.title || share.url).replace(/[\r\n]+/g, " ");
  if (format === "markdown") {
    const escaped = label.replace(/[\\[\]]/g, (c) => `\\${c}`);
    return `${isImage ? "!" : ""}[${escaped}](<${share.url}>)`;
  }
  return isImage
    ? `<img src="${escape(share.url)}" alt="${escape(label)}">`
    : `<a href="${escape(share.url)}">${escape(label)}</a>`;
}

export function shareTotal(usage: Usage | null, activeRange: RangeKind): number {
  if (!usage) return 0;
  return activeRange === "month"
    ? num(usage.link_count_month) + num(usage.text_count_month) + num(usage.upload_count_month)
    : num(usage.link_count_day) + num(usage.text_count_day) + num(usage.upload_count_day);
}

export function totalLinkVisits(links: LinkItem[]): number {
  return sumBy(links, (item) => num(item.visit_count));
}

export function storageStats(usage: Usage | null) {
  const usedMb = Math.max(0, num(usage?.storage_usage_mb));
  const rawLimit = usage ? Number(usage.storage_usage_limit_mb) : 0;
  const unlimited = Number.isFinite(rawLimit) && rawLimit < 0;
  const limitMb = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 0;
  const ratio = limitMb > 0 ? clamp(usedMb / limitMb, 0, 1) : 0;
  return { usedMb, limitMb, unlimited, ratio };
}

export function buildQuotaAlert(usage: Usage | null, lang: Lang): QuotaAlert | null {
  if (!usage) return null;
  const candidates = [
    {
      name: t(lang, "今日 API", "Daily API"),
      used: num(usage.api_count_day),
      limit: usage.api_count_day_limit,
    },
    {
      name: t(lang, "本月 API", "Monthly API"),
      used: num(usage.api_count_month),
      limit: usage.api_count_month_limit,
    },
    {
      name: t(lang, "今日短链", "Daily links"),
      used: num(usage.link_count_day),
      limit: usage.link_count_day_limit,
    },
    {
      name: t(lang, "今日上传", "Daily uploads"),
      used: num(usage.upload_count_day),
      limit: usage.upload_count_day_limit,
    },
    {
      name: t(lang, "今日文本", "Daily texts"),
      used: num(usage.text_count_day),
      limit: usage.text_count_day_limit,
    },
  ]
    .filter((item): item is { name: string; used: number; limit: number } =>
      Boolean(item.limit && item.limit > 0),
    )
    .map((item) => ({ ...item, ratio: item.used / item.limit }))
    .filter((item) => item.ratio >= 0.75);

  const worst = maxBy(candidates, (item) => item.ratio);
  if (!worst) return null;
  const pct = Math.min(100, Math.round(worst.ratio * 100));
  return {
    text: t(
      lang,
      `${worst.name}配额已用 ${pct}%（${compactCount(worst.used)} / ${compactCount(worst.limit)}）`,
      `${worst.name} quota at ${pct}% (${compactCount(worst.used)} / ${compactCount(worst.limit)})`,
    ),
    tone: worst.ratio >= 0.9 ? "danger" : "warning",
  };
}

export function buildMetrics(
  usage: Usage | null,
  links: LinkItem[],
  activeRange: RangeKind,
  lang: Lang,
): MetricCell[] {
  if (!usage) return [];
  const isMonth = activeRange === "month";
  const l = num(isMonth ? usage.link_count_month : usage.link_count_day);
  const f = num(isMonth ? usage.upload_count_month : usage.upload_count_day);
  const tx = num(isMonth ? usage.text_count_month : usage.text_count_day);
  const storage = storageStats(usage);
  const fileTotal = num(usage.file_count);
  return [
    {
      key: "shares",
      label: isMonth ? t(lang, "本月分享", "Monthly shares") : t(lang, "今日分享", "Shares today"),
      value: compactCount(l + f + tx),
      sub: t(lang, `${l}链·${f}档·${tx}文`, `${l}L · ${f}F · ${tx}T`),
    },
    {
      key: "visits",
      label: t(lang, "短链访问", "Link visits"),
      value: compactCount(totalLinkVisits(links)),
      sub: t(lang, `最近 ${links.length} 条`, `Last ${links.length} links`),
    },
    {
      key: "storage",
      label: t(lang, "存储", "Storage"),
      value: formatStorageMb(storage.usedMb),
      sub:
        !storage.unlimited && storage.limitMb
          ? `/ ${formatStorageMb(storage.limitMb)}`
          : t(lang, `${compactCount(fileTotal)} 个文件`, `${compactCount(fileTotal)} files`),
      tone: storage.ratio >= 0.9 ? "danger" : storage.ratio >= 0.8 ? "warning" : undefined,
    },
  ];
}

export function mergeRecentShares(
  links: LinkItem[],
  texts: TextItem[],
  files: FileItem[],
  lang: Lang,
): ShareItem[] {
  const items: ShareItem[] = [
    ...links.map((link): ShareItem => ({
      id: `link:${link.domain || "s.ee"}/${link.slug || link.short_url}`,
      kind: "link",
      title: link.title || link.target_url || link.short_url,
      url: link.short_url,
      subtitle: stripProtocol(link.short_url),
      meta: t(
        lang,
        `${compactCount(num(link.visit_count))} 次访问`,
        `${compactCount(num(link.visit_count))} visits`,
      ),
      createdAt: stamp(link.created_at),
      visits: num(link.visit_count),
      domain: link.domain || "s.ee",
      slug: link.slug,
    })),
    ...texts.map((text): ShareItem => ({
      id: `text:${text.domain || "fs.to"}/${text.slug || text.id}`,
      kind: "text",
      title: text.title || text.content_preview || text.short_url,
      url: text.short_url,
      subtitle: stripProtocol(text.short_url),
      meta: text.is_expired
        ? t(lang, "已过期", "Expired")
        : text.text_type === "markdown"
          ? "Markdown"
          : text.text_type === "source_code"
            ? t(lang, "代码", "Code")
            : t(lang, "文本", "Text"),
      createdAt: stamp(text.created_at),
      textType: text.text_type,
      domain: text.domain || "fs.to",
      slug: text.slug,
    })),
    ...files.map((item): ShareItem => {
      const mime = item.mime_type || mimeOf(item.filename);
      const url = fileShareUrl(item);
      return {
        id: `file:${item.hash || item.file_id || url}`,
        kind: "file",
        title: item.filename,
        url,
        subtitle: stripProtocol(url),
        meta: bytes(item.size),
        createdAt: stamp(item.created_at),
        size: num(item.size),
        mime,
        hash: item.hash,
      };
    }),
  ];
  return orderBy(items, [(item) => item.createdAt], ["desc"]);
}

export function rankTopLinks(links: LinkItem[], limit = 10): ShareItem[] {
  return orderBy(links, [(item) => num(item.visit_count)], ["desc"])
    .slice(0, limit)
    .map((link) => ({
      id: `top:${link.domain || "s.ee"}/${link.slug || link.short_url}`,
      kind: "link",
      title: link.slug ? `/${link.slug}` : stripProtocol(link.short_url),
      url: link.short_url,
      subtitle: link.title || link.target_url,
      meta: compactCount(num(link.visit_count)),
      createdAt: stamp(link.created_at),
      visits: num(link.visit_count),
      domain: link.domain || "s.ee",
      slug: link.slug,
    }));
}

export function buildDailyActivity(
  links: LinkItem[],
  texts: TextItem[],
  files: FileItem[],
  days = 14,
  now = Date.now(),
): { buckets: Date[]; counts: number[]; total: number } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const buckets: Date[] = [];
  const index = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    buckets.push(day);
    index.set(dayKey(day), i);
  }
  const counts = Array.from<number>({ length: days }).fill(0);
  let total = 0;
  for (const item of [...links, ...texts, ...files]) {
    const ts = stamp(item.created_at);
    if (!ts) continue;
    const idx = index.get(dayKey(new Date(ts)));
    if (idx !== undefined) {
      counts[idx] = (counts[idx] ?? 0) + 1;
      total++;
    }
  }
  return { buckets, counts, total };
}

export function canDeleteShare(share: ShareItem): boolean {
  return share.kind === "file" ? Boolean(share.hash) : Boolean(share.domain && share.slug);
}
