import {
  BRAND_DARK,
  ICON_NAMES,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  SITE_URL,
  brand,
  prefersDark,
  brandButtonBg,
  brandButtonInk,
  danger,
  paper,
  muted,
  brandBar,
  rule,
  warning,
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
import { openQrFor, openUrl, setConfirmDelete, setQrFor, store, tr } from "../state/store.ts";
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
  get success() {
    return `text-[${brand()}]`;
  },
  get warning() {
    return `text-[${warning()}]`;
  },
  get danger() {
    return `text-[${danger()}]`;
  },
  get accent() {
    return `text-[${brand()}]`;
  },
  get muted() {
    return `text-[${muted()}]`;
  },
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
    compact?: boolean;
  } = {},
): VNode {
  const iconSize = options.size ?? 14;
  const box = options.box ?? 28;
  const accent = options.compact ? BRAND_DARK : brand();
  const ink = options.compact ? "#ffffffcc" : muted();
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
      focusRingColor: accent,
      tw: `rounded-lg shrink-0 ${
        options.disabled
          ? "opacity-35"
          : options.active
            ? `cursor-pointer bg-[${accent}]/15 hover:bg-[${accent}]/25 active:opacity-75`
            : "cursor-pointer hover:bg-text/10 active:bg-text/15"
      }`,
      ...(options.disabled ? {} : { onClick }),
    },
    options.spin ? spinIcon(iconSize, ink) : Icon(name, iconSize, options.active ? accent : ink),
  );
}

export function shareContextMenu(share: ShareItem, fromNotch = false) {
  const openPanelIfNotch = () => {
    if (fromNotch) void $metrix.panel?.open?.().catch(() => undefined);
  };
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
    {
      label: tr("显示二维码", "Show QR code"),
      onClick: () => {
        if (fromNotch) openQrFor(share.url);
        else setQrFor(share.url);
        openPanelIfNotch();
      },
    },
    { label: tr("在浏览器中打开", "Open in browser"), onClick: () => openUrl(share.url) },
  ];
  if (canDeleteShare(share)) {
    items.push(
      { separator: true },
      {
        label: tr("从 S.EE 永久删除…", "Delete from S.EE…"),
        onClick: () => {
          setConfirmDelete(share);
          openPanelIfNotch();
        },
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
      background: darkSurface ? "#ffffff14" : brandBar(),
      borderWidth: 1,
      borderColor: darkSurface ? "#ffffff1a" : "#00000000",
      center: true,
      shrink: 0,
    },
    Icon(shareIconName(share), Math.round(size * 0.54), darkSurface ? "#ffffffb3" : brand()),
  );
}

export function shareListRow(share: ShareItem, compact: boolean): VNode {
  const drag = formatShare(store.copyFormat, share);
  const subParts = [share.meta, share.createdAt ? ago(share.createdAt, store.lang) : ""].filter(
    Boolean,
  );
  const primaryText = compact ? { textColor: "#ffffff" } : {};
  const mutedText = { textColor: compact ? "#ffffffc8" : muted() };
  return h(
    "ButtonBase",
    {
      key: share.id,
      height: compact ? 42 : 46,
      fillWidth: true,
      radius: 9,
      paddingX: compact ? 6 : 8,
      focusRingColor: compact ? BRAND_DARK : brand(),
      label: share.title,
      tooltip: `${share.url}\n${tr("点击复制 · 右键更多操作", "Click to copy · Right-click for actions")}`,
      onClick: () => copyShare(share),
      contextMenu: shareContextMenu(share, compact),
      dragData: { text: drag },
      tw: compact
        ? "cursor-pointer hover:bg-[#ffffff14] active:opacity-80"
        : "cursor-pointer hover:bg-text/10 focus-visible:bg-text/15 active:opacity-80",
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
          tw: "text-[11px] font-mono truncate",
          ...mutedText,
        }),
      ),
      h(
        "Column",
        { tw: "items-end gap-0.5 shrink-0 max-w-[96px]" },
        T(subParts[0] ?? " ", {
          tw: "text-[11px] tabular-nums truncate",
          ...mutedText,
        }),
        T(subParts[1] ?? " ", {
          tw: "text-[10.5px] tabular-nums truncate",
          ...mutedText,
        }),
      ),
    ),
  );
}

export function actionButton(
  label: string,
  onClick: () => unknown,
  options: {
    icon?: IconName;
    tone?: "primary" | "danger";
    autoFocus?: boolean;
    compact?: boolean;
  } = {},
): VNode {
  const accent = options.compact ? BRAND_DARK : brandButtonBg();
  const primaryInk = options.compact ? "#052e24" : brandButtonInk();
  const secondaryInk = options.compact ? "#ffffff" : muted();
  const ink =
    options.tone === "danger" ? "#ffffff" : options.tone === "primary" ? primaryInk : secondaryInk;
  const background =
    options.tone === "danger" ? "#b42335" : options.tone === "primary" ? accent : "transparent";
  return h(
    "ButtonBase",
    {
      label,
      onClick,
      ...(options.autoFocus ? { autoFocus: true } : {}),
      focusRingColor: accent,
      background,
      borderWidth: 1,
      borderColor: options.tone ? "transparent" : options.compact ? "#ffffff40" : rule(),
      tw: "flex-row items-center justify-center gap-1.5 h-8 px-3 rounded-lg cursor-pointer hover:opacity-85 active:opacity-70",
    },
    options.icon ? Icon(options.icon, 14, ink) : null,
    T(label, { textColor: ink, tw: "text-[12px] font-semibold" }),
  );
}

export function configView(compact = false): VNode {
  const actions = [
    $metrix.settings &&
      actionButton(
        tr("打开设置", "Open Settings"),
        () => $metrix.settings?.open({ section: "inputs" }),
        { icon: "settings", tone: "primary", compact },
      ),
    actionButton(tr("打开 S.EE 控制台", "Open S.EE console"), () => openUrl(SITE_URL), {
      icon: "external",
      tone: $metrix.settings ? undefined : "primary",
      compact,
    }),
  ];
  return h(
    "Column",
    {
      tw: compact
        ? "w-full items-center gap-3 px-4 py-3"
        : "flex-1 size-full min-h-0 items-center justify-center gap-2 px-6 py-4",
    },
    !compact && Icon("share", 24, brand()),
    !compact &&
      T(tr("连接 S.EE", "Connect to S.EE"), { tw: "text-[14px] font-semibold text-center" }),
    T(
      tr(
        "在 S.EE 控制台创建 API 令牌，然后填入看板设置。",
        "Create an API token in the S.EE console and enter it in dashboard settings.",
      ),
      {
        tw: "text-[12px] text-center leading-snug",
        maxWidth: 340,
        wrap: true,
        textColor: compact ? "#d4d4d8" : muted(),
      },
    ),
    h("Row", { tw: "w-full flex-wrap gap-2 justify-center items-center pt-1" }, ...actions),
  );
}

export function panelFrame(child: VNode): VNode {
  return h(
    "Themed",
    {
      theme: prefersDark() ? "vantablack" : "white",
      preferredWidth: PANEL_WIDTH,
      preferredHeight: store.token ? PANEL_HEIGHT : 264,

      background: paper(),
      tw: "size-full min-w-0 min-h-0 text-text",
    },
    h("Column", { safeArea: true, tw: "size-full min-w-0 min-h-0" }, child),
  );
}
