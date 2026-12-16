export type Lang = "zh" | "en";

export interface WorkerEnv {
  inputs: Record<string, unknown>;
  reason?: string;
  viewport?: {
    width: number;
    height: number;
    titleBar: { height: number; left: number; right: number };
  };
}

function isZhLocale(locale: string): boolean {
  return /^zh(?:$|[-_](?:hans|cn|sg|hant|tw|hk|mo))/i.test(locale.trim());
}

/** Seed synchronously from navigator.languages so the first frame never flashes English on zh hosts. */
function detectLanguage(): Lang {
  if (typeof navigator === "undefined") return "en";
  const tags = Array.isArray(navigator.languages)
    ? navigator.languages
    : typeof navigator.language === "string"
      ? [navigator.language]
      : [];
  for (const tag of tags) {
    const value = String(tag);
    if (isZhLocale(value)) return "zh";
    if (/^en(?:$|[-_])/i.test(value)) return "en";
  }
  return "en";
}

let appLang: Lang = detectLanguage();

export async function initLanguage(): Promise<void> {
  try {
    if (await $metrix.caniuse?.("app.locale")) {
      const locale = await $metrix.system("app.locale");
      const next: Lang = typeof locale === "string" && isZhLocale(locale) ? "zh" : "en";
      if (next !== appLang) {
        appLang = next;
        $metrix.invalidate();
      }
    }
  } catch {
    // Keep pre-warmed navigator language if host locale fails.
  }
}

export function resolveLang(env: WorkerEnv): Lang {
  const value = env.inputs.lang;
  return value === "zh" || value === "en" ? value : appLang;
}

export function t(lang: Lang, zh: string, en: string): string {
  return lang === "zh" ? zh : en;
}
