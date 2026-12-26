import { SEE_SVG, SITE_URL, progressRingSvg } from "../config/theme.ts";
import { compactCount, mergeRecentShares, shareTotal, totalLinkVisits } from "../domain/stats.ts";
import { copyShare } from "../state/account.ts";
import { shareClipboard } from "../state/composer.ts";
import { openUrl, setTrayHover, store, tr } from "../state/store.ts";
import {
  dropFiles,
  isUploading,
  pickFiles,
  uploadActive,
  uploadProgress,
} from "../state/upload.ts";

export function trayView() {
  const running = isUploading();
  const pct = Math.round(uploadProgress() * 100);
  const svg = running ? progressRingSvg(uploadProgress()) : SEE_SVG;
  const { usage, links, texts, files, error, listErrors } = store.account;
  const today = shareTotal(usage, "today");
  const visits = totalLinkVisits(links);
  const visitsLabel = listErrors.links ? "—" : compactCount(visits);

  const tooltip = running
    ? tr(`正在上传 · ${pct}%`, `Uploading · ${pct}%`)
    : store.trayHover
      ? tr("松开即可上传到 S.EE", "Release to upload to S.EE")
      : usage
        ? tr(
            `S.EE · 今日 ${today} 次分享 · ${visitsLabel} 次访问`,
            `S.EE · ${today} shares today · ${visitsLabel} visits`,
          )
        : "S.EE";

  const openSite = {
    id: "open-site",
    icon: "ri:external-link-line",
    label: tr("打开 S.EE", "Open S.EE"),
    onClick: () => openUrl(SITE_URL),
  };
  const latest = store.token
    ? mergeRecentShares(links, texts, files, store.lang)
        .slice(0, 5)
        .map((item) => ({
          id: item.id,
          icon: "ri:file-copy-line",
          label: item.title.length > 36 ? `${item.title.slice(0, 35)}…` : item.title,
          tooltip: item.url,
          onClick: () => void copyShare(item),
        }))
    : [];

  const menu: Record<string, unknown>[] = store.token
    ? [
        {
          id: "share-clipboard",
          icon: "ri:clipboard-line",
          label: tr("分享剪贴板内容", "Share clipboard"),
          disabled: uploadActive(),
          onClick: () => void shareClipboard({ preferPaste: false, notify: true }),
        },
        {
          id: "upload-files",
          icon: "ri:upload-2-line",
          label: tr("选择文件上传…", "Choose files to upload…"),
          disabled: uploadActive(),
          onClick: () => void pickFiles(),
        },
        ...(latest.length ? [{ separator: true }, ...latest] : []),
        { separator: true },
        openSite,
      ]
    : [openSite];

  return {
    title: running && store.batch?.items.length ? `${pct}%` : "",
    error,
    hideDefaultRefresh: true,
    icon: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    iconTemplate: true,
    tooltip,
    dropFiles: Boolean(store.token),
    onDrop: (e: { paths?: string[] }) => void dropFiles(e.paths ?? []),
    onDragOver: (e: { over?: boolean }) => setTrayHover(Boolean(e.over)),
    menu,
  };
}
