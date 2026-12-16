import { renderSVG } from "uqr";
import {
  SEE_SVG,
  SITE_URL,
  brand,
  danger,
  muted,
  brandBar,
  brandButtonBg,
  brandButtonInk,
  card,
  rule,
  brandFill,
  brandTint,
  warning,
  type IconName,
} from "../config/theme.ts";
import { SUPPORTED_TRANSFER_FORMATS, type TransferDropEvent } from "../domain/payload.ts";
import {
  LIST_TABS,
  RANGES,
  buildDailyActivity,
  buildMetrics,
  buildQuotaAlert,
  formatShare,
  mergeRecentShares,
  rankTopLinks,
  stripProtocol,
  type ListTab,
  type RangeKind,
  type ShareItem,
} from "../domain/stats.ts";
import { copyShare, copyText, deleteShare, refresh, setListTab } from "../state/account.ts";
import {
  dismissComposerResult,
  draftKind,
  handleTransferDrop,
  setDraft,
  shareClipboard,
  shareNative,
  submitComposer,
} from "../state/composer.ts";
import {
  clearToast,
  cycleCopyFormat,
  isPrivateUpload,
  isRefreshing,
  isStale,
  openUrl,
  setConfirmDelete,
  setDropHover,
  setQrFor,
  setRange,
  store,
  togglePin,
  setPrivateUpload,
  tr,
} from "../state/store.ts";
import {
  batchNeedsAttention,
  captureAndUpload,
  dropFiles,
  isUploading,
  pickFiles,
  uploadActive,
} from "../state/upload.ts";
import {
  Icon,
  T,
  actionButton,
  configView,
  formatFullLabel,
  formatShortLabel,
  h,
  panelFrame,
  shareContextMenu,
  shareListRow,
  spinIcon,
  svgIcon,
  toneText,
  toolButton,
  type VNode,
} from "./primitives.ts";
import { uploadProgressCard, uploadResultCard } from "./upload-card.ts";

const rangeLabel = (v: RangeKind) => (v === "today" ? tr("今日", "Today") : tr("本月", "Month"));
const tabLabel = (v: ListTab) => (v === "recent" ? tr("最近", "Recent") : tr("热门", "Top"));
const skeleton = (width: number, height: number) =>
  h("Box", { width, height, radius: 4, background: "surfaceHover" });

// === 1. Header ===
function header(): VNode {
  const pinnable =
    store.panelState.mode === "window" && (store.support.topmost || store.panelState.alwaysOnTop);
  const busy = isRefreshing();
  const toast = store.toast;
  const tone = toast?.tone === "error" ? danger() : brand();
  return h(
    "Column",
    { key: "header", tw: "shrink-0" },
    h(
      "Row",
      { tw: "items-center gap-1.5 pl-4 pr-2.5 pt-2.5 pb-2" },
      toast
        ? h(
            "Row",
            { tw: "flex-1 min-w-0 items-center gap-1.5" },
            Icon(
              toast.tone === "error" ? "alert" : toast.tone === "success" ? "checkCircle" : "info",
              15,
              tone,
            ),
            T(toast.text, {
              role: "status",
              ...(toast.text.length > 24 ? { tooltip: toast.text } : {}),
              textColor: tone,
              tw: "flex-1 min-w-0 text-[12px] font-medium truncate",
            }),
            toolButton("dismiss-feedback", "close", tr("关闭提示", "Dismiss message"), clearToast),
          )
        : h(
            "Row",
            { tw: "flex-1 min-w-0 items-center gap-1.5" },
            svgIcon(SEE_SVG, 16, brand()),
            T(store.customDomain || "S.EE", {
              tw: "text-[15px] font-semibold truncate flex-1 min-w-0",
            }),
          ),
      store.support.capture
        ? toolButton(
            "capture",
            "crop",
            tr("截图并上传", "Capture and upload"),
            () => captureAndUpload(),
            {
              disabled: uploadActive(),
            },
          )
        : null,
      toolButton("pick", "upload", tr("上传文件…", "Upload files…"), () => pickFiles(), {
        disabled: uploadActive(),
      }),
      toolButton("refresh", "refresh", tr("刷新", "Refresh"), () => refresh(), {
        disabled: busy,
        spin: busy,
      }),
      pinnable
        ? toolButton(
            "pin",
            store.panelState.alwaysOnTop ? "pinFill" : "pin",
            store.panelState.alwaysOnTop
              ? tr("取消窗口置顶", "Unpin window")
              : tr("窗口置顶", "Keep window on top"),
            () => togglePin(),
            { active: Boolean(store.panelState.alwaysOnTop) },
          )
        : null,
      toolButton("open-site", "external", tr("打开 S.EE", "Open S.EE"), () => openUrl(SITE_URL)),
    ),
  );
}

// === 2. Quick share bar ===
function quickShareBar(): VNode {
  const kind = draftKind();
  const state = store.composer;
  const busy = state.kind === "busy";
  const done = state.kind === "done" ? state : null;
  const disabled = busy || (!kind && !done);
  const priv = isPrivateUpload();

  const actionIcon: IconName = done
    ? done.copied
      ? "check"
      : "copy"
    : kind === "text"
      ? "text"
      : "link";
  const actionTip = done?.copied
    ? tr("已复制", "Copied")
    : done
      ? tr("再次复制链接", "Copy link again")
      : kind === "text"
        ? tr("分享文本并复制", "Share text & copy")
        : tr("缩短并复制", "Shorten & copy");
  const privateTip = priv
    ? tr("私有上传已开启（仅作用于文件上传）", "Private uploads on (files only)")
    : tr("私有上传已关闭（点击切换）", "Private uploads off (click to toggle)");

  return h(
    "Column",
    {
      key: "quick-share",
      tw: "mx-4 mb-1 gap-2 shrink-0 rounded-xl",
      padding: 10,
      borderWidth: 1,
      borderColor: store.dropHover ? brand() : rule(),
      background: store.dropHover ? brandTint() : card(),
    },
    h("TextInputBase", {
      key: "share-input",
      height: 32,
      fontSize: 14,
      label: tr("网址或文本", "URL or text to share"),
      placeholder: store.dropHover
        ? priv
          ? tr("松开即可私有上传到 S.EE…", "Release to upload privately to S.EE…")
          : tr("松开即可通过 S.EE 分享…", "Release to share via S.EE…")
        : priv
          ? tr("粘贴网址、文本，或拖入私有文件…", "Paste URL, text, or drop private files…")
          : tr("粘贴网址、文本，或拖入文件…", "Paste a URL, text, or drop files…"),
      value: store.draft,
      disabled: busy,
      tw: "w-full min-w-0 px-1 rounded-md disabled:opacity-60",
      focusRingColor: brand(),
      caretColor: brand(),
      selectionColor: brand() + "38",
      placeholderColor: muted(),
      autoFocus: true,
      onChange: (value: string) => {
        setDraft(value);
        $metrix.invalidate();
      },
      onSubmit: () => submitComposer(),
    }),
    h(
      "Row",
      { tw: "items-center gap-2" },
      // ToggleBase is a leaf in 0.4.7. Keep the label visible beneath its hit area.
      h(
        "Row",
        {
          gap: 6,
          paddingX: 8,
          height: 32,
          radius: 7,
          alignItems: "center",
          shrink: 0,
          background: priv ? brandTint() : "#00000000",
        },
        Icon(priv ? "lock" : "unlock", 14, priv ? brand() : muted()),
        T(priv ? tr("文件私有", "Private files") : tr("文件公开", "Public files"), {
          fontSize: 12,
          textColor: priv ? brand() : muted(),
        }),
        h("ToggleBase", {
          key: "toggle-private",
          value: priv,
          label: privateTip,
          tooltip: privateTip,
          focusRingColor: brand(),
          radius: 7,
          tw: "absolute inset-0 cursor-pointer hover:bg-text/10 focus-visible:bg-text/10 active:bg-text/15",
          onChange: setPrivateUpload,
        }),
      ),
      h("Spacer"),
      h(
        "ButtonBase",
        {
          key: "share-submit",
          focusRingColor: brand(),
          width: 32,
          height: 32,
          radius: 7,
          center: true,
          shrink: 0,
          background: disabled && !busy ? brandBar() : brandButtonBg(),
          borderWidth: 1,
          borderColor: disabled && !busy ? "#00000000" : brandButtonBg(),
          disabled,
          label: actionTip,
          tooltip: actionTip,
          tw: disabled ? "" : "cursor-pointer hover:opacity-90 active:opacity-80",
          ...(disabled ? {} : { onClick: () => submitComposer() }),
        },
        busy
          ? spinIcon(16, brandButtonInk())
          : Icon(actionIcon, 16, disabled ? brand() : brandButtonInk()),
      ),
    ),
    state.kind === "idle" && state.error
      ? T(state.error, { textColor: danger(), tw: "px-1 text-[11px]", wrap: true })
      : null,
    done
      ? h(
          "Row",
          {
            key: "composer-result",
            tw: "mx-1 items-center gap-1 px-2.5 py-1 rounded-lg bg-surface",
          },
          Icon("checkCircle", 14, brand()),
          T(stripProtocol(done.url), {
            tw: "flex-1 min-w-0 font-mono text-[12px] truncate",
            tooltip: done.url,
            dragData: { text: done.url },
            truncateMiddle: true,
          }),
          toolButton("res-copy", "copy", tr("复制", "Copy"), () => copyText(done.url), {
            size: 13,
            box: 24,
          }),
          store.support.share
            ? toolButton(
                "res-share",
                "share",
                tr("系统分享", "Share"),
                () => shareNative(done.url),
                {
                  size: 13,
                  box: 24,
                },
              )
            : null,
          toolButton("res-qr", "qr", tr("二维码", "QR code"), () => setQrFor(done.url), {
            size: 13,
            box: 24,
            active: store.qrFor === done.url,
          }),
          toolButton("res-open", "external", tr("打开", "Open"), () => openUrl(done.url), {
            size: 13,
            box: 24,
          }),
          toolButton("res-close", "close", tr("关闭", "Dismiss"), dismissComposerResult, {
            size: 13,
            box: 24,
          }),
        )
      : null,
  );
}

function qrPreviewCard(): VNode | null {
  if (!store.qrFor) return null;
  const target = store.qrFor;
  return h(
    "Column",
    { key: "qr-card", tw: "mx-4 mt-2 p-3 rounded-xl bg-surface items-center gap-2 shrink-0" },
    h(
      "Row",
      { tw: "items-center gap-1.5 w-full" },
      Icon("qr", 14, "textMuted"),
      T(stripProtocol(target), { tw: "flex-1 min-w-0 font-mono text-[11.5px] truncate" }),
      toolButton("qr-copy", "copy", tr("复制链接", "Copy link"), () => copyText(target), {
        size: 14,
      }),
      toolButton("qr-close", "close", tr("关闭二维码", "Close QR"), () => setQrFor(""), {
        size: 14,
      }),
    ),
    h("Image", {
      src: `data:image/svg+xml,${encodeURIComponent(renderSVG(target, { border: 2 }))}`,
      width: 128,
      height: 128,
      tw: "rounded-lg",
    }),
  );
}

// === 3. Overview & compact 64px 14-day chart ===
function tabs<K extends string>(
  key: string,
  values: K[],
  current: K,
  label: (k: K) => string,
  select: (k: K) => void,
): VNode {
  return h(
    "SegmentedBase",
    {
      key,
      value: values.indexOf(current),
      label: key === "range" ? tr("统计时段", "Time range") : tr("分享列表", "Shares"),
      onChange: (index: number) => select(values[index]!),
    },
    h(
      "Part",
      {
        name: "track",
        tw: "items-center gap-0.5 shrink-0",
        padding: 2,
        radius: 7,
        background: card(),
        borderWidth: 1,
        borderColor: rule(),
      },
      values.map((value, index) => {
        const active = current === value;
        return h(
          "Part",
          {
            name: "segment",
            index,
            height: 24,
            paddingX: 8,
            radius: 5,
            label: label(value),
            focusRingColor: brand(),
            focusRingOffset: 0,
            ...(active ? { background: brandBar() } : {}),
            tw: active
              ? "cursor-pointer hover:opacity-85 active:opacity-70"
              : "cursor-pointer hover:bg-text/10 active:opacity-80",
          },
          T(label(value), {
            fontSize: 11,
            fontWeight: 500,
            textColor: active ? brand() : muted(),
          }),
        );
      }),
    ),
  );
}

function overviewSection(): VNode {
  const { usage, links } = store.account;
  const cells = buildMetrics(usage, links, store.range, store.lang);
  const visits = cells.find((cell) => cell.key === "visits");
  if (visits && store.account.listErrors.links) {
    visits.value = "—";
    visits.sub = tr("刷新重试", "Retry refresh");
  }
  if (!usage && store.account.error) return h("Spacer", { height: 0 });
  return h(
    "Column",
    { key: "overview", tw: "gap-2" },
    h(
      "Row",
      { tw: "items-center gap-2" },
      T(tr("概览", "Overview"), { tw: "flex-1 text-[11.5px] font-medium text-textMuted" }),
      tabs("range", RANGES, store.range, rangeLabel, setRange),
    ),
    h(
      "Grid",
      { key: "metrics", columns: 3, fillWidth: true, minWidth: 0, gapX: 12 },
      ...(usage
        ? cells.map((cell) =>
            h(
              "Column",
              { key: cell.key, tw: "gap-0.5 min-w-0" },
              T(cell.label, { textColor: muted(), tw: "text-[11px] text-textMuted truncate" }),
              T(cell.value, {
                ...(cell.key === "shares" ? { textColor: brand() } : {}),
                tw: `text-[18px] font-semibold tabular-nums truncate ${cell.tone ? toneText(cell.tone) : ""}`,
                letterSpacing: -0.2,
              }),
              T(cell.sub || " ", {
                ...(cell.sub && cell.sub.length > 14 ? { tooltip: cell.sub } : {}),
                textColor: muted(),
                tw: "text-[10.5px] text-textMuted tabular-nums truncate",
              }),
            ),
          )
        : [0, 1, 2].map((idx) =>
            h(
              "Column",
              { key: `sk-${idx}`, tw: "gap-1.5" },
              skeleton(40, 11),
              skeleton(54, 18),
              skeleton(44, 10),
            ),
          )),
    ),
  );
}

function activityChartSection(): VNode | null {
  const { usage, links, texts, files } = store.account;
  if (store.account.error || Object.values(store.account.listErrors).some(Boolean)) return null;
  const activity = buildDailyActivity(links, texts, files, 14);
  if (!usage && !activity.total) {
    return h(
      "Column",
      { key: "activity-chart", tw: "gap-1" },
      h(
        "Row",
        { tw: "items-center gap-1.5" },
        Icon("barChart", 13, "textMuted"),
        T(tr("近 14 天分享", "14-day shares"), {
          tw: "flex-1 text-[11.5px] font-medium text-textMuted",
        }),
      ),
      h("Box", { key: "chart-sk", height: 64, radius: 8, background: "surfaceHover" }),
    );
  }
  if (!activity.total) return null;

  const firstMs = activity.buckets[0]?.getTime() ?? 0;
  const lastMs = activity.buckets.at(-1)?.getTime() ?? firstMs;
  const halfDayMs = 12 * 3600 * 1000;
  const yMax = Math.max(2, Math.ceil(Math.max(1, ...activity.counts) / 2) * 2);

  return h(
    "Column",
    { key: "activity-chart", tw: "gap-1" },
    h(
      "Row",
      { tw: "items-center gap-1.5" },
      Icon("barChart", 13, "textMuted"),
      T(tr("近 14 天分享", "14-day shares"), {
        tw: "flex-1 text-[11.5px] font-medium text-textMuted",
      }),
      T(tr(`${activity.total} 条`, `${activity.total} items`), {
        tw: "text-[11px] text-textMuted tabular-nums",
      }),
    ),
    h("Chart", {
      key: "daily-shares-chart",
      type: "bar",
      xKind: "time",
      xDomain: [firstMs - halfDayMs, lastMs + halfDayMs],
      yDomain: [0, yMax],
      yTicks: 3,
      height: 64,
      fillWidth: true,
      minWidth: 0,
      appear: false,
      hover: true,
      barRadius: 3,
      label: tr("近 14 天每日分享数量", "Shares per day over the last 14 days"),
      series: [
        {
          name: tr("分享数", "Shares"),
          color: brandFill(),
          points: activity.buckets.map((day, idx) => ({
            x: day.getTime(),
            y: activity.counts[idx] ?? 0,
          })),
        },
      ],
    }),
  );
}

// === 4. Unified Recent / Top list ===
function topLinkRow(item: ShareItem, maxVisits: number): VNode {
  const sharePct = Math.max(0, Math.min(100, ((item.visits ?? 0) / maxVisits) * 100));
  return h(
    "ButtonBase",
    {
      key: item.id,
      focusRingColor: brand(),
      height: 28,
      fillWidth: true,
      radius: 6,
      label: `${item.title} · ${item.meta}`,
      tooltip: `${item.url}\n${item.subtitle}`,
      onClick: () => copyShare(item),
      contextMenu: shareContextMenu(item),
      dragData: { text: formatShare(store.copyFormat, item) },
      tw: "cursor-pointer hover:bg-text/10 focus-visible:bg-text/15 active:opacity-80",
    },
    h(
      "Box",
      { fill: true, height: 28 },
      sharePct > 0
        ? h("Box", {
            absolute: true,
            height: 2,
            bottom: 0,
            left: 0,
            widthPercent: sharePct,
            radius: 1,
            background: brand(),
            opacity: 0.55,
          })
        : null,
      h(
        "Row",
        { absolute: true, top: 0, bottom: 0, left: 0, right: 0, tw: "items-center gap-2 px-2" },
        T(item.title, { tw: "text-[12px] font-medium truncate shrink-0 max-w-[120px]" }),
        T(item.subtitle, { tw: "flex-1 min-w-0 text-[11px] text-textMuted truncate" }),
        T(item.meta, { tw: "text-[12px] text-textMuted tabular-nums shrink-0" }),
      ),
    ),
  );
}

function sharesSection(): VNode {
  const { links, texts, files, listErrors, updatedAt } = store.account;
  const shares = mergeRecentShares(links, texts, files, store.lang);
  const ranked = rankTopLinks(links, 10);
  const maxVisits = Math.max(1, ranked[0]?.visits ?? 1);
  const hasListErrors = Object.values(listErrors).some(Boolean);
  const formatTip = tr(
    `复制格式：${formatFullLabel(store.copyFormat)}（点击切换 URL / Markdown / HTML）`,
    `Copy format: ${formatFullLabel(store.copyFormat)} (click to cycle)`,
  );

  const limit = store.listExpanded ? 25 : 3;
  const count = store.listTab === "top" ? ranked.length : shares.length;
  const listBody =
    store.listTab === "top"
      ? h(
          "Column",
          { key: "top-list", tw: "px-4 gap-1.5" },
          ...(ranked.length
            ? ranked.slice(0, limit).map((item) => topLinkRow(item, maxVisits))
            : isRefreshing() && !updatedAt
              ? [0, 1, 2].map((i) =>
                  h(
                    "Row",
                    { key: `top-sk-${i}`, tw: "items-center h-[26px]" },
                    skeleton(180 - i * 32, 10),
                  ),
                )
              : [
                  T(tr("还没有短链访问数据", "No short links yet"), {
                    tw: "py-4 text-[12px] text-textMuted text-center",
                  }),
                ]),
        )
      : h(
          "Column",
          { key: "recent-list", tw: "px-2 gap-0.5" },
          ...(shares.length
            ? shares.slice(0, limit).map((item) => shareListRow(item, false))
            : [
                T(
                  isRefreshing()
                    ? tr("正在读取账户数据…", "Loading account data…")
                    : tr(
                        "短链、文本与文件分享会显示在这里",
                        "Short links, texts, and files appear here",
                      ),
                  { tw: "py-4 px-2 text-[12px] text-textMuted text-center" },
                ),
              ]),
        );

  return h(
    "Column",
    { key: "shares-section", tw: "gap-2" },
    h(
      "Row",
      { tw: "items-center gap-2 px-4" },
      tabs("list-tab", LIST_TABS, store.listTab, tabLabel, setListTab),

      h("Spacer"),
      count > 3
        ? toolButton(
            "list-expand",
            store.listExpanded ? "collapse" : "expand",
            store.listExpanded ? tr("收起列表", "Collapse list") : tr("展开列表", "Expand list"),
            () => {
              store.listExpanded = !store.listExpanded;
              $metrix.invalidate();
            },
          )
        : null,
      h(
        "ButtonBase",
        {
          key: "copy-format",
          focusRingColor: brand(),
          height: 28,
          paddingX: 8,
          radius: 6,
          center: true,
          shrink: 0,
          background: card(),
          borderWidth: 1,
          borderColor: rule(),
          label: formatTip,
          tooltip: formatTip,
          tw: "cursor-pointer hover:bg-text/10 focus-visible:bg-text/15 active:opacity-80",
          onClick: cycleCopyFormat,
        },
        h(
          "Row",
          { tw: "items-center gap-1" },
          Icon("copy", 11, "textMuted"),
          T(formatShortLabel(store.copyFormat), { tw: "text-[11px] font-medium text-textMuted" }),
        ),
      ),
    ),
    hasListErrors
      ? T(tr("部分记录未更新，请刷新重试", "Some records are unavailable. Refresh to retry."), {
          textColor: warning(),
          tw: "px-4 text-[11px]",
          wrap: true,
        })
      : null,
    listBody,
  );
}

function dropProps(): Record<string, unknown> {
  if (!store.token) return {};
  const hover = { onDragOver: (e: { over?: boolean }) => setDropHover(Boolean(e.over)) };
  if (store.support.panelTransfer) {
    return {
      transferFormats: [...SUPPORTED_TRANSFER_FORMATS],
      onTransferDrop: (e: TransferDropEvent) => void handleTransferDrop(e),
      ...(store.support.transferDragOver ? hover : {}),
    };
  }
  return {
    dropFiles: true,
    onDrop: (e: { paths?: string[] }) => void dropFiles(e.paths ?? []),
    ...hover,
  };
}

function deleteDialog(target: ShareItem): VNode {
  const title = tr(`永久删除“${target.title}”？`, `Delete “${target.title}”?`);
  const cancel = () => setConfirmDelete(null);
  const remove = () => {
    if (store.confirmDelete !== target) return;
    cancel();
    return deleteShare(target);
  };
  return h(
    "DialogBase",
    {
      key: "confirm-dialog",
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open) cancel();
      },
    },
    h("Part", { name: "backdrop", background: "#00000066" }),
    h(
      "Part",
      {
        name: "panel",
        role: "alertDialog",
        label: title,
        background: card(),
        borderColor: rule(),
        borderWidth: 1,
        tw: "w-[320px] p-4 gap-2 rounded-xl shadow-lg",
      },
      T(title, {
        tw: "text-[15px] font-semibold",
        wrap: true,
        maxLines: 2,
        ...(title.length > 36 ? { tooltip: title } : {}),
      }),
      T(
        tr(
          "该记录将从 S.EE 永久删除，已分享的链接会立即失效。",
          "This item will be permanently removed from S.EE and its share link will stop working.",
        ),
        { tw: "text-[12px] leading-snug", textColor: muted(), wrap: true },
      ),
      h(
        "Row",
        { tw: "pt-2 gap-2 justify-end" },
        actionButton(tr("取消", "Cancel"), cancel, { autoFocus: true }),
        actionButton(tr("删除", "Delete"), remove, { tone: "danger", icon: "trash" }),
      ),
    ),
  );
}

export function shell(): VNode {
  const banner = store.account.error
    ? { text: store.account.error, tone: "danger" as const }
    : isStale()
      ? {
          text: tr("数据已过期，点右上角刷新", "Data is stale; refresh to update"),
          tone: "warning" as const,
        }
      : buildQuotaAlert(store.account.usage, store.lang);

  const stage = isUploading()
    ? h("Box", { tw: "px-4 pt-2 shrink-0" }, uploadProgressCard(false))
    : batchNeedsAttention()
      ? h("Box", { tw: "px-4 pt-2 shrink-0" }, uploadResultCard(false))
      : null;

  const target = store.confirmDelete;
  const shortcuts: Record<string, () => void | Promise<unknown>> = {
    "CmdOrCtrl+R": () => refresh(),
    "CmdOrCtrl+1": () => setRange("today"),
    "CmdOrCtrl+2": () => setRange("month"),
    "CmdOrCtrl+O": () => pickFiles(),
    ...(store.support.paste ? { "CmdOrCtrl+V": () => shareClipboard({ preferPaste: true }) } : {}),
    ...(store.qrFor ? { Escape: () => setQrFor("") } : {}),
  };

  const bannerColor = banner ? (banner.tone === "danger" ? danger() : warning()) : "";

  return h(
    "Column",
    { tw: "size-full min-h-0", focusRing: false, shortcuts, ...dropProps() },
    header(),
    quickShareBar(),
    stage,
    qrPreviewCard(),
    h(
      "Scroll",
      { key: "stats-scroll", tw: "flex-1 min-h-0" },
      h(
        "Column",
        { tw: "pb-3 gap-2" },
        h(
          "Column",
          { tw: "px-4 gap-3.5" },
          banner
            ? h(
                "Row",
                {
                  key: "status-banner",
                  tw: "items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface",
                },
                Icon("alert", 14, bannerColor),
                T(banner.text, {
                  textColor: bannerColor,
                  tw: "flex-1 min-w-0 text-[11.5px]",
                  wrap: true,
                }),
              )
            : null,
        ),
        sharesSection(),
        h(
          "Column",
          {
            tw: "mx-4 gap-3 p-3 rounded-xl",
            background: card(),
            borderWidth: 1,
            borderColor: rule(),
          },
          overviewSection(),
          activityChartSection(),
        ),
      ),
    ),
    target ? deleteDialog(target) : null,
  );
}

export function panelView(): VNode {
  return panelFrame(store.token ? shell() : configView());
}
