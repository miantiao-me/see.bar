import { languageInput, type BarManifest } from "./src/build/manifest.ts";

export const SEE_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#86efac"/><stop offset="1" stop-color="#2dd4bf"/>
  </linearGradient></defs>
  <path d="M12 2C7.55 2 4.55 5.4 4.35 10.4 9.35 10.2 12 7.55 12 2Z" fill="url(#g)"/>
  <path d="M22 12c0-4.45-3.4-7.45-8.4-7.65C13.8 9.35 16.45 12 22 12Z" fill="url(#g)"/>
  <path d="M12 22c4.45 0 7.45-3.4 7.65-8.4-5 .2-7.65 2.85-7.65 8.4Z" fill="url(#g)"/>
  <path d="M2 12c0 4.45 3.4 7.45 8.4 7.65C10.2 14.65 7.55 12 2 12Z" fill="url(#g)"/>
</svg>`;
const SEE_ICON = `data:image/svg+xml,${encodeURIComponent(SEE_MARK)}`;

const manifest: BarManifest = {
  id: "see",
  title: "S.EE",
  version: "0.4.1",
  minAppVersion: "0.4.7",
  description:
    "Track S.EE usage and share short links, text, and files from the menu bar, notch, or right-click.",
  locales: {
    "zh-Hans": {
      description: "查看 S.EE 统计与用量，通过菜单栏、刘海屏或右键快速分享短链、文本与文件。",
    },
  },
  icon: SEE_ICON,
  category: "utilities",
  refresh: "5m",
  material: "solid",
  openMode: "flyout",
  windowStyle: "standard",
  widget: true,
  notch: true,
  homepage: "https://github.com/miantiao-me/see.bar",
  license: "Apache-2.0",
  permissions: {
    network: [
      "https://s.ee",
      "https://files.seeusercontent.com",
      "https://i.see.you",
      "https://s2.loli.net",
      "https://esm.sh",
    ],
  },
  inputs: [
    languageInput,
    {
      name: "token",
      type: "secret",
      label: "API Token",
      help: "Create an API token in [S.EE](https://s.ee); a dedicated token is recommended.",
      required: true,
      zh: {
        label: "API 令牌",
        help: "在 [S.EE](https://s.ee) 控制台创建 API Token，建议单独创建一个看板专用令牌。",
      },
    },
    {
      name: "domain",
      type: "string",
      label: "Short link domain",
      placeholder: "s.ee",
      help: "Optional default domain for new short links. Uses `s.ee` when left empty.",
      zh: {
        label: "短链域名",
        placeholder: "s.ee",
        help: "可选，新建短链时使用的默认域名；留空使用 `s.ee`。",
      },
    },
    {
      name: "auto_copy",
      type: "bool",
      label: "Copy links after sharing",
      default: true,
      zh: {
        label: "分享后自动复制链接",
      },
    },
    {
      name: "private_upload",
      type: "bool",
      label: "Upload files as private",
      default: false,
      zh: {
        label: "默认上传为私有文件",
      },
    },
    {
      name: "captureShortcut",
      type: "shortcut",
      label: "Capture & upload shortcut",
      help: "Optional global shortcut to capture a screen region and upload it to S.EE.",
      zh: {
        label: "截图上传全局快捷键",
        help: "可选，设置全局快捷键随时截取屏幕区域并上传到 S.EE。",
      },
    },
  ],
  fileActions: [
    {
      id: "share",
      title: "Share via S.EE",
      menu: "top-level",
      extensions: "*",
      max: 256,
      locales: {
        "zh-Hans": "通过 S.EE 分享",
      },
    },
  ],
  selectionActions: [
    {
      id: "shorten-url",
      title: "Shorten with S.EE",
      match: "url",
      present: "none",
      locales: {
        "zh-Hans": "用 S.EE 缩短链接",
      },
    },
    {
      id: "share-text",
      title: "Share text via S.EE",
      match: "any",
      present: "none",
      locales: {
        "zh-Hans": "通过 S.EE 分享文本",
      },
    },
  ],
  shareActions: [
    {
      id: "share",
      title: "Share via S.EE",
      types: "url text image file",
      max: 256,
      locales: {
        "zh-Hans": "通过 S.EE 分享",
      },
    },
  ],
  apis: [
    "app",
    "background",
    "clipboard",
    "crypto",
    "desktop-capture",
    "dialog",
    "image",
    "intl",
    "localStorage",
    "match-media",
    "notification",
    "share",
    "shell",
    "shortcut",
  ],
  docs: `S.EE

View S.EE usage and link traffic, and share URLs, text snippets, screenshots, or files from the panel, menu bar, notch, or your file manager's right-click menu.

Usage
- Create an API token in S.EE and add it in settings (stored in the system keychain).
- Open the panel to check Today or Month shares, short link visits, storage usage, 14-day sharing activity, and switch between Recent shares and Top links.
- Paste a URL in the top bar (or open the panel with a URL on the clipboard) to shorten and copy it in one click; type text to share a text snippet, or toggle the lock button to upload files privately.
- Drop files, links, images, or text onto the panel, menu bar icon, or screen notch, press Cmd/Ctrl+V, capture a screen region, or right-click files in Finder / File Explorer ("Share via S.EE") to upload in the background.
- Right-click the menu bar icon to share the clipboard, pick files, or copy recent links; right-click any row to copy as URL, Markdown, or HTML, preview a QR code, or delete it from S.EE.

Data
- Quota, today/month counts, file totals, and storage usage come from S.EE /usage; recent lists and link visit rankings come from /links, /texts, and /files.
- Image thumbnails load from S.EE's file CDN origins (files.seeusercontent.com, i.see.you, s2.loli.net, s.ee) and stay cached locally.
- Files up to 4 MiB upload directly; larger files stream in chunks over TUS so large files upload without buffering the entire file in memory.
- Your API token is sent only to https://s.ee and is never written to local storage.`,
  docsLocales: {
    "zh-Hans": `S.EE · 统计看板与快捷分享

在一个面板里查看 S.EE 账户用量与热门短链访问统计，并通过菜单栏、刘海屏或文件管理器右键随时分享短链、文本、截图与文件。

使用
- 在 S.EE 控制台创建 API 令牌并填入设置（仅保存在系统钥匙串）。
- 打开看板可切换查看「今日 / 本月」分享数、短链访问与存储占用，配合近 14 天分享趋势柱状图，并在「最近 / 热门」列表之间一键切换。
- 在顶栏输入或自动预填剪贴板网址即可一键缩链并复制；输入普通文本可直接发布为文本分享，点击锁图标可临时切换私有文件上传。
- 支持拖入文件、图片、链接或文本到面板、菜单栏图标或刘海屏，按 Cmd/Ctrl+V 粘贴上传，截取屏幕区域上传，或在文件管理器中右键选择「通过 S.EE 分享」后台队列上传。
- 右键菜单栏图标可一键分享剪贴板、选择文件或复制最近链接；右键任意记录可复制为 URL / Markdown / HTML、查看二维码或永久删除。

口径
- 配额、今日与本月计数、文件数与存储占用来自 S.EE /usage；近期分享与热门短链排行来自 /links、/texts、/files。
- 历史图片缩略图通过 S.EE 官方文件 CDN（files.seeusercontent.com、i.see.you、s2.loli.net、s.ee）按需加载并缓存在本地。
- 4 MiB 以内文件直传，更大文件通过 TUS 流式分块上传，无需整文件读入内存。
- API 令牌仅发送至 https://s.ee，不会写入本地存储。`,
  },
};

export default manifest;
