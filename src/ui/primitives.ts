import {
  ICON_NAMES,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  SITE_URL,
  brand,
  fileIconName,
  type IconName,
} from "../config/theme.ts";
import {
  COPY_FORMATS,
  ago,
  canDeleteShare,
  formatShare,
  type CopyFormat,
  type ShareItem,
  type Tone,
} from "../domain/stats.ts";
import { copyShare } from "../state/account.ts";
import { shareNative } from "../state/composer.ts";
import { openUrl, setConfirmDelete, setQrFor, store, tr } from "../state/store.ts";
import { takeThumb } from "../state/thumbs.ts";

export type Child = VNode | string | number | boolean | null | undefined;

export interface VNode {
  type: string;
  props?: Record<string, unknown>;
  key?: string;
  children?: Child[];
}

export function h(
  type: string,
  props?: Record<string, unknown> | null,
  ...children: (Child | Child[])[]
): VNode {
  return {
    type,
    props: props ?? {},
    children: children
      .flat()
      .filter((child): child is Child => child !== null && child !== undefined && child !== false),
  };
}

export function T(text: string, props: Record<string, unknown> = {}): VNode {
  return h("Text", { text, ...props });
}

export function Icon(name: IconName, size = 14, color?: string): VNode {
  return h("Icon", {
    name: ICON_NAMES[name],
    width: size,
    height: size,
    ...(color ? { textColor: color } : {}),
  });
}

export function svgIcon(svg: string, size: number, textColor = "text"): VNode {
  return h("Icon", { svg, width: size, height: size, textColor, shrink: 0 });
}

export function spinIcon(size: number, textColor = "textMuted"): VNode {
  return h("Icon", {
    name: ICON_NAMES.refresh,
    width: size,
    height: size,
    textColor,
    keyframes: {
      duration: 900,
      repeat: -1,
      ease: "linear",
      frames: [
        { at: 0, rotate: 0 },
        { at: 1, rotate: 360 },
      ],
    },
  });
}

const TONE_TEXT: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  accent: "text-accent",
  muted: "text-textMuted",
};

export function toneText(tone: Tone): string {
  return TONE_TEXT[tone];
}

export function formatShortLabel(value: CopyFormat): string {
  return value === "markdown" ? "MD" : value.toUpperCase();
}

export function formatFullLabel(value: CopyFormat): string {
  return value === "markdown" ? "Markdown" : value.toUpperCase();
}

export function shareIconName(share: ShareItem): IconName {
  if (share.kind === "link") return "link";
  if (share.kind === "text") {
    if (share.textType === "markdown") return "markdown";
    if (share.textType === "source_code") return "code";
    return "text";
  }
  return fileIconName(share.mime);
}

export function toolButton(
  key: string,
  name: IconName,
  tooltip: string,
  onClick: () => void | Promise<unknown>,
  options: {
    disabled?: boolean;
    spin?: boolean;
    active?: boolean;
    size?: number;
    box?: number;
  } = {},
): VNode {
  const iconSize = options.size ?? 14;
  const box = options.box ?? 26;
  return h(
    "ButtonBase",
    {
      key,
      width: box,
      height: box,
      center: true,
      label: tooltip,
      tooltip,
      disabled: options.disabled ?? false,
      tw: `rounded-lg shrink-0 focus-visible:bg-surfacePressed ${
        options.disabled
          ? "opacity-35"
          : options.active
            ? "cursor-pointer bg-surfaceHover hover:bg-surfacePressed"
            : "cursor-pointer hover:bg-surfaceHover active:bg-surfacePressed"
      }`,
      ...(options.disabled ? {} : { onClick }),
    },
    options.spin
      ? spinIcon(iconSize)
      : Icon(name, iconSize, options.active ? brand() : "textMuted"),
  );
}

export function shareContextMenu(share: ShareItem) {
  const items: Record<string, unknown>[] = [
    { label: tr("复制链接", "Copy link"), onClick: () => void copyShare(share) },
    {
      label: tr("复制为", "Copy as"),
      items: COPY_FORMATS.map((fmt) => ({
        label: formatFullLabel(fmt),
        onClick: () => void copyShare(share, fmt),
      })),
    },
    ...(store.support.share
      ? [
          {
            label: tr("系统分享…", "Share…"),
            onClick: () => void shareNative(share.url, share.title),
          },
        ]
      : []),
    { label: tr("显示二维码", "Show QR code"), onClick: () => setQrFor(share.url) },
    { label: tr("在浏览器中打开", "Open in browser"), onClick: () => openUrl(share.url) },
  ];
  if (canDeleteShare(share)) {
    items.push(
      { separator: true },
      {
        label: tr("从 S.EE 永久删除…", "Delete from S.EE…"),
        onClick: () => setConfirmDelete(share),
      },
    );
  }
  return items;
}

export function shareAvatar(share: ShareItem, size: number, darkSurface = false): VNode {
  const thumb = takeThumb(share.url);
  if (thumb) {
    return h("Image", {
      src: thumb,
      width: size,
      height: size,
      radius: 7,
      fit: "cover",
      shrink: 0,
    });
  }
  return h(
    "Box",
    {
      width: size,
      height: size,
      radius: 7,
      background: darkSurface ? "#ffffff14" : "surface",
      borderWidth: 1,
      borderColor: darkSurface ? "#ffffff1a" : "border",
      center: true,
      shrink: 0,
    },
    Icon(shareIconName(share), Math.round(size * 0.54), darkSurface ? "#ffffffb3" : "textMuted"),
  );
}

export function shareListRow(share: ShareItem, compact: boolean): VNode {
  const drag = formatShare(store.copyFormat, share);
  const subParts = [share.meta, share.createdAt ? ago(share.createdAt, store.lang) : ""].filter(
    Boolean,
  );
  const primaryText = compact ? { textColor: "#ffffff" } : {};
  const mutedText = compact ? { textColor: "#ffffff8c" } : {};
  return h(
    "ButtonBase",
    {
      key: share.id,
      height: compact ? 42 : 46,
      fillWidth: true,
      radius: 9,
      paddingX: compact ? 6 : 8,
      label: share.title,
      tooltip: `${share.url}\n${tr("点击复制 · 右键更多操作", "Click to copy · Right-click for actions")}`,
      onClick: () => copyShare(share),
      contextMenu: shareContextMenu(share),
      dragData: { text: drag },
      tw: compact
        ? "cursor-pointer hover:bg-[#ffffff14] active:opacity-80"
        : "cursor-pointer hover:bg-surfaceHover active:opacity-80",
    },
    h(
      "Row",
      { tw: "items-center gap-2.5 size-full min-w-0" },
      shareAvatar(share, compact ? 26 : 30, compact),
      h(
        "Column",
        { tw: "flex-1 min-w-0 gap-0.5" },
        T(share.title || share.subtitle, {
          tw: "text-[12.5px] font-medium truncate",
          ...primaryText,
        }),
        T(share.subtitle, {
          tw: "text-[11px] text-textMuted font-mono truncate",
          ...mutedText,
        }),
      ),
      h(
        "Column",
        { tw: "items-end gap-0.5 shrink-0" },
        T(subParts[0] ?? " ", { tw: "text-[11px] text-textMuted tabular-nums", ...mutedText }),
        T(subParts[1] ?? " ", { tw: "text-[10.5px] text-textMuted tabular-nums", ...mutedText }),
      ),
    ),
  );
}

export function configView(): VNode {
  return h(
    "Column",
    { tw: "flex-1 size-full min-h-0 items-center justify-center gap-2 px-8 py-6" },
    Icon("share", 24, "textMuted"),
    T(tr("连接 S.EE", "Connect to S.EE"), { tw: "text-[14px] font-semibold text-center" }),
    T(
      tr(
        "在 S.EE 创建 API 令牌并填入设置，即可查看统计并通过菜单栏、刘海屏或右键分享。",
        "Create an API token in S.EE and add it in settings to view stats and share from the menu bar, notch, or right-click.",
      ),
      { tw: "text-[12px] text-textMuted text-center leading-snug" },
    ),
    h("Button", {
      text: tr("打开 S.EE 控制台", "Open S.EE console"),
      onClick: () => openUrl(SITE_URL),
      tw: "mt-2",
    }),
  );
}

export function panelFrame(child: VNode): VNode {
  return h(
    "Column",
    {
      preferredWidth: PANEL_WIDTH,
      preferredHeight: PANEL_HEIGHT,
      safeArea: true,
      tw: "size-full min-w-0 min-h-0 text-text",
    },
    child,
  );
}
