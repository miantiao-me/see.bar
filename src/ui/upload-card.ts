import { NOTCH_STAGE_HEIGHT, brand, fileIconName, progressRingSvg } from "../config/theme.ts";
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

function queueRow(item: UploadItem): VNode {
  const right =
    item.status === "queued"
      ? T(bytes(item.size), { tw: "text-[11px] text-textMuted shrink-0 tabular-nums" })
      : item.status === "uploading"
        ? h("Progress", {
            value: item.size > 0 ? item.sent / item.size : -1,
            width: 52,
            color: brand(),
            shrink: 0,
          })
        : item.status === "done"
          ? Icon("checkCircle", 14, brand())
          : Icon("alert", 14, "danger");

  return h(
    "Row",
    {
      key: `q-${item.id}`,
      tw: "items-center gap-2 h-[22px] min-w-0",
      ...(item.status === "uploading" ? { scrollIntoView: { block: "nearest" } } : {}),
    },
    Icon(fileIconName(item.mime), 14, "textMuted"),
    T(item.name, { tw: "flex-1 min-w-0 text-[12px] truncate" }),
    right,
  );
}

export function uploadProgressCard(compact: boolean): VNode {
  const job = store.batch!;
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
      tw: "gap-2 p-3 rounded-xl bg-surface shrink-0",
      ...(compact ? { height: NOTCH_STAGE_HEIGHT } : { maxHeight: 152 }),
    },
    h(
      "Row",
      { tw: "items-center gap-2.5 shrink-0" },
      svgIcon(progressRingSvg(uploadProgress()), 20, brand()),
      h(
        "Column",
        { tw: "flex-1 min-w-0 gap-0.5" },
        T(heading, { tw: "text-[12.5px] font-semibold truncate tabular-nums" }),
        T(job.items.length ? `${bytes(uploadSentBytes())} / ${bytes(job.total)}` : " ", {
          tw: "text-[11px] text-textMuted tabular-nums",
        }),
      ),
      h("Button", {
        key: "cancel-upload",
        text: tr("取消", "Cancel"),
        onClick: cancelUpload,
      }),
    ),
    job.items.length
      ? h(
          "Scroll",
          { tw: "flex-1 min-h-0" },
          h("Column", { tw: "gap-0.5" }, ...job.items.map(queueRow)),
        )
      : null,
  );
}

export function uploadResultCard(compact: boolean): VNode {
  const job = store.batch!;
  const info = batchSummary(job);
  const failed = job.items.filter((i) => i.status === "failed");
  const retryable = retryableUploadItems();
  const iconColor =
    info.tone === "success" ? brand() : info.tone === "muted" ? "textMuted" : info.tone;

  return h(
    "Column",
    {
      key: "upload-result",
      tw: "gap-2 p-3 rounded-xl bg-surface shrink-0",
      ...(compact ? { height: NOTCH_STAGE_HEIGHT } : {}),
    },
    h(
      "Row",
      { tw: "items-center gap-2 shrink-0" },
      Icon(info.icon, 16, iconColor),
      h(
        "Column",
        { tw: "flex-1 min-w-0 gap-0.5" },
        T(info.title, { tw: "text-[12.5px] font-semibold truncate" }),
        info.detail
          ? T(info.detail, { tw: "text-[11px] text-textMuted", maxLines: 2, wrap: true })
          : null,
      ),
      retryable.length
        ? h("Button", {
            key: "retry-upload",
            text: tr("重试", "Retry"),
            onClick: () => retryUpload(),
          })
        : null,
      job.records.length === 1 && store.support.share
        ? toolButton(
            "share-batch",
            "share",
            tr("系统分享", "Share"),
            () => shareNative(job.records[0]!.url, job.records[0]!.title),
            { size: 14 },
          )
        : null,
      job.records.length
        ? toolButton("copy-batch", "copy", tr("再次复制", "Copy again"), () => copyBatchRecords(), {
            size: 14,
          })
        : null,
      toolButton("dismiss-batch", "close", tr("关闭", "Close"), dismissBatch, { size: 14 }),
    ),
    failed.length > 0 && (failed.length > 1 || job.records.length > 0)
      ? h(
          "Column",
          { tw: "gap-1 pl-6" },
          ...failed
            .slice(0, 3)
            .map((item) =>
              h(
                "Column",
                { key: `fail-${item.id}` },
                T(item.name, { tw: "text-[11.5px] truncate" }),
                T(
                  item.retryable
                    ? item.error || tr("上传失败", "Upload failed")
                    : tr("请重新选择文件后重试", "Select the file again to retry"),
                  { tw: "text-[11px] text-danger", wrap: true },
                ),
              ),
            ),
        )
      : null,
  );
}
