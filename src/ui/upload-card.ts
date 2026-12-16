import {
  BRAND_DARK,
  card,
  danger,
  muted,
  rule,
  warning,
  NOTCH_STAGE_HEIGHT,
  brand,
  fileIconName,
  progressRingSvg,
} from "../config/theme.ts";
import { bytes } from "../domain/stats.ts";
import { shareNative } from "../state/composer.ts";
import { store, tr, type UploadItem } from "../state/store.ts";
import {
  batchSummary,
  cancelUpload,
  copyBatchRecords,
  dismissBatch,
  retryUpload,
  retryableUploadItems,
  uploadProgress,
  uploadSentBytes,
} from "../state/upload.ts";
import { Icon, T, h, svgIcon, toolButton, type VNode } from "./primitives.ts";

function uploadStyle(compact: boolean) {
  return {
    tw: "gap-2 p-3 rounded-xl shrink-0",
    background: compact ? "#ffffff12" : card(),
    borderWidth: 1,
    borderColor: compact ? "#ffffff20" : rule(),
    ...(compact ? { height: NOTCH_STAGE_HEIGHT } : {}),
  };
}

function queueRow(item: UploadItem, accent: string, compact: boolean): VNode {
  const mutedInk = compact ? "#ffffffc8" : muted();
  const dangerInk = compact ? "#ff847d" : danger();
  const right =
    item.status === "queued"
      ? T(bytes(item.size), { textColor: mutedInk, tw: "text-[11px] shrink-0 tabular-nums" })
      : item.status === "uploading"
        ? h("Progress", {
            value: item.size > 0 ? item.sent / item.size : -1,
            width: 52,
            height: 4,
            radius: 2,
            background: accent + "26",
            textColor: accent,
            label: item.name,
            shrink: 0,
          })
        : item.status === "done"
          ? Icon("checkCircle", 14, accent)
          : Icon("alert", 14, dangerInk);

  return h(
    "Row",
    {
      key: `q-${item.id}`,
      tw: "items-center gap-2 h-[22px] min-w-0",
      ...(item.status === "uploading" ? { scrollIntoView: { block: "nearest" } } : {}),
    },
    Icon(fileIconName(item.mime), 14, mutedInk),
    T(item.name, {
      tw: "flex-1 min-w-0 text-[12px] truncate",
      ...(compact ? { textColor: "#ffffff" } : {}),
    }),
    right,
  );
}

export function uploadProgressCard(compact: boolean): VNode {
  const job = store.batch!;
  const accent = compact ? BRAND_DARK : brand();
  const mutedInk = compact ? "#ffffffc8" : muted();
  const handledCount = job.items.filter((i) => i.status === "done" || i.status === "failed").length;
  const heading = job.items.length
    ? tr(
        `正在上传 ${Math.min(job.items.length, handledCount + 1)}/${job.items.length}`,
        `Uploading ${Math.min(job.items.length, handledCount + 1)} of ${job.items.length}`,
      )
    : tr("正在准备…", "Preparing…");

  return h(
    "Column",
    {
      key: "upload-progress",
      ...uploadStyle(compact),
      maxHeight: 152,
    },
    h(
      "Row",
      { tw: "items-center gap-2.5 shrink-0" },
      svgIcon(progressRingSvg(uploadProgress()), 20, accent),
      h(
        "Column",
        { tw: "flex-1 min-w-0 gap-0.5" },
        T(heading, {
          tw: "text-[12.5px] font-semibold truncate tabular-nums",
          ...(compact ? { textColor: "#ffffff" } : {}),
        }),
        T(job.items.length ? `${bytes(uploadSentBytes())} / ${bytes(job.total)}` : " ", {
          textColor: mutedInk,
          tw: "text-[11px] tabular-nums",
        }),
      ),
      toolButton("cancel-upload", "closeCircle", tr("取消上传", "Cancel upload"), cancelUpload, {
        compact,
        size: 16,
        disabled: job.controller.signal.aborted,
      }),
    ),
    job.items.length
      ? h(
          "Scroll",
          { tw: "min-h-0", height: compact ? 22 : Math.min(job.items.length, 3) * 24 - 2 },
          h(
            "Column",
            { tw: "gap-0.5" },
            ...job.items.map((item) => queueRow(item, accent, compact)),
          ),
        )
      : null,
  );
}

export function uploadResultCard(compact: boolean): VNode {
  const job = store.batch!;
  const accent = compact ? BRAND_DARK : brand();
  const mutedInk = compact ? "#ffffffc8" : muted();
  const dangerInk = compact ? "#ff847d" : danger();
  const warningInk = compact ? "#f6c453" : warning();
  const info = batchSummary(job);
  const failed = job.items.filter((i) => i.status === "failed");
  const retryable = retryableUploadItems();
  const iconColor =
    info.tone === "success"
      ? accent
      : info.tone === "danger"
        ? dangerInk
        : info.tone === "warning"
          ? warningInk
          : mutedInk;

  return h(
    "Column",
    {
      key: "upload-result",
      ...uploadStyle(compact),
    },
    h(
      "Row",
      { tw: "items-center gap-2 shrink-0" },
      Icon(info.icon, 16, iconColor),
      h(
        "Column",
        { tw: "flex-1 min-w-0 gap-0.5" },
        T(info.title, {
          tw: "text-[12.5px] font-semibold truncate",
          ...(compact ? { textColor: "#ffffff" } : {}),
          ...(info.title.length > 24 ? { tooltip: info.title } : {}),
        }),
        info.detail
          ? T(info.detail, {
              textColor: mutedInk,
              tw: "text-[11px]",
              maxLines: 2,
              wrap: true,
              ...(info.detail.length > 28 ? { tooltip: info.detail } : {}),
            })
          : null,
      ),
      retryable.length
        ? toolButton("retry-upload", "refresh", tr("重试上传", "Retry upload"), retryUpload, {
            active: true,
            compact,
            size: 15,
          })
        : null,
      job.records.length === 1 && store.support.share
        ? toolButton(
            "share-batch",
            "share",
            tr("系统分享", "Share"),
            () => shareNative(job.records[0]!.url, job.records[0]!.title),
            { compact },
          )
        : null,
      job.records.length
        ? toolButton("copy-batch", "copy", tr("再次复制", "Copy again"), () => copyBatchRecords(), {
            compact,
          })
        : null,
      toolButton("dismiss-batch", "close", tr("关闭", "Close"), dismissBatch, { compact }),
    ),
    failed.length > 0 && (failed.length > 1 || job.records.length > 0)
      ? h(
          "Scroll",
          { tw: "gap-1 pl-6 min-h-0", maxHeight: compact ? 32 : 104, shrink: 1 },
          ...failed.map((item) =>
            h(
              "Column",
              { key: `fail-${item.id}` },
              T(item.name, {
                tw: "text-[11.5px] truncate",
                ...(compact ? { textColor: "#ffffff" } : {}),
              }),
              T(
                item.retryable
                  ? item.error || tr("上传失败", "Upload failed")
                  : tr("请重新选择文件后重试", "Select the file again to retry"),
                { textColor: dangerInk, tw: "text-[11px]", wrap: true },
              ),
            ),
          ),
        )
      : null,
  );
}
