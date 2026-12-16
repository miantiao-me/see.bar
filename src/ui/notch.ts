import {
  BRAND_DARK,
  NOTCH_STAGE_HEIGHT,
  SEE_SVG,
  progressRingSvg,
  type IconName,
} from "../config/theme.ts";
import { SUPPORTED_TRANSFER_FORMATS, type TransferDropEvent } from "../domain/payload.ts";
import { compactCount, mergeRecentShares, shareTotal } from "../domain/stats.ts";
import { handleTransferDrop, shareClipboard } from "../state/composer.ts";
import { store, tr } from "../state/store.ts";
import {
  batchNeedsAttention,
  batchSummary,
  captureAndUpload,
  dropFiles,
  isUploading,
  pickFiles,
  uploadActive,
  uploadProgress,
} from "../state/upload.ts";
import { Icon, T, configView, h, shareListRow, svgIcon, type VNode } from "./primitives.ts";
import { uploadProgressCard, uploadResultCard } from "./upload-card.ts";

function notchPillButton(
  key: string,
  iconName: IconName,
  textLabel: string,
  onClick: () => void | Promise<unknown>,
  disabled = false,
): VNode {
  return h(
    "ButtonBase",
    {
      key,
      label: textLabel,
      focusRingColor: BRAND_DARK,
      grow: 1,
      minWidth: 0,
      height: 28,
      radius: 8,
      center: true,
      background: "#ffffff16",
      borderWidth: 1,
      borderColor: "#ffffff1f",
      disabled,
      tw: `px-2.5 ${disabled ? "opacity-35" : "cursor-pointer hover:bg-[#ffffff24] active:opacity-80"}`,
      ...(disabled ? {} : { onClick }),
    },
    h(
      "Row",
      { tw: "items-center justify-center gap-1.5" },
      Icon(iconName, 13, "#ffffffcc"),
      T(textLabel, { tw: "text-[11.5px] font-medium truncate", textColor: "#ffffff" }),
    ),
  );
}

function notchIdleStage(): VNode {
  const over = store.dropHover;
  const toast = store.toast;
  const doneSummary =
    store.batch?.phase === "done" && !batchNeedsAttention() ? batchSummary(store.batch) : null;
  const statusColor =
    toast?.tone === "error" ? "#ff847d" : toast?.tone === "success" ? BRAND_DARK : "#ffffffcc";
  const hint = over
    ? tr("松开即可分享到 S.EE", "Release to share via S.EE")
    : toast
      ? toast.text
      : doneSummary
        ? doneSummary.title
        : tr("拖入文件、链接或文本分享", "Drop files, links, or text to share");
  const hintIcon = over
    ? Icon("upload", 16, BRAND_DARK)
    : toast
      ? Icon(
          toast.tone === "error" ? "alert" : toast.tone === "success" ? "checkCircle" : "share",
          16,
          statusColor,
        )
      : doneSummary
        ? Icon("checkCircle", 16, BRAND_DARK)
        : Icon("upload", 16, "#ffffffb3");

  return h(
    "Column",
    { key: "notch-stage", height: NOTCH_STAGE_HEIGHT, tw: "gap-2 w-full shrink-0" },
    h(
      "ButtonBase",
      {
        key: "notch-drop",
        focusRingColor: BRAND_DARK,
        label: tr("选择文件上传", "Choose files to upload"),
        onClick: () => pickFiles(),
        fillWidth: true,
        height: 54,
        radius: 10,
        center: true,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: over ? BRAND_DARK : toast?.tone === "error" ? "#ff847d" : "#ffffff2b",
        background: over ? "#ffffff1f" : "#ffffff12",
        tw: "cursor-pointer hover:bg-[#ffffff1c] active:opacity-80",
      },
      h(
        "Row",
        { tw: "items-center gap-2 px-3" },
        hintIcon,
        T(hint, {
          tw: "text-[12px] font-medium truncate",
          textColor: toast ? statusColor : "#ffffff",
        }),
      ),
    ),
    h(
      "Row",
      { tw: "items-center gap-1.5 w-full" },
      notchPillButton(
        "notch-paste",
        "clipboard",
        tr("粘贴分享", "Paste"),
        () => shareClipboard({ preferPaste: store.support.paste, notify: true }),
        uploadActive(),
      ),
      store.support.capture
        ? notchPillButton(
            "notch-capture",
            "crop",
            tr("截图", "Capture"),
            () => captureAndUpload(),
            uploadActive(),
          )
        : null,
      notchPillButton(
        "notch-pick",
        "upload",
        tr("选文件", "Files"),
        () => pickFiles(),
        uploadActive(),
      ),
    ),
  );
}

export function notchExpandedView(): VNode {
  if (!store.token) return configView(true);
  const stage = isUploading()
    ? uploadProgressCard(true)
    : batchNeedsAttention()
      ? uploadResultCard(true)
      : notchIdleStage();
  const { links, texts, files } = store.account;
  const latest = mergeRecentShares(links, texts, files, store.lang).slice(0, 3);
  return h(
    "Column",
    { key: "notch-body", tw: "gap-2 w-full" },
    stage,
    ...(latest.length
      ? latest.map((item) => shareListRow(item, true))
      : [
          T(tr("还没有分享记录", "No recent shares yet"), {
            tw: "text-[11.5px] text-center py-2",
            textColor: "#ffffffb8",
          }),
        ]),
  );
}

export function notchView() {
  if ($metrix.platform === "linux") return undefined;
  const running = isUploading();
  const pct = Math.round(uploadProgress() * 100);
  const leading = svgIcon(
    running ? progressRingSvg(uploadProgress()) : SEE_SVG,
    15,
    running ? BRAND_DARK : "#ffffff",
  );
  const today = shareTotal(store.account.usage, "today");
  const badge = today > 0 ? compactCount(today) : "";
  const trailingText =
    running && store.batch?.items.length ? `${pct}%` : badge.length <= 4 ? badge : "";
  const expanded = $metrix.outputs?.()?.notch === "expanded";
  const dropConfig = store.support.notchTransfer
    ? {
        transferFormats: [...SUPPORTED_TRANSFER_FORMATS],
        onTransferDrop: (e: TransferDropEvent) => void handleTransferDrop(e),
      }
    : {
        onFileDrop: (e: { paths?: string[] }) => void dropFiles(e.paths ?? []),
      };

  return {
    compact: {
      leading,
      trailing: trailingText
        ? T(trailingText, {
            fontSize: 12,
            fontWeight: 600,
            textColor: "#ffffff",
            tw: "tabular-nums",
          })
        : undefined,
    },
    minimal: leading,
    ...dropConfig,
    activity:
      running && store.batch ? { id: store.batch.id, expiresAt: store.batch.expiresAt } : undefined,
    expanded: expanded ? notchExpandedView() : undefined,
  };
}
