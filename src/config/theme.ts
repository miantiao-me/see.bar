export const SITE_URL = "https://s.ee";
export const PANEL_WIDTH = 360;
export const PANEL_HEIGHT = 560;
export const NOTCH_STAGE_HEIGHT = 92;

// Official https://s.ee/zh-CN/ CSS palette tokens:
// :root -> --primary-green: #047857, --light-green: #d1fae5
// .dark -> --primary-green: #34d399, --light-green: #34d39926, --chart-2: #00bb7f
const BRAND_LIGHT = "#047857";
const BRAND_LIGHT_TINT = "#d1fae5";
const BRAND_LIGHT_BAR = "#0478571f";
export const BRAND_DARK = "#34d399";
const BRAND_DARK_TINT = "#34d39926";
const BRAND_CHART_DARK = "#00bb7f";
const BRAND_BTN_DARK = "#059669";

interface DarkQuery {
  matches: boolean;
  addEventListener?: (type: "change", listener: () => void) => void;
}

let darkQuery: DarkQuery | null | undefined;

export function prefersDark(): boolean {
  if (darkQuery === undefined) {
    const media = (globalThis as { matchMedia?: (query: string) => DarkQuery }).matchMedia;
    darkQuery = media ? media("(prefers-color-scheme: dark)") : null;
    darkQuery?.addEventListener?.("change", () => $metrix.invalidate());
  }
  return darkQuery?.matches ?? true;
}

export const brand = () => (prefersDark() ? BRAND_DARK : BRAND_LIGHT);
export const brandTint = () => (prefersDark() ? BRAND_DARK_TINT : BRAND_LIGHT_TINT);
export const brandBar = () => (prefersDark() ? BRAND_DARK_TINT : BRAND_LIGHT_BAR);
export const brandFill = () => (prefersDark() ? BRAND_CHART_DARK : BRAND_LIGHT);
export const brandButtonBg = () => (prefersDark() ? BRAND_BTN_DARK : BRAND_LIGHT);

export const ICON_NAMES = {
  refresh: "ri:refresh-line",
  external: "ri:external-link-line",
  upload: "ri:upload-cloud-2-line",
  link: "ri:link",
  text: "ri:file-text-line",
  code: "ri:code-s-slash-line",
  markdown: "ri:markdown-line",
  file: "ri:file-line",
  fileImage: "ri:image-line",
  fileVideo: "ri:film-line",
  fileAudio: "ri:music-2-line",
  filePdf: "ri:file-pdf-2-line",
  fileZip: "ri:file-zip-line",
  copy: "ri:file-copy-line",
  check: "ri:check-line",
  checkCircle: "ri:checkbox-circle-line",
  alert: "ri:error-warning-line",
  warning: "ri:alert-line",
  close: "ri:close-line",
  closeCircle: "ri:close-circle-line",
  share: "ri:share-line",
  clipboard: "ri:clipboard-line",
  qr: "ri:qr-code-line",
  crop: "ri:crop-line",
  pin: "ri:pushpin-line",
  pinFill: "ri:pushpin-fill",
  lock: "ri:lock-fill",
  unlock: "ri:lock-unlock-line",
  barChart: "ri:bar-chart-2-line",
} as const;

export type IconName = keyof typeof ICON_NAMES;

export const SEE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">' +
  '<path fill="currentColor" d="M12 2C7.55 2 4.55 5.4 4.35 10.4 9.35 10.2 12 7.55 12 2ZM22 12c0-4.45-3.4-7.45-8.4-7.65C13.8 9.35 16.45 12 22 12ZM12 22c4.45 0 7.45-3.4 7.65-8.4-5 .2-7.65 2.85-7.65 8.4ZM2 12c0 4.45 3.4 7.45 8.4 7.65C10.2 14.65 7.55 12 2 12Z"/>' +
  "</svg>";

export function progressRingSvg(value: number): string {
  const circumference = 50.265;
  const amount = Math.min(1, Math.max(0, value)) * circumference;
  const arc =
    amount > 0
      ? `<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${amount.toFixed(2)} ${circumference}" transform="rotate(-90 10 10)"/>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" opacity=".32" stroke-width="2.2"/>${arc}</svg>`;
}

export function fileIconName(mime?: string): IconName {
  if (!mime) return "file";
  if (mime.startsWith("image/")) return "fileImage";
  if (mime.startsWith("video/")) return "fileVideo";
  if (mime.startsWith("audio/")) return "fileAudio";
  if (mime === "application/pdf") return "filePdf";
  if (/zip|gzip|tar|7z|rar/.test(mime)) return "fileZip";
  if (/^text\/|json|xml|yaml/.test(mime)) return "text";
  return "file";
}
