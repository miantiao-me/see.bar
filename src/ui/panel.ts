import { renderSVG } from "uqr";
import {
  SEE_SVG,
  SITE_URL,
  brand,
  brandBar,
  brandButtonBg,
  brandFill,
  brandTint,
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
  togglePrivateUpload,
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
  return h(
    "Column",
    { key: "header", tw: "shrink-0" },
    h(
      "Row",
      { tw: "items-center gap-1.5 pl-4 pr-2.5 pt-3 pb-2" },
      svgIcon(SEE_SVG, 16, brand()),
      T(store.customDomain || "S.EE", { tw: "text-[15px] font-semibold truncate flex-1 min-w-0" }),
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
    h("Divider"),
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

  const actionIcon: IconName = done?.copied ? "check" : kind === "text" ? "text" : "link";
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
    { key: "quick-share", tw: "px-3 pt-2.5 pb-1 gap-1.5 shrink-0" },
    h(
      "Row",
      {
        tw: "items-center gap-1.5 rounded-xl",
        padding: 3,
        borderWidth: 1,
        borderColor: store.dropHover ? brand() : "#00000000",
        ...(store.dropHover ? { background: "surfaceHover" } : {}),
      },
      h("TextInput", {
        key: "share-input",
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
        tw: "flex-1 min-w-0",
        onChange: (value: string) => {
          setDraft(value);
          $metrix.invalidate();
        },
        onSubmit: () => submitComposer(),
      }),
      h(
        "ButtonBase",
        {
          key: "toggle-private",
          width: 32,
          height: 32,
          radius: 7,
          center: true,
          shrink: 0,
          background: priv ? brandTint() : "surface",
          borderWidth: 1,
          borderColor: priv ? brand() : "border",
          label: privateTip,
          tooltip: privateTip,
          tw: "cursor-pointer hover:bg-surfaceHover active:opacity-80",
          onClick: togglePrivateUpload,
        },
        Icon(priv ? "lock" : "unlock", 14, priv ? brand() : "textMuted"),
      ),
      h(
        "ButtonBase",
        {
          key: "share-submit",
          width: 32,
          height: 32,
          radius: 7,
          center: true,
          shrink: 0,
          background: disabled && !busy ? "surface" : brandButtonBg(),
          borderWidth: 1,
          borderColor: disabled && !busy ? "border" : brandButtonBg(),
          disabled,
          label: actionTip,
          tooltip: actionTip,
          tw: disabled ? "" : "cursor-pointer hover:opacity-90 active:opacity-80",
          ...(disabled ? {} : { onClick: () => submitComposer() }),
        },
        busy ? spinIcon(15, "#ffffff") : Icon(actionIcon, 14, disabled ? "textMuted" : "#ffffff"),
      ),
    ),
    state.kind === "idle" && state.error
      ? T(state.error, { tw: "px-1 text-[11px] text-danger", wrap: true })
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

// === 3. Overview & compact 76px 14-day chart ===
function rangeToggle(): VNode {
  return h(
    "Row",
    {
      key: "range",
      tw: "items-center gap-0.5 shrink-0",
      padding: 2,
      radius: 7,
      background: "surface",
      borderWidth: 1,
      borderColor: "border",
    },
    ...RANGES.map((value) => {
      const active = store.range === value;
      return h(
        "ButtonBase",
        {
          key: `range-${value}`,
          height: 20,
          paddingX: 8,
          radius: 5,
          center: true,
          label: rangeLabel(value),
          ...(active ? { background: brandBar() } : {}),
          tw: active ? "cursor-pointer" : "cursor-pointer hover:bg-surfaceHover active:opacity-80",
          onClick: () => setRange(value),
        },
        T(rangeLabel(value), {
          fontSize: 11,
          fontWeight: active ? 600 : 500,
          textColor: active ? brand() : "textMuted",
        }),
      );
    }),
  );
}

function overviewSection(): VNode {
  const { usage, links } = store.account;
  const cells = buildMetrics(usage, links, store.range, store.lang);
  return h(
    "Column",
    { key: "overview", tw: "gap-2" },
    h(
      "Row",
      { tw: "items-center gap-2" },
      T(tr("概览", "Overview"), { tw: "flex-1 text-[11.5px] font-medium text-textMuted" }),
      rangeToggle(),
    ),
    h(
      "Grid",
      { key: "metrics", columns: 3, fillWidth: true, minWidth: 0, gapX: 12 },
      ...(usage
        ? cells.map((cell) =>
            h(
              "Column",
              { key: cell.key, tw: "gap-0.5 min-w-0" },
              T(cell.label, { tw: "text-[11px] text-textMuted truncate" }),
              T(cell.value, {
                tw: `text-[17px] font-semibold tabular-nums truncate ${cell.tone ? toneText(cell.tone) : ""}`,
                letterSpacing: -0.2,
              }),
              T(cell.sub || " ", { tw: "text-[10.5px] text-textMuted tabular-nums truncate" }),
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
      h("Box", { key: "chart-sk", height: 76, radius: 8, background: "surfaceHover" }),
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
      height: 76,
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
      height: 28,
      fillWidth: true,
      radius: 6,
      label: `${item.title} · ${item.meta}`,
      tooltip: `${item.url}\n${item.subtitle}`,
      onClick: () => copyShare(item),
      contextMenu: shareContextMenu(item),
      dragData: { text: formatShare(store.copyFormat, item) },
      tw: "cursor-pointer hover:bg-surfaceHover active:opacity-80",
    },
    h(
      "Box",
      { fill: true, height: 28 },
      sharePct > 0
        ? h("Box", {
            absolute: true,
            top: 0,
            bottom: 0,
            left: 0,
            widthPercent: sharePct,
            radius: 6,
            background: brandBar(),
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

  const listBody =
    store.listTab === "top"
      ? h(
          "Column",
          { key: "top-list", tw: "px-4 gap-1.5" },
          ...(ranked.length
            ? ranked.map((item) => topLinkRow(item, maxVisits))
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
            ? shares.slice(0, 25).map((item) => shareListRow(item, false))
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
      h("Segmented", {
        key: "list-tab",
        items: LIST_TABS.map((value) => ({ label: tabLabel(value), value })),
        value: store.listTab,
        label: tr("列表视图", "List view"),
        onChange: (value: ListTab) => setListTab(value),
      }),
      hasListErrors ? Icon("warning", 13, "warning") : null,
      h("Spacer"),
      h(
        "ButtonBase",
        {
          key: "copy-format",
          height: 24,
          paddingX: 8,
          radius: 6,
          center: true,
          shrink: 0,
          background: "surface",
          borderWidth: 1,
          borderColor: "border",
          label: formatTip,
          tooltip: formatTip,
          tw: "cursor-pointer hover:bg-surfaceHover active:opacity-80",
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
  };

  return h(
    "Column",
    { tw: "size-full min-h-0", autoFocus: true, focusRing: false, shortcuts, ...dropProps() },
    header(),
    quickShareBar(),
    stage,
    qrPreviewCard(),
    h(
      "Scroll",
      { key: "stats-scroll", tw: "flex-1 min-h-0" },
      h(
        "Column",
        { tw: "pt-2 pb-4 gap-3.5" },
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
                Icon("alert", 14, banner.tone),
                T(banner.text, {
                  tw: `flex-1 min-w-0 text-[11.5px] ${banner.tone === "danger" ? "text-danger" : "text-warning"}`,
                  wrap: true,
                }),
              )
            : null,
          overviewSection(),
          activityChartSection(),
        ),
        sharesSection(),
      ),
    ),
    h("AlertDialog", {
      key: "confirm-dialog",
      open: Boolean(target),
      title: target ? tr(`永久删除“${target.title}”？`, `Delete “${target.title}”?`) : "",
      message: tr(
        "该记录将从 S.EE 永久删除，已分享的链接会立即失效。",
        "This item will be permanently removed from S.EE and its share link will stop working.",
      ),
      buttons: [tr("删除", "Delete"), tr("取消", "Cancel")],
      onAction: (index: number) => {
        const pending = store.confirmDelete;
        setConfirmDelete(null);
        if (index === 0 && pending) void deleteShare(pending);
      },
      onDismiss: () => setConfirmDelete(null),
    }),
    h("Toast", {
      key: "toast",
      open: Boolean(store.toast),
      title: store.toast?.text ?? "",
      type: store.toast?.tone ?? "info",
      timeout: 2500,
      onClose: clearToast,
    }),
  );
}

export function panelView(): VNode {
  return panelFrame(store.token ? shell() : configView());
}
