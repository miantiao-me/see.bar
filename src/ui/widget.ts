import { clamp, orderBy } from "es-toolkit";
import { SEE_SVG, brandFill } from "../config/theme.ts";
import {
  buildDailyActivity,
  compactCount,
  formatStorageMb,
  num,
  shareTotal,
  storageStats,
  stripProtocol,
  totalLinkVisits,
} from "../domain/stats.ts";
import { isRefreshing, store, tr } from "../state/store.ts";
import { h, type VNode } from "./primitives.ts";

export type Family = "small" | "medium" | "large";

const wText = (text: string, props: Record<string, unknown> = {}) =>
  h("Text", { text, maxLines: 1, ...props });

function wHeader(title: string, trailing: VNode | null, color: string): VNode {
  return h(
    "Row",
    { gap: 6, alignItems: "center" },
    h("Icon", { svg: SEE_SVG, size: 14, color }),
    wText(title, { fontSize: 13, fontWeight: 600 }),
    h("Spacer"),
    trailing,
  );
}

function wNote(header: VNode, message: string, detail?: string): VNode {
  return h(
    "Column",
    { gap: 6 },
    header,
    h("Spacer"),
    wText(message, { fontSize: 13, fontWeight: 600, maxLines: 2 }),
    detail ? wText(detail, { fontSize: 11, color: "secondary", maxLines: 3 }) : null,
    h("Spacer"),
  );
}

function wBar(label: string, value: string, fraction: number, color: string): VNode {
  return h(
    "Column",
    { gap: 4 },
    h(
      "Row",
      { gap: 6 },
      h("Column", { width: 194 }, wText(label, { fontSize: 12 })),
      h("Spacer"),
      wText(value, { fontSize: 12, fontWeight: 600 }),
    ),
    h("Progress", { value: clamp(fraction, 0, 1), color, label }),
  );
}

function wChart(points: number[], color: string, height?: number): VNode | null {
  if (points.length < 2) return null;
  const hasValue = points.some((v) => v > 0);
  return h("Chart", {
    type: "bar",
    label: tr("近 14 天分享趋势", "14-day share trend"),
    ...(height ? { height } : {}),
    series: [{ color: hasValue ? color : "secondary", points }],
  });
}

function buildWidget(family: Family): VNode {
  const accent = brandFill();
  const header = wHeader(
    store.customDomain || "S.EE",
    family === "small"
      ? null
      : wText(tr("短链与分享", "Links & shares"), { fontSize: 11, color: "secondary" }),
    accent,
  );

  if (!store.token) {
    return wNote(
      header,
      tr("尚未连接", "Not connected"),
      tr("在看板设置中填写 API 令牌", "Add an API token in settings"),
    );
  }

  const { usage, links, texts, files, updatedAt, error, listErrors } = store.account;
  if (!usage && !links.length && !texts.length && !files.length) {
    return wNote(
      header,
      error || listErrors.links
        ? tr("读取失败，请刷新", "Refresh to retry")
        : isRefreshing() || !updatedAt
          ? tr("正在读取…", "Loading…")
          : tr("还没有分享记录", "No shares yet"),
    );
  }

  const visits = totalLinkVisits(links);
  const today = shareTotal(usage, "today");
  const ranked = orderBy(links, [(item) => num(item.visit_count)], ["desc"]);
  const activity = buildDailyActivity(links, texts, files, 14);
  const storage = storageStats(usage);
  const linkName = (item: (typeof links)[number]) => item.slug || stripProtocol(item.short_url);

  const total = usage ? compactCount(today) : "—";
  const views = listErrors.links ? "—" : compactCount(visits);
  const summary = tr(
    `最近 ${links.length} 条短链访问 ${views}`,
    `${views} visits · last ${links.length} links`,
  );
  const caption = tr("今日分享", "Shares today");
  const trend = Object.values(listErrors).some(Boolean) ? null : activity.counts;
  const large = family === "large";
  if (family === "small") {
    return h(
      "Column",
      { gap: 4 },
      header,
      h("Spacer"),
      wText(caption, { fontSize: 11, color: "secondary" }),
      wText(total, { fontSize: 27, fontWeight: 650 }),
      trend ? wChart(trend, accent, 26) : null,
      wText(summary, { fontSize: 11, color: "secondary", maxLines: 2 }),
    );
  }
  const max = Math.max(1, num(ranked[0]?.visit_count));
  return h(
    "Column",
    { gap: large ? 10 : 6 },
    header,
    h(
      "Row",
      { gap: 10, alignItems: "center" },
      h(
        "Column",
        { width: 110, gap: 2 },
        wText(caption, { fontSize: 11, color: "secondary" }),
        wText(total, { fontSize: large ? 28 : 22, fontWeight: 650 }),
      ),
      trend ? wChart(trend, accent, large ? 62 : 40) : null,
    ),
    wText(summary, { fontSize: 12, fontWeight: 600 }),
    ...(!listErrors.links
      ? ranked
          .slice(0, large ? 4 : 2)
          .map((item) =>
            large
              ? wBar(
                  linkName(item),
                  compactCount(num(item.visit_count)),
                  num(item.visit_count) / max,
                  accent,
                )
              : h(
                  "Row",
                  { gap: 8 },
                  h("Column", { width: 192 }, wText(linkName(item), { fontSize: 11 })),
                  h("Spacer"),
                  wText(compactCount(num(item.visit_count)), { fontSize: 11, fontWeight: 600 }),
                ),
          )
      : []),
    h("Spacer"),
    large && usage
      ? wText(
          tr(
            `存储 ${formatStorageMb(storage.usedMb)}${!storage.unlimited && storage.limitMb ? ` / ${formatStorageMb(storage.limitMb)}` : ""} · ${compactCount(num(usage.file_count))} 个文件`,
            `Storage ${formatStorageMb(storage.usedMb)}${!storage.unlimited && storage.limitMb ? ` / ${formatStorageMb(storage.limitMb)}` : ""} · ${compactCount(num(usage.file_count))} files`,
          ),
          { fontSize: 11, color: "secondary" },
        )
      : null,
  );
}

export function widgetView(): Record<Family, VNode> {
  return {
    small: buildWidget($metrix.platform === "windows" ? "medium" : "small"),
    medium: buildWidget($metrix.platform === "windows" ? "small" : "medium"),
    large: buildWidget("large"),
  };
}
