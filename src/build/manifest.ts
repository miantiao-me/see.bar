export interface BarInput {
  name: string;
  type: "string" | "integer" | "number" | "bool" | "secret" | "file" | "select" | "shortcut";
  label?: string;
  default?: string | number | boolean;
  placeholder?: string;
  help?: string;
  required?: boolean;
  zh?: { label?: string; help?: string; placeholder?: string };
  options?: { value: string; label: string; zh?: string }[];
}

export interface BarFileAction {
  id: string;
  title: string;
  extensions?: string;
  directory?: boolean;
  min?: number;
  max?: number;
  menu?: "top-level" | "submenu";
  locales?: Record<string, string>;
}

export interface BarSelectionAction {
  id: string;
  title: string;
  match?: "any" | "word" | "url" | "email" | "code";
  present?: "popover" | "none";
  locales?: Record<string, string>;
}

export interface BarShareAction {
  id: string;
  title: string;
  types?: string;
  max?: number;
  locales?: Record<string, string>;
}

export interface BarManifest {
  id: string;
  title: string;
  version?: string;
  minAppVersion?: string;
  description?: string;
  locales?: Record<string, { title?: string; description?: string }>;
  icon?: string;
  category?: string;
  refresh?: string;
  material?: "glass" | "solid";
  placements?: string;
  openMode?: "flyout" | "dialog" | "window";
  windowStyle?: "standard" | "immersive";
  widget?: boolean;
  notch?: boolean;
  homepage?: string;
  license?: string;
  permissions?: {
    network?: string[];
    file?: string[];
  };
  inputs?: BarInput[];
  fileActions?: BarFileAction[];
  selectionActions?: BarSelectionAction[];
  shareActions?: BarShareAction[];
  docs?: string;
  docsLocales?: Record<string, string>;
  apis?: string[];
  workload?: "standard" | "compute";
}

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function cdata(value: string): string {
  return value.replaceAll("]]>", "]]]]><![CDATA[>");
}

export function renderBar(manifest: BarManifest, script: string): string {
  const attrs: [string, string | undefined][] = [
    ["protocol-version", "0"],
    ["min-app-version", manifest.minAppVersion],
    ["id", manifest.id],
    ["title", manifest.title],
    ["version", manifest.version],
    ["description", manifest.description],
    ["icon", manifest.icon],
    ["category", manifest.category],
    ["refresh", manifest.refresh],
    ["material", manifest.material],
    ["placements", manifest.placements],
    ["open-mode", manifest.openMode],
    ["window-style", manifest.windowStyle],
    ["widget", manifest.widget ? "true" : undefined],
    ["notch", manifest.notch ? "true" : undefined],
    ["homepage", manifest.homepage],
    ["license", manifest.license],
  ];

  const rootAttrs = attrs
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([name, value]) => `${name}="${escapeAttr(value)}"`)
    .join(" ");

  const sections: string[] = [`<bar ${rootAttrs}>`];

  for (const [lang, locale] of Object.entries(manifest.locales ?? {})) {
    const parts = [
      `lang="${escapeAttr(lang)}"`,
      locale.title ? `title="${escapeAttr(locale.title)}"` : "",
      locale.description ? `description="${escapeAttr(locale.description)}"` : "",
    ]
      .filter(Boolean)
      .join(" ");
    sections.push(`  <locale ${parts} />`);
  }

  const network = manifest.permissions?.network ?? [];
  const files = manifest.permissions?.file ?? [];
  if (network.length || files.length) {
    sections.push(
      "  <permissions>",
      ...network.map((origin) => `    <network origin="${escapeAttr(origin)}" />`),
      ...files.map((path) => `    <file path="${escapeAttr(path)}" />`),
      "  </permissions>",
    );
  }

  if (manifest.inputs?.length) {
    const inputs = manifest.inputs.map((input) => {
      const inputAttrs = [
        `name="${escapeAttr(input.name)}"`,
        `type="${input.type}"`,
        input.label ? `label="${escapeAttr(input.label)}"` : "",
        input.default === undefined ? "" : `default="${escapeAttr(String(input.default))}"`,
        input.placeholder ? `placeholder="${escapeAttr(input.placeholder)}"` : "",
        input.help ? `help="${escapeAttr(input.help)}"` : "",
        input.required ? 'required="true"' : "",
      ]
        .filter(Boolean)
        .join(" ");
      const locale = Object.entries(input.zh ?? {})
        .map(([key, value]) => `${key}="${escapeAttr(value)}"`)
        .join(" ");
      const options = (input.options ?? []).map((option) => {
        const optionAttrs = `value="${escapeAttr(option.value)}" label="${escapeAttr(option.label)}"`;
        return option.zh
          ? `      <option ${optionAttrs}><locale lang="zh-Hans" label="${escapeAttr(option.zh)}" /></option>`
          : `      <option ${optionAttrs} />`;
      });
      if (!locale && !options.length) return `    <input ${inputAttrs} />`;
      const lines = [`    <input ${inputAttrs}>`];
      if (locale) lines.push(`      <locale lang="zh-Hans" ${locale} />`);
      return [...lines, ...options, "    </input>"].join("\n");
    });
    sections.push("  <inputs>", ...inputs, "  </inputs>");
  }

  if (manifest.fileActions?.length) {
    const actions = manifest.fileActions.map((action) => {
      const actionAttrs = [
        `id="${escapeAttr(action.id)}"`,
        `title="${escapeAttr(action.title)}"`,
        action.menu ? `menu="${action.menu}"` : "",
        action.extensions ? `extensions="${escapeAttr(action.extensions)}"` : "",
        action.directory ? 'directory="true"' : "",
        action.min === undefined ? "" : `min="${action.min}"`,
        action.max === undefined ? "" : `max="${action.max}"`,
      ]
        .filter(Boolean)
        .join(" ");
      const locales = Object.entries(action.locales ?? {}).map(
        ([lang, title]) =>
          `      <locale lang="${escapeAttr(lang)}" title="${escapeAttr(title)}" />`,
      );
      if (!locales.length) return `    <action ${actionAttrs} />`;
      return [`    <action ${actionAttrs}>`, ...locales, "    </action>"].join("\n");
    });
    sections.push("  <file-actions>", ...actions, "  </file-actions>");
  }

  if (manifest.selectionActions?.length) {
    const actions = manifest.selectionActions.map((action) => {
      const actionAttrs = [
        `id="${escapeAttr(action.id)}"`,
        `title="${escapeAttr(action.title)}"`,
        action.match ? `match="${action.match}"` : "",
        action.present ? `present="${action.present}"` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const locales = Object.entries(action.locales ?? {}).map(
        ([lang, title]) =>
          `      <locale lang="${escapeAttr(lang)}" title="${escapeAttr(title)}" />`,
      );
      if (!locales.length) return `    <action ${actionAttrs} />`;
      return [`    <action ${actionAttrs}>`, ...locales, "    </action>"].join("\n");
    });
    sections.push("  <selection-actions>", ...actions, "  </selection-actions>");
  }

  if (manifest.shareActions?.length) {
    const actions = manifest.shareActions.map((action) => {
      const actionAttrs = [
        `id="${escapeAttr(action.id)}"`,
        `title="${escapeAttr(action.title)}"`,
        action.types ? `types="${escapeAttr(action.types)}"` : "",
        action.max === undefined ? "" : `max="${action.max}"`,
      ]
        .filter(Boolean)
        .join(" ");
      const locales = Object.entries(action.locales ?? {}).map(
        ([lang, title]) =>
          `      <locale lang="${escapeAttr(lang)}" title="${escapeAttr(title)}" />`,
      );
      if (!locales.length) return `    <action ${actionAttrs} />`;
      return [`    <action ${actionAttrs}>`, ...locales, "    </action>"].join("\n");
    });
    sections.push("  <share-actions>", ...actions, "  </share-actions>");
  }

  if (manifest.docs) {
    const locales = Object.entries(manifest.docsLocales ?? {}).map(
      ([lang, text]) =>
        `    <locale lang="${escapeAttr(lang)}"><![CDATA[${cdata(text)}]]></locale>`,
    );
    sections.push(
      ...(locales.length
        ? [`  <docs><![CDATA[${cdata(manifest.docs)}]]>`, ...locales, "  </docs>"]
        : [`  <docs><![CDATA[${cdata(manifest.docs)}]]></docs>`]),
    );
  }

  const apis = manifest.apis?.length ? ` apis="${escapeAttr(manifest.apis.join(" "))}"` : "";
  const workload = manifest.workload ? ` workload="${manifest.workload}"` : "";
  sections.push(`  <script${apis}${workload}><![CDATA[${cdata(script)}]]></script>`, "</bar>", "");
  return sections.join("\n");
}

export const languageInput: BarInput = {
  name: "lang",
  type: "select",
  label: "Language",
  zh: { label: "语言" },
  default: "auto",
  options: [
    { value: "auto", label: "Follow Metrix.Bar", zh: "跟随 Metrix.Bar" },
    { value: "en", label: "English" },
    { value: "zh", label: "简体中文" },
  ],
};
