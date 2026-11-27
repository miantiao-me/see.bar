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
      wText(label, { fontSize: 12 }),
      h("Spacer"),
      wText(value, { fontSize: 12, fontWeight: 600 }),
    ),
    h("Progress", { value: clamp(fraction, 0, 1), color }),
  );
}

function wChart(points: number[], color: string, height?: number): VNode | null {
  if (points.length < 2) return null;
  const hasValue = points.some((v) => v > 0);
  return h("Chart", {
    type: "bar",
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

  const { usage, links, texts, files, updatedAt } = store.account;
  if (!usage && !links.length) {
    return wNote(
      header,
      isRefreshing() || !updatedAt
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

  if (family === "small" && $metrix.platform === "windows") {
    return h(
      "Column",
      { gap: 6 },
      header,
      h(
        "Row",
        { gap: 10, alignItems: "center" },
        h(
          "Column",
          { gap: 2, width: 108 },
          wText(compactCount(visits), { fontSize: 26, fontWeight: 700 }),
          wText(tr(`今日 ${today} 次分享`, `${today} shares today`), {
            fontSize: 11,
            color: "secondary",
          }),
        ),
        wChart(activity.counts, accent),
      ),
    );
  }

  if (family === "small") {
    return h(
      "Column",
      { gap: 4 },
      header,
      h("Spacer"),
      wText(compactCount(visits), { fontSize: 28, fontWeight: 700 }),
      wText(tr(`最近 ${links.length} 条短链累计访问`, `Visits, last ${links.length} links`), {
        fontSize: 11,
        color: "secondary",
        maxLines: 2,
      }),
      ranked[0]
        ? wText(`${tr("热门", "Top")} · ${linkName(ranked[0])}`, {
            fontSize: 11,
            color: "secondary",
          })
        : wText(tr(`今日分享 ${today} 次`, `${today} shares today`), {
            fontSize: 11,
            color: "secondary",
          }),
    );
  }

  const max = Math.max(1, num(ranked[0]?.visit_count));
  const count = family === "large" ? 5 : 3;
  return h(
    "Column",
    { gap: family === "large" ? 8 : 5 },
    header,
    h(
      "Row",
      { gap: 8, alignItems: "end" },
      wText(compactCount(visits), { fontSize: family === "large" ? 26 : 20, fontWeight: 700 }),
      wText(tr(`次访问 · 今日 ${today} 次分享`, `visits · ${today} shares today`), {
        fontSize: 11,
        color: "secondary",
      }),
    ),
    family === "large" && activity.total > 0 ? wChart(activity.counts, accent, 44) : null,
    ...ranked
      .slice(0, count)
      .map((item) =>
        wBar(
          linkName(item),
          compactCount(num(item.visit_count)),
          num(item.visit_count) / max,
          accent,
        ),
      ),
    family === "large" && usage
      ? wText(
          tr(
            `存储 ${formatStorageMb(storage.usedMb)}${storage.unlimited ? "" : ` / ${formatStorageMb(storage.limitMb)}`} · ${num(usage.file_count)} 个文件`,
            `Storage ${formatStorageMb(storage.usedMb)}${storage.unlimited ? "" : ` / ${formatStorageMb(storage.limitMb)}`} · ${num(usage.file_count)} files`,
          ),
          { fontSize: 11, color: "secondary" },
        )
      : null,
    h("Spacer"),
  );
}

export function widgetView(): Record<Family, VNode> {
  return {
    small: buildWidget("small"),
    medium: buildWidget("medium"),
    large: buildWidget("large"),
  };
}
