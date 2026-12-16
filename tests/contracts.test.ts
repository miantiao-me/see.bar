import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vite-plus/test";
import manifest from "../manifest.ts";
import { DIRECT_UPLOAD_LIMIT, fetchWithTimeout, getApi, uploadStreaming } from "../src/api/see.ts";
import { renderBar } from "../src/build/manifest.ts";
import { stopThemeWatch } from "../src/config/theme.ts";
import worker from "../src/index.ts";
import { deleteShare, setListTab, setToken, stop } from "../src/state/account.ts";
import { setDraft } from "../src/state/composer.ts";
import {
  clearToast,
  openUrl,
  setConfirmDelete,
  setLang,
  setQrFor,
  setRange,
  showToast,
  store,
  syncInputs,
} from "../src/state/store.ts";
import { thumbs, visibleThumbUrls } from "../src/state/thumbs.ts";
import { captureAndUpload, dismissBatch } from "../src/state/upload.ts";
import { notchExpandedView, notchView } from "../src/ui/notch.ts";
import { panelView, shell } from "../src/ui/panel.ts";
import type { VNode } from "../src/ui/primitives.ts";
import { trayView } from "../src/ui/tray.ts";
import { widgetView } from "../src/ui/widget.ts";
import { host, nodes, requestURL, text } from "./helpers.ts";

const NATIVE_CONTROLS = new Set(["Button", "TextInput", "Select", "Segmented", "Dialog", "Toast"]);
const LABELED_CONTROLS = new Set([
  "ButtonBase",
  "SegmentedBase",
  "SelectBase",
  "TextInputBase",
  "ToggleBase",
  "Progress",
  "Chart",
]);
const FOCUSABLE_PARTS = new Set(["segment", "trigger", "closeButton"]);

function visibleTextOf(node: VNode): string {
  return nodes(node)
    .map((child) =>
      child.type === "Text" && typeof child.props?.text === "string" ? child.props.text : "",
    )
    .filter(Boolean)
    .join(" ")
    .trim();
}

function assertUiContracts(tree: VNode, context: string) {
  assert.equal(tree.type, "Themed", `${context}: root must be Themed`);
  const inner = (tree.children ?? []).find(
    (child): child is VNode =>
      typeof child === "object" && child !== null && child.type === "Column",
  );
  assert.equal(inner?.props?.safeArea, true, `${context}: inner Column must own safeArea`);

  for (const node of nodes(tree)) {
    assert.ok(!NATIVE_CONTROLS.has(node.type), `${context}: native control ${node.type}`);
    const props = node.props ?? {};
    const tw = typeof props.tw === "string" ? props.tw : "";

    if (LABELED_CONTROLS.has(node.type)) {
      assert.equal(
        typeof props.label === "string" && props.label.trim().length > 0,
        true,
        `${context}: ${node.type} missing label`,
      );
    }

    const isFocusable =
      node.type === "ButtonBase" ||
      node.type === "TextInputBase" ||
      node.type === "ToggleBase" ||
      (node.type === "Part" && typeof props.name === "string" && FOCUSABLE_PARTS.has(props.name));
    if (isFocusable) {
      assert.equal(
        typeof props.focusRingColor === "string" && props.focusRingColor.length > 0,
        true,
        `${context}: ${node.type} missing focusRingColor`,
      );
    }

    if (props.disabled === true) {
      assert.ok(!/\b(?:hover|active):/.test(tw), `${context}: disabled node has hover/active`);
      assert.equal(props.hover, undefined, `${context}: disabled node has hover prop`);
      assert.equal(props.pressed, undefined, `${context}: disabled node has pressed prop`);
      assert.equal(props.onClick, undefined, `${context}: disabled node keeps onClick`);
    }

    if (typeof props.tooltip === "string") {
      if (node.type === "Text" && props.text === props.tooltip) {
        assert.ok(
          props.tooltip.length > 14,
          `${context}: short Text repeats exact text as tooltip: ${props.tooltip}`,
        );
      }
      if (node.type === "ButtonBase") {
        const innerText = visibleTextOf(node);
        if (innerText && innerText === props.tooltip) {
          assert.fail(`${context}: ButtonBase repeats visible text as tooltip: ${innerText}`);
        }
      }
    }
  }
}

function assertWidgetStatic(widgetTree: VNode, context: string) {
  for (const node of nodes(widgetTree)) {
    if (node.type === "Chart" || node.type === "Progress") {
      assert.equal(
        typeof node.props?.label === "string" && node.props.label.trim().length > 0,
        true,
        `${context}: widget ${node.type} missing label`,
      );
    }
    for (const [key, value] of Object.entries(node.props ?? {})) {
      assert.notEqual(
        typeof value,
        "function",
        `${context}: widget node ${node.type} must not carry callback ${key}`,
      );
    }
  }
}

function assertNotchDarkContrast(tree: VNode, context: string) {
  for (const node of nodes(tree)) {
    if (node.type === "Text") {
      const color = node.props?.textColor;
      const label = typeof node.props?.text === "string" ? node.props.text : "";
      assert.equal(
        typeof color === "string" && color.startsWith("#"),
        true,
        `${context}: notch Text(${label}) must set explicit hex textColor`,
      );
    }
    if (node.type === "Icon") {
      const color = node.props?.textColor;
      const name = typeof node.props?.name === "string" ? node.props.name : "svg";
      assert.equal(
        typeof color === "string" && color.startsWith("#"),
        true,
        `${context}: notch Icon(${name}) must set explicit hex textColor`,
      );
    }
  }
}

function createDarkMedia(initial: boolean) {
  let listener: (() => void) | null = null;
  let removed = 0;
  const query = {
    matches: initial,
    addEventListener(_type: "change", fn: () => void) {
      listener = fn;
    },
    removeEventListener(_type: "change", fn: () => void) {
      if (listener === fn) {
        listener = null;
        removed++;
      }
    },
  };
  return {
    matchMedia: () => query,
    setDark(next: boolean) {
      query.matches = next;
      listener?.();
    },
    get removed() {
      return removed;
    },
  };
}

const originalFetch = globalThis.fetch;
const originalMatchMedia = (globalThis as { matchMedia?: unknown }).matchMedia;

beforeEach(() => {
  stopThemeWatch();
  host();
  stop();
  setToken("");
  setLang("en");
  syncInputs({ domain: "", auto_copy: true, private_upload: false });
  setRange("today");
  setListTab("recent");
  setDraft("");
  setQrFor("");
  setConfirmDelete(null);
  clearToast();
  dismissBatch();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {},
        readText: async () => "",
        read: async () => [],
        paste: async () => [],
      },
    },
  });
});

afterEach(() => {
  stop();
  stopThemeWatch();
  vi.useRealTimers();
  globalThis.fetch = originalFetch;
  if (originalMatchMedia === undefined) {
    delete (globalThis as { matchMedia?: unknown }).matchMedia;
  } else {
    (globalThis as { matchMedia?: unknown }).matchMedia = originalMatchMedia;
  }
  vi.unstubAllGlobals();
});

test("enforces UI contracts across unconfigured, populated, banner, QR, and English views", () => {
  const media = createDarkMedia(false);
  Object.assign(globalThis, { matchMedia: media.matchMedia });
  Object.assign($metrix, {
    platform: "darwin",
    settings: { open: () => {} },
  });

  // Unconfigured state in English and Chinese
  for (const lang of ["en", "zh"] as const) {
    setLang(lang);
    const panel = panelView();
    assertUiContracts(panel, `unconfigured-${lang}`);
    const w = widgetView();
    assertWidgetStatic(w.small, `unconfigured-small-${lang}`);
    assertWidgetStatic(w.medium, `unconfigured-medium-${lang}`);
    assertWidgetStatic(w.large, `unconfigured-large-${lang}`);
  }
  setLang("en");
  assert.match(text(panelView()), /Connect to S\.EE/);
  assert.match(text(widgetView().small), /Not connected/);

  // Populated English state with high-contrast light banner, QR preview + Escape, storage limit 0, tray listErrors
  setToken("contract-token");
  const nowSec = Math.floor(Date.now() / 1000);
  store.account.usage = {
    api_count_day: 950,
    api_count_day_limit: 1000,
    link_count_day: 4,
    text_count_day: 1,
    upload_count_day: 2,
    storage_usage_mb: "12.5",
    storage_usage_limit_mb: "0",
    file_count: 5,
  };
  store.account.links = [
    {
      domain: "s.ee",
      short_url: "https://s.ee/demo",
      slug: "demo",
      target_url: "https://example.com",
      title: "Demo link",
      visit_count: 25,
      created_at: nowSec,
    },
  ];
  store.account.updatedAt = Date.now();
  showToast("Saved", "success");
  setQrFor("https://s.ee/demo");

  const populatedPanel = panelView();
  assertUiContracts(populatedPanel, "populated-light-en");

  // Status banner uses >=4.5:1 light theme danger/warning colors (#b42318 / #9a5b00)
  const banner = nodes(populatedPanel).find((n) => n.props?.key === "status-banner");
  assert.ok(banner);
  assert.ok(nodes(banner).some((n) => n.props?.textColor === "#b42318"));

  store.account.usage.api_count_day = 800;
  const warnBanner = nodes(panelView()).find((n) => n.props?.key === "status-banner");
  assert.ok(warnBanner);
  assert.ok(nodes(warnBanner).some((n) => n.props?.textColor === "#9a5b00"));

  // Escape closes QR preview card and does not register Escape once closed
  const shellNode = shell();
  const escape = (shellNode.props?.shortcuts as Record<string, () => void>)?.Escape;
  assert.equal(typeof escape, "function");
  escape();
  assert.equal(store.qrFor, "");
  assert.equal((shell().props?.shortcuts as Record<string, unknown>)?.Escape, undefined);

  // Widget omits "/ 0 MB" when limitMb is 0, and checks listErrors.links in tray
  const macWidgets = widgetView();
  assertWidgetStatic(macWidgets.small, "mac-small");
  assertWidgetStatic(macWidgets.medium, "mac-medium");
  assertWidgetStatic(macWidgets.large, "mac-large");
  assert.doesNotMatch(text(macWidgets.large), /\/ 0 MB/);

  store.account.listErrors.links = "offline";
  assert.match(trayView().tooltip, /— visits/);

  // Windows swaps wide small card and square medium card
  Object.assign($metrix, { platform: "windows" });
  const winWidgets = widgetView();
  assertWidgetStatic(winWidgets.small, "win-small");
  assertWidgetStatic(winWidgets.medium, "win-medium");
  assert.match(text(winWidgets.small), /Links & shares/);
  assert.ok(!text(winWidgets.medium).includes("Links & shares"));
});

test("supports light -> dark -> light roundtrip and cleans up listeners, thumbs and requests on stop", async () => {
  const media = createDarkMedia(false);
  let invalidations = 0;
  Object.assign(globalThis, { matchMedia: media.matchMedia });
  Object.assign($metrix, {
    platform: "darwin",
    invalidate: () => {
      invalidations++;
    },
  });

  setToken("theme-token");
  const light1 = panelView();
  assert.equal(light1.props?.theme, "white");
  assert.equal(light1.props?.background, "#f4f8f7");

  media.setDark(true);
  assert.equal(invalidations, 1);
  const dark = panelView();
  assert.equal(dark.props?.theme, "vantablack");
  assert.equal(dark.props?.background, "#101816");
  assertUiContracts(dark, "dark-populated");

  media.setDark(false);
  assert.equal(invalidations, 2);
  const light2 = panelView();
  assert.equal(light2.props?.theme, "white");
  assert.equal(light2.props?.background, "#f4f8f7");

  // Pending deleteShare + cached thumb are both cleaned up on lifecycle stop
  let deleteSignal: AbortSignal | undefined;
  globalThis.fetch = (_url, init) => {
    deleteSignal = init?.signal ?? undefined;
    return new Promise((_resolve, reject) =>
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
    );
  };
  thumbs.set("https://i.see.you/a.png", "metrix-image://1");
  const deleting = deleteShare({
    id: "link:s.ee/a",
    kind: "link",
    title: "A",
    url: "https://s.ee/a",
    subtitle: "s.ee/a",
    meta: "",
    createdAt: Date.now(),
    domain: "s.ee",
    slug: "a",
  });

  await worker.event("lifecycle", { type: "stop" });
  await deleting;
  assert.equal(deleteSignal?.aborted, true);
  assert.equal(thumbs.size, 0);
  assert.equal(media.removed, 1);
  media.setDark(true);
  assert.equal(invalidations, 2);
});

test("enforces fetch timeouts on headers and body reads, and aborts 429 retry wait immediately", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  // 1) Stalled body read times out cleanly
  globalThis.fetch = async (_url, init) =>
    new Response(
      new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener("abort", () => controller.error(new Error("timeout")), {
            once: true,
          });
        },
      }),
    );
  const bodyOutcome = fetchWithTimeout("https://s.ee/api/v1/usage", {}, 50, "en").then(
    () => "unexpected",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  await vi.advanceTimersByTimeAsync(60);
  assert.match(await bodyOutcome, /timed out/i);
  assert.equal(vi.getTimerCount(), 0);

  // 2) 429 900ms backoff aborts immediately when signal cancels
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    return Response.json({ code: 429, message: "rate limited" }, { status: 429 });
  };
  const ctl = new AbortController();
  const retryPromise = getApi("tok", "en", "/usage", { signal: ctl.signal }).then(
    () => "unexpected",
    () => "aborted",
  );
  await vi.advanceTimersByTimeAsync(10);
  assert.equal(attempts, 1);
  ctl.abort(new Error("stop"));
  assert.equal(await retryPromise, "aborted");
  assert.equal(attempts, 1);
  assert.equal(vi.getTimerCount(), 0);
});

test("hides notch completely on Linux and skips notch thumbnail references", async () => {
  let imageLoads = 0;
  store.support.image = true;
  Object.assign($metrix, {
    platform: "linux",
    outputs: () => ({ notch: "expanded" as const }),
    image: {
      load: async () => {
        imageLoads++;
        return { src: "metrix-image://x", width: 32, height: 32, format: "png" as const };
      },
    },
  });
  setToken("linux-token");
  setListTab("top");
  store.account.files = [
    {
      file_id: 1,
      filename: "pic.png",
      size: 1024,
      url: "https://i.see.you/pic.png",
      mime_type: "image/png",
      created_at: Math.floor(Date.now() / 1000),
    },
  ];

  assert.equal(notchView(), undefined);
  const rendered = worker.render({ inputs: { lang: "en" } });
  assert.equal("notch" in rendered, false);
  assert.equal(visibleThumbUrls().size, 0);
  await worker.event("outputs", {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(imageLoads, 0);
});

test("rejects unsafe openUrl protocols/credentials and cross-origin TUS upload URLs", async () => {
  const opened: string[] = [];
  Object.assign($metrix, {
    openURL: (url: string) => opened.push(url),
  });

  for (const bad of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "data:text/html,<h1>x</h1>",
    "https://user:pass@s.ee/secret",
    "not a url",
  ]) {
    openUrl(bad);
  }
  openUrl("https://s.ee/safe");
  assert.deepEqual(opened, ["https://s.ee/safe"]);

  // Cross-origin TUS upload_url must be rejected without sending Authorization to third-party host
  const sentUrls: string[] = [];
  globalThis.fetch = async (url) => {
    const target = requestURL(url);
    sentUrls.push(target);
    if (target.endsWith("/file/large-file/create")) {
      return Response.json({
        code: 200,
        data: { upload_id: "u-bad", upload_url: "https://evil.example/upload/u-bad" },
      });
    }
    return new Response(null, { status: 204 });
  };
  await assert.rejects(
    uploadStreaming(
      "secret-token",
      "en",
      {
        name: "big.bin",
        size: DIRECT_UPLOAD_LIMIT + 1024,
        mime: "application/octet-stream",
        retryable: false,
        read: async ({ length }) => new Uint8Array(length),
      },
      { isPrivate: false },
      () => {},
      new AbortController().signal,
    ),
    /Invalid upload URL/,
  );
  assert.deepEqual(sentUrls, ["https://s.ee/api/v1/file/large-file/create"]);
});

test("maintains dark-surface contrast in notch even in light theme and opens panel on QR/Delete actions", () => {
  const media = createDarkMedia(false);
  Object.assign(globalThis, { matchMedia: media.matchMedia });
  let panelOpens = 0;
  Object.assign($metrix, {
    platform: "darwin",
    panel: {
      open: async () => {
        panelOpens++;
        return { open: true };
      },
    },
  });

  // Unconfigured notch in light system theme
  setToken("");
  assertNotchDarkContrast(notchExpandedView(), "notch-unconfigured-light");

  // Populated notch with upload progress and failure cards in light system theme
  setToken("notch-token");
  const nowSec = Math.floor(Date.now() / 1000);
  store.account.links = [
    {
      domain: "s.ee",
      short_url: "https://s.ee/notch1",
      slug: "notch1",
      target_url: "https://example.com",
      title: "Notch Item",
      visit_count: 5,
      created_at: nowSec,
    },
  ];
  const expanded = notchExpandedView();
  assertNotchDarkContrast(expanded, "notch-idle-light");

  // Right-click QR code and Delete from notch must open panel
  const row = nodes(expanded).find((n) => n.props?.label === "Notch Item")!;
  const menu = row.props?.contextMenu as { label?: string; onClick?: () => void }[];
  menu.find((m) => m.label === "Show QR code")!.onClick!();
  assert.equal(store.qrFor, "https://s.ee/notch1");
  assert.equal(panelOpens, 1);

  menu.find((m) => m.label === "Delete from S.EE…")!.onClick!();
  assert.equal(store.confirmDelete?.slug, "notch1");
  assert.equal(panelOpens, 2);

  // Upload progress card and failed result card in notch keep explicit light-on-dark colors
  const ctl = new AbortController();
  store.batch = {
    id: "b1",
    controller: ctl,
    phase: "uploading",
    error: "",
    items: [
      {
        id: 0,
        name: "a.png",
        size: 100,
        mime: "image/png",
        source: {
          name: "a.png",
          size: 100,
          mime: "image/png",
          retryable: true,
          read: async () => new Uint8Array(100),
        },
        retryable: true,
        sent: 50,
        status: "uploading",
      },
      {
        id: 1,
        name: "b.png",
        size: 100,
        mime: "image/png",
        source: {
          name: "b.png",
          size: 100,
          mime: "image/png",
          retryable: true,
          read: async () => new Uint8Array(100),
        },
        retryable: true,
        sent: 0,
        status: "queued",
      },
    ],
    records: [],
    total: 200,
    copied: "",
    expiresAt: Date.now() + 60_000,
  };
  assertNotchDarkContrast(notchExpandedView(), "notch-uploading-light");

  store.batch.phase = "done";
  store.batch.outcome = "failed";
  store.batch.items[0]!.status = "failed";
  store.batch.items[0]!.error = "Upload error";
  store.batch.items[1]!.status = "failed";
  store.batch.items[1]!.error = "Second error";
  assertNotchDarkContrast(notchExpandedView(), "notch-failed-light");
});

test("prevents concurrent captureAndUpload re-entry and drops stale capture after token switch", async () => {
  setToken("cap-1");
  let resolveCapture!: (value: ArrayBuffer | null) => void;
  let captureCalls = 0;
  Object.assign($metrix, {
    system: () => {
      captureCalls++;
      return new Promise<ArrayBuffer | null>((resolve) => {
        resolveCapture = resolve;
      });
    },
  });
  let uploadCalls = 0;
  globalThis.fetch = async () => {
    uploadCalls++;
    return Response.json({ code: 200, data: {} });
  };

  const first = captureAndUpload();
  const second = captureAndUpload();
  await second;
  assert.equal(captureCalls, 1);

  setToken("cap-2");
  resolveCapture(new Uint8Array([1, 2, 3]).buffer);
  await first;
  assert.equal(uploadCalls, 0);
});

test("renders manifest with min-app-version 0.4.7 and version 0.4.1", () => {
  const xml = renderBar(manifest, "export default {};");
  assert.match(xml, /min-app-version="0\.4\.7"/);
  assert.match(xml, /version="0\.4\.1"/);
});
