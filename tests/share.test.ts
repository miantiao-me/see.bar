import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vite-plus/test";
import { DIRECT_UPLOAD_LIMIT, MiB } from "../src/api/see.ts";
import { bytesFile, extractTransferPayload } from "../src/domain/payload.ts";
import {
  buildQuotaAlert,
  formatShare,
  formatStorageMb,
  mergeRecentShares,
} from "../src/domain/stats.ts";
import worker from "../src/index.ts";
import { deleteShare, refresh, setListTab, setToken, stop } from "../src/state/account.ts";
import {
  draftKind,
  handleTransferDrop,
  setDraft,
  submitComposer,
  textTitle,
} from "../src/state/composer.ts";
import {
  clearToast,
  showToast,
  cycleCopyFormat,
  isPrivateUpload,
  setConfirmDelete,
  setCopyFormat,
  setLang,
  setPrivateUpload,
  setQrFor,
  setRange,
  store,
  syncInputs,
} from "../src/state/store.ts";
import { enrichRemoteThumbnails, thumbs } from "../src/state/thumbs.ts";
import { beginUpload, dismissBatch, isUploading } from "../src/state/upload.ts";
import { notchExpandedView, notchView } from "../src/ui/notch.ts";
import { shell } from "../src/ui/panel.ts";
import { trayView } from "../src/ui/tray.ts";
import { widgetView } from "../src/ui/widget.ts";
import { capture, click, find, host, nodes, requestURL, text } from "./helpers.ts";

const nowSec = Math.floor(Date.now() / 1000);

const sampleUsage = {
  api_count_day: 12,
  api_count_day_limit: 1000,
  api_count_month: 240,
  api_count_month_limit: 20000,
  link_count_day: 3,
  link_count_day_limit: 100,
  link_count_month: 42,
  link_count_month_limit: 600,
  text_count_day: 1,
  text_count_day_limit: 100,
  text_count_month: 8,
  text_count_month_limit: 600,
  upload_count_day: 2,
  upload_count_day_limit: 100,
  upload_count_month: 15,
  upload_count_month_limit: 600,
  qrcode_count_month: 5,
  qrcode_count_month_limit: 600,
  storage_usage_mb: "512.5",
  storage_usage_limit_mb: "102400",
  file_count: 18,
};

function respond(value: string | URL | Request): Response {
  const path = new URL(requestURL(value)).pathname;
  if (path.endsWith("/usage")) return Response.json({ code: 200, data: sampleUsage });
  if (path.endsWith("/shorten")) {
    return Response.json({
      code: 200,
      data: { short_url: "https://s.ee/fixture", slug: "fixture" },
    });
  }
  if (path.endsWith("/text")) {
    return Response.json({ code: 200, data: { short_url: "https://fs.to/note1", slug: "note1" } });
  }
  if (path.endsWith("/file/upload")) {
    return Response.json({
      code: 200,
      data: {
        file_id: 99,
        filename: "clip.png",
        size: 128,
        url: "https://i.see.you/clip.png",
        mime_type: "image/png",
        hash: "del-99",
        created_at: nowSec,
      },
    });
  }
  if (path.includes("/file/delete/")) {
    return Response.json({ code: 200, message: "deleted" });
  }
  if (path.endsWith("/links")) {
    return Response.json({
      code: 200,
      data: [
        {
          domain: "s.ee",
          short_url: "https://s.ee/a",
          slug: "a",
          target_url: "https://a.example",
          title: "Alpha",
          visit_count: 3,
          created_at: nowSec - 86400,
        },
        {
          domain: "s.ee",
          short_url: "https://s.ee/b",
          slug: "b",
          target_url: "https://b.example",
          title: "Beta",
          visit_count: 40,
          created_at: nowSec,
        },
      ],
    });
  }
  if (path.endsWith("/texts")) {
    return Response.json({
      code: 200,
      data: [
        {
          id: 1,
          domain: "fs.to",
          slug: "md1",
          short_url: "https://fs.to/md1",
          title: "Release notes",
          content_preview: "# Notes",
          text_type: "markdown",
          is_expired: false,
          created_at: nowSec - 3600,
        },
      ],
    });
  }
  if (path.endsWith("/files")) {
    return Response.json({
      code: 200,
      data: [
        {
          file_id: 7,
          filename: "hero.png",
          size: 4096,
          url: "https://i.see.you/hero.png",
          mime_type: "image/png",
          hash: "hash-hero",
          created_at: nowSec - 7200,
        },
      ],
    });
  }
  return Response.json({ code: 200, data: {} });
}

let copiedTexts: string[] = [];

beforeEach(() => {
  host();
  copiedTexts = [];
  stop();
  setToken("");
  setLang("zh");
  store.privateDefault = false;
  store.privateOverride = null;
  syncInputs({ domain: "", auto_copy: true, private_upload: false });
  setRange("today");
  setListTab("recent");
  setCopyFormat("url");
  setDraft("");
  setQrFor("");
  setConfirmDelete(null);
  clearToast();
  dismissBatch();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (value: string) => {
          copiedTexts.push(value);
        },
        readText: async () => "",
        read: async () => [],
        paste: async () => [],
      },
    },
  });
  setToken("fixture-token");
});

test("routes URLs to shortening and non-URLs to text sharing, and renders stats + widget", async () => {
  globalThis.fetch = async (value) => respond(value);
  assert.equal(draftKind(), "");
  setDraft("  https://example.com/path?q=1 ");
  assert.equal(draftKind(), "link");
  setDraft("https://example.com 看这个");
  assert.equal(draftKind(), "text");
  assert.equal(textTitle("第一行标题\n正文"), "第一行标题");
  assert.equal(formatStorageMb(0), "0 MB");
  assert.equal(formatStorageMb(512.5), "512.5 MB");
  assert.equal(formatStorageMb(102400), "100 GB");

  await refresh();
  setDraft("https://example.com");
  await submitComposer();
  await capture("see", shell());

  const panelText = text(shell());
  assert.match(panelText, /s\.ee\/fixture/);
  assert.match(panelText, /今日分享/);
  assert.match(panelText, /3链·2档·1文/);
  assert.match(panelText, /Beta/);
  assert.equal(copiedTexts.at(-1), "https://s.ee/fixture");
  assert.equal(store.draft, "");

  // Switch between Today / Month and Recent / Top tabs, and cycle copy format.
  setRange("month");
  const monthText = text(shell());
  assert.match(monthText, /本月分享/);
  assert.match(monthText, /65/);
  assert.match(monthText, /42链·15档·8文/);
  assert.equal(buildQuotaAlert(store.account.usage, store.lang), null);
  store.account.usage!.api_count_day = 850;
  assert.equal(buildQuotaAlert(store.account.usage, store.lang)?.tone, "warning");
  store.account.usage!.api_count_day = 950;
  assert.equal(buildQuotaAlert(store.account.usage, store.lang)?.tone, "danger");
  store.account.usage!.api_count_day = sampleUsage.api_count_day;

  setListTab("top");
  const topText = text(shell());
  assert.match(topText, /\/b/);
  assert.match(topText, /40/);

  cycleCopyFormat();
  assert.equal(store.copyFormat, "markdown");
  cycleCopyFormat();
  assert.equal(store.copyFormat, "html");
  cycleCopyFormat();
  assert.equal(store.copyFormat, "url");

  // Widget ranks links by visit count and computes totals.
  const widget = widgetView();
  assert.match(text(widget.small), /43/);
  assert.ok(text(widget.medium).indexOf("b") < text(widget.medium).indexOf("a"));
});

test("prefills a valid clipboard URL on expand while skipping own S.EE links", async () => {
  (navigator.clipboard as { readText: () => Promise<string> }).readText = async () =>
    "https://github.com/sdotee";
  await worker.event("lifecycle", { type: "expand" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(store.draft, "https://github.com/sdotee");

  // Own S.EE short links should not overwrite the composer.
  setDraft("");
  (navigator.clipboard as { readText: () => Promise<string> }).readText = async () =>
    "https://s.ee/already-short";
  await worker.event("lifecycle", { type: "expand" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(store.draft, "");
});

test("deduplicates submissions and preserves edits typed while in flight", async () => {
  const replies: ((r: Response) => void)[] = [];
  globalThis.fetch = (value) =>
    requestURL(value).endsWith("/shorten")
      ? new Promise((resolve) => replies.push(resolve))
      : Promise.resolve(respond(value));

  setDraft("https://example.com/first");
  const first = submitComposer();
  const duplicate = submitComposer();
  assert.equal(replies.length, 1);
  assert.equal(store.composer.kind, "busy");

  setDraft("https://example.com/ignored-while-busy");
  assert.equal(store.draft, "https://example.com/first");

  replies[0]!(Response.json({ code: 200, data: { short_url: "https://s.ee/first" } }));
  await Promise.all([first, duplicate]);
  assert.deepEqual(store.composer, {
    kind: "done",
    url: "https://s.ee/first",
    label: "短链已创建",
    copied: true,
  });
  assert.equal(store.draft, "");
});

test("uploads small files via multipart and streams large files via TUS with integer is_private", async () => {
  // 1) Small file -> POST /file/upload
  const calls: { url: string; method: string; body?: unknown }[] = [];
  globalThis.fetch = async (value, init) => {
    calls.push({ url: requestURL(value), method: init?.method ?? "GET", body: init?.body });
    return respond(value);
  };
  await beginUpload(async () => [bytesFile("clip.png", new Uint8Array([1, 2, 3, 4]), "image/png")]);
  const directCall = calls.find((c) => c.url.endsWith("/file/upload"));
  assert.ok(directCall);
  assert.equal(copiedTexts.at(-1), "https://i.see.you/clip.png");
  assert.equal(store.batch?.outcome, "ok");

  // 2) Large file (> 4 MiB) -> streaming TUS with integer is_private and 1 MiB chunk reads
  const totalSize = DIRECT_UPLOAD_LIMIT + 512 * 1024;
  const readOffsets: number[] = [];
  let createBody: Record<string, unknown> | null = null;
  const patchOffsets: string[] = [];
  globalThis.fetch = async (value, init) => {
    const u = requestURL(value);
    if (u.endsWith("/file/large-file/create")) {
      createBody =
        typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      return Response.json({
        code: 200,
        data: { upload_id: "u1", upload_url: "https://s.ee/api/v1/file/large-file-tus/u1" },
      });
    }
    if (init?.method === "PATCH") {
      patchOffsets.push(new Headers(init.headers).get("Upload-Offset") ?? "");
      return new Response(null, { status: 204 });
    }
    if (u.endsWith("/file/large-file/complete")) {
      return Response.json({
        code: 200,
        data: {
          short_link: "https://s.ee/big",
          file: { filename: "video.mp4", url: "https://s.ee/big" },
        },
      });
    }
    return respond(value);
  };

  setPrivateUpload(true);
  await beginUpload(async () => [
    {
      name: "video.mp4",
      size: totalSize,
      mime: "video/mp4",
      retryable: true,
      async read({ offset, length }) {
        readOffsets.push(offset);
        return new Uint8Array(Math.min(length, totalSize - offset));
      },
    },
  ]);

  assert.equal((createBody as Record<string, unknown> | null)?.is_private, 1);
  assert.deepEqual(readOffsets, [0, MiB, 2 * MiB, 3 * MiB, 4 * MiB]);
  assert.deepEqual(patchOffsets, [
    "0",
    String(MiB),
    String(2 * MiB),
    String(3 * MiB),
    String(4 * MiB),
  ]);
  assert.equal(copiedTexts.at(-1), "https://s.ee/big");
});

test("handles file-action right-click via payload.waitUntil and records explicit canceled outcome", async () => {
  Object.assign($metrix, { secret: () => "fixture-token" });
  const waited: Promise<unknown>[] = [];
  let abortPatch!: () => void;
  let tusDeleteCalled = false;

  globalThis.fetch = (value, init) => {
    const u = requestURL(value);
    if (u.endsWith("/file/large-file/create")) {
      return Promise.resolve(
        Response.json({
          code: 200,
          data: {
            upload_id: "cancel1",
            upload_url: "https://s.ee/api/v1/file/large-file-tus/cancel1",
          },
        }),
      );
    }
    if (init?.method === "PATCH") {
      return new Promise((_resolve, reject) => {
        abortPatch = () => reject(new Error("aborted"));
        init.signal?.addEventListener("abort", abortPatch, { once: true });
      });
    }
    if (init?.method === "DELETE" && u.includes("large-file-tus")) {
      tusDeleteCalled = true;
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(respond(value));
  };

  await worker.event("file-action", {
    id: "share",
    inputs: { auto_copy: true },
    items: [
      {
        path: "/tmp/archive.zip",
        name: "archive.zip",
        size: DIRECT_UPLOAD_LIMIT + 1024,
        mtime: 1,
        type: "file",
        read: async ({ length = MiB }) => new Uint8Array(Math.min(length, MiB)),
      },
    ],
    waitUntil: (task: Promise<unknown>) => waited.push(task),
  });

  assert.equal(waited.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(isUploading(), true);
  // Notch promotes an active activity while uploading.
  assert.ok(notchView()?.activity?.id);

  assert.ok(find(shell(), "取消上传"));
  click(find(notchExpandedView(), "取消上传"));
  await waited[0];
  assert.equal(store.batch?.outcome, "canceled");
  assert.equal(tusDeleteCalled, true);
});

test("supports notch transfer drops for URLs, Markdown text, and PNG images", async () => {
  const posted: { path: string; body: string }[] = [];
  globalThis.fetch = async (value, init) => {
    const path = new URL(requestURL(value)).pathname;
    if (init?.method === "POST" && typeof init.body === "string") {
      posted.push({ path, body: init.body });
    }
    return respond(value);
  };

  const enc = new TextEncoder();
  const parsed = extractTransferPayload([
    [{ type: "text/uri-list", data: enc.encode("# comment\nfile:///tmp/demo%201.png\n") }],
  ]);
  assert.deepEqual(parsed.paths, ["/tmp/demo 1.png"]);

  // Drop a URL onto notch -> short link
  await handleTransferDrop({
    source: "notch",
    items: [[{ type: "text/uri-list", data: enc.encode("# comment\nhttps://metrix.bar/docs\n") }]],
  });
  assert.equal(posted[0]?.path, "/api/v1/shorten");
  assert.match(posted[0]?.body ?? "", /metrix\.bar\/docs/);
  assert.equal(copiedTexts.at(-1), "https://s.ee/fixture");

  // Drop Markdown text onto notch -> markdown text share
  await handleTransferDrop({
    source: "notch",
    items: [[{ type: "text/markdown", data: enc.encode("# Title\n\nBody text") }]],
  });
  assert.equal(posted[1]?.path, "/api/v1/text");
  assert.match(posted[1]?.body ?? "", /"text_type":"markdown"/);
  assert.equal(copiedTexts.at(-1), "https://fs.to/note1");

  // Drop PNG image onto notch -> file upload
  await handleTransferDrop({
    source: "notch",
    items: [[{ type: "image/png", data: new Uint8Array([137, 80, 78, 71]) }]],
  });
  assert.equal(copiedTexts.at(-1), "https://i.see.you/clip.png");

  // Expanded notch reflects the completed upload summary, recent shares, and idle hint once dismissed.
  await refresh();
  const expandedAfterUpload = notchExpandedView();
  assert.match(text(expandedAfterUpload), /已上传并复制链接/);
  assert.match(text(expandedAfterUpload), /Beta/);
  dismissBatch();
  assert.match(text(notchExpandedView()), /拖入文件、链接或文本分享/);
});

test("file visibility stays readable with a draft and transient feedback", () => {
  setDraft("https://example.com");
  // The host only paints leaf controls themselves, never labels nested inside them.
  const visible = () =>
    nodes(shell())
      .filter((n) => n.type === "Text")
      .map((n) => n.props?.text);
  assert.ok(visible().includes("文件公开"));
  const toggle = nodes(shell()).find((n) => n.props?.key === "toggle-private")!;
  assert.equal(toggle.children?.length ?? 0, 0);
  (toggle.props!.onChange as (value: boolean) => void)(true);
  showToast("上传失败", "error");
  assert.ok(visible().includes("文件私有"));
  assert.ok(visible().includes("上传失败"));
  click(find(shell(), "关闭提示"));
  assert.ok(!visible().includes("上传失败"));
  assert.ok(visible().includes("文件私有"));
  assert.equal(store.draft, "https://example.com");
});

test("formats copy output as URL, Markdown, and HTML, toggles private/QR, and deletes items", async () => {
  const deletedCalls: { method: string; path: string; body?: string }[] = [];
  globalThis.fetch = async (value, init) => {
    const path = new URL(requestURL(value)).pathname;
    if (init?.method === "DELETE" || path.includes("/file/delete/")) {
      deletedCalls.push({
        method: init?.method ?? "GET",
        path,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
    }
    return respond(value);
  };

  await refresh();
  const shares = mergeRecentShares(
    store.account.links,
    store.account.texts,
    store.account.files,
    store.lang,
  );
  const imgShare = shares.find((item) => item.kind === "file")!;
  const linkShare = shares.find((item) => item.kind === "link" && item.slug === "b")!;

  assert.equal(formatShare("url", imgShare), "https://i.see.you/hero.png");
  assert.equal(formatShare("markdown", imgShare), "![hero.png](<https://i.see.you/hero.png>)");
  assert.equal(
    formatShare("html", imgShare),
    '<img src="https://i.see.you/hero.png" alt="hero.png">',
  );
  assert.equal(formatShare("markdown", linkShare), "[Beta](<https://s.ee/b>)");

  // Tray right-click menu exposes quick clipboard share + recent shares without redundant panel/refresh items.
  const traySpec = trayView();
  assert.equal(traySpec.dropFiles, true);
  assert.ok(traySpec.hideDefaultRefresh);
  const actions = traySpec.menu.filter((item) => !item.separator);
  assert.ok(actions.every((item) => item.id && String(item.icon).startsWith("ri:")));
  assert.equal(new Set(actions.map((item) => item.id)).size, actions.length);
  assert.ok(traySpec.menu.some((entry) => entry.label === "分享剪贴板内容"));
  assert.ok(traySpec.menu.some((entry) => entry.label === "Beta"));
  assert.ok(!traySpec.menu.some((entry) => entry.label === "打开 S.EE 面板"));
  assert.ok(!traySpec.menu.some((entry) => entry.label === "刷新"));

  // Quick share bar stays minimal with an inline private-share toggle and no extra option rows.
  assert.ok(!nodes(shell()).some((node) => node.props?.key === "toggle-options"));
  assert.ok(!nodes(shell()).some((node) => node.props?.key === "share-clipboard"));
  const privateBtn = nodes(shell()).find((node) => node.props?.key === "toggle-private");
  assert.equal(privateBtn?.props?.value, false);
  (privateBtn!.props!.onChange as (value: boolean) => void)(true);
  assert.equal(isPrivateUpload(), true);
  // Unchanged settings preserve the inline override; changing settings resets the override.
  syncInputs({ domain: "", auto_copy: true, private_upload: false });
  assert.equal(isPrivateUpload(), true);
  syncInputs({ domain: "", auto_copy: true, private_upload: true });
  assert.equal(store.privateOverride, null);
  assert.equal(isPrivateUpload(), true);
  syncInputs({ domain: "", auto_copy: true, private_upload: false });
  assert.equal(isPrivateUpload(), false);

  // QR preview toggle
  setQrFor(linkShare.url);
  assert.ok(
    nodes(shell()).some(
      (node) => node.type === "Image" && String(node.props?.src).startsWith("data:image/svg+xml"),
    ),
  );

  const menu = find(shell(), "Beta").props!.contextMenu as {
    label?: string;
    onClick: () => void;
  }[];
  const requestDelete = menu.find((item) => item.label === "从 S.EE 永久删除…")!.onClick;
  requestDelete();
  const stale = find(shell(), "删除");
  assert.equal(find(shell(), "取消").props?.autoFocus, true);
  click(find(shell(), "取消"));
  assert.equal(store.confirmDelete, null);
  await click(stale);
  assert.equal(deletedCalls.length, 0);

  requestDelete();
  const confirm = find(shell(), "删除");
  await click(confirm);
  await click(confirm);
  await deleteShare(imgShare);
  assert.equal(deletedCalls[0]?.method, "DELETE");
  assert.equal(deletedCalls[0]?.path, "/api/v1/shorten");
  assert.equal(deletedCalls[1]?.path, "/api/v1/file/delete/hash-hero");
  assert.ok(!store.account.links.some((item) => item.slug === "b"));
  assert.ok(!store.account.files.some((item) => item.hash === "hash-hero"));
});

test("loads remote image thumbnails from allowed S.EE CDN origins and falls back safely", async () => {
  const loadedUrls: string[] = [];
  store.support.image = true;
  Object.assign($metrix, {
    image: {
      load: async (src: string) => {
        loadedUrls.push(src);
        return {
          src: `metrix-image://cached-${loadedUrls.length}`,
          width: 64,
          height: 64,
          format: "png" as const,
        };
      },
    },
  });
  globalThis.fetch = async (value) => {
    const path = new URL(requestURL(value)).pathname;
    if (path.endsWith("/files")) {
      return Response.json({
        code: 200,
        data: [
          {
            file_id: 1,
            filename: "photo.png",
            size: 10240,
            url: "https://files.seeusercontent.com/2026/11/photo.png",
            thumb_url: "https://i.see.you/thumb/photo.png",
            mime_type: "image/png",
            hash: "h1",
            created_at: nowSec,
          },
          {
            file_id: 2,
            filename: "untrusted.png",
            size: 1024,
            url: "https://untrusted.example/x.png",
            mime_type: "image/png",
            hash: "h2",
            created_at: nowSec - 10,
          },
        ],
      });
    }
    return respond(value);
  };
  await refresh();
  await enrichRemoteThumbnails();
  assert.deepEqual(loadedUrls, ["https://i.see.you/thumb/photo.png"]);
  const firstRender = worker.render({ inputs: { lang: "zh" } });
  assert.ok(
    nodes(firstRender.panel).some(
      (node) => node.type === "Image" && node.props?.src === "metrix-image://cached-1",
    ),
  );

  // Switching to Top tab stops rendering thumbnails, so stale metrix-image:// handles must be pruned
  // synchronously to avoid "render image not found" after the host evicts unreferenced images.
  setListTab("top");
  worker.render({ inputs: { lang: "zh" } });
  assert.equal(thumbs.has("https://files.seeusercontent.com/2026/11/photo.png"), false);

  // Switching back to Recent renders safely without stale handles, then reloads a fresh handle.
  setListTab("recent");
  const safeBackRender = worker.render({ inputs: { lang: "zh" } });
  assert.ok(!nodes(safeBackRender.panel).some((node) => node.type === "Image"));
  await enrichRemoteThumbnails();
  assert.equal(loadedUrls.length, 2);
  const reloadedRender = worker.render({ inputs: { lang: "zh" } });
  assert.ok(
    nodes(reloadedRender.panel).some(
      (node) => node.type === "Image" && node.props?.src === "metrix-image://cached-2",
    ),
  );
  store.support.image = false;
});

test("shares clipboard URLs via tray menu and falls back from paste() to read()/readText() in notch", async () => {
  const requests: string[] = [];
  globalThis.fetch = async (value, init) => {
    if (requestURL(value).endsWith("/shorten") && typeof init?.body === "string") {
      requests.push(init.body);
    }
    return respond(value);
  };
  (navigator.clipboard as { read: () => Promise<unknown[]> }).read = async () => [
    {
      types: ["text/uri-list"],
      getType: async () => new Blob(["# copied\nhttps://example.com/from-clipboard\n"]),
    },
  ];
  const entry = trayView().menu.find((item) => item.label === "分享剪贴板内容");
  assert.ok(entry && typeof entry.onClick === "function");
  (entry.onClick as () => void)();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(requests[0] ?? "", /from-clipboard/);

  // Notch paste button returns a Promise (preserving native gesture scope), falls back to readText(),
  // and surfaces inline feedback directly in the notch view.
  store.support.paste = true;
  store.support.capture = true;
  (navigator.clipboard as { paste: () => Promise<unknown[]> }).paste = async () => {
    throw new Error("paste unavailable");
  };
  (navigator.clipboard as { read: () => Promise<unknown[]> }).read = async () => [];
  (navigator.clipboard as { readText: () => Promise<string> }).readText = async () =>
    "https://example.com/notch-fallback";
  const notchTree = notchExpandedView();
  const pasteBtn = nodes(notchTree).find((node) => node.props?.key === "notch-paste");
  assert.ok(pasteBtn && typeof pasteBtn.props?.onClick === "function");
  const pastePromise = (pasteBtn.props.onClick as () => Promise<void>)();
  assert.ok(pastePromise instanceof Promise);
  await pastePromise;
  assert.match(requests[1] ?? "", /notch-fallback/);
  assert.match(text(notchExpandedView()), /短链已复制/);

  // Notch capture button also returns a Promise directly from onClick.
  const captureBtn = nodes(notchTree).find((node) => node.props?.key === "notch-capture");
  assert.ok(captureBtn && typeof captureBtn.props?.onClick === "function");
  Object.assign($metrix, {
    system: async () => new Uint8Array([137, 80, 78, 71]).buffer,
  });
  const capturePromise = (captureBtn.props.onClick as () => Promise<void>)();
  assert.ok(capturePromise instanceof Promise);
  await capturePromise;
  assert.equal(copiedTexts.at(-1), "https://i.see.you/clip.png");

  store.support.paste = false;
  store.support.capture = false;
  vi.restoreAllMocks();
});

test("shares mixed native items in order and copies all links once", async () => {
  const waited: Promise<unknown>[] = [];
  globalThis.fetch = async (value) => respond(value);
  Object.assign($metrix, { secret: () => "fixture-token" });
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
  Object.assign(navigator.clipboard, { writeText });
  await worker.event("share-action", {
    id: "share",
    inputs: { auto_copy: true },
    items: [
      { type: "url", url: "https://example.org/one" },
      {
        type: "image",
        mimeType: "image/png",
        size: 3,
        read: async () => new Uint8Array([1, 2, 3]),
      },
      { type: "text", text: "hello" },
      { type: "url", url: "https://example.org/two" },
    ],
    waitUntil: (task: Promise<unknown>) => waited.push(task),
  });
  assert.equal(waited.length, 1);
  await Promise.all(waited);
  assert.equal(store.batch?.outcome, "ok");
  assert.equal(store.batch.items[1]?.name, "shared-image-2.png");
  assert.equal(store.batch.items[1]?.mime, "image/png");
  assert.deepEqual(
    store.batch.records.map((r) => r.kind),
    ["link", "file", "text", "link"],
  );
  assert.deepEqual(writeText.mock.calls, [
    ["https://s.ee/fixture\nhttps://i.see.you/clip.png\nhttps://fs.to/note1\nhttps://s.ee/fixture"],
  ]);
});

test("keeps more shares accessible and clears expansion when leaving an account", async () => {
  globalThis.fetch = async (value) => respond(value);
  await refresh();
  const link = store.account.links[0]!;
  store.account.links = Array.from({ length: 5 }, (_, j) => ({
    ...link,
    slug: "demo-" + j,
    title: "Demo " + j,
    created_at: Math.floor(Date.now() / 1000) - j,
  }));
  assert.doesNotMatch(text(shell()), /Demo 4/);
  click(find(shell(), "展开列表"));
  assert.match(text(shell()), /Demo 4/);
  setToken("another-fixture");
  assert.doesNotMatch(text(shell()), /Demo 4/);
  assert.equal(store.listExpanded, false);
});

test("keeps missing visit totals distinct from zero on partial refresh", () => {
  store.account.usage = sampleUsage;
  store.account.listErrors.links = "offline";
  assert.match(text(shell()), /部分记录未更新/);
  for (const card of Object.values(widgetView())) assert.match(text(card), /访问 —/);
  delete store.account.listErrors.links;
  assert.match(text(widgetView().small), /访问 0/);
});

test("retries a failed upload from the panel and clears the notch action on success", async () => {
  let attempts = 0;
  globalThis.fetch = async (input) => {
    if (requestURL(input).endsWith("/file/upload") && !attempts++) {
      return Response.json({ code: 400, message: "offline" }, { status: 400 });
    }
    return respond(input);
  };
  await beginUpload(async () => [bytesFile("clip.png", new Uint8Array([1, 2, 3]))]);
  assert.ok(find(notchExpandedView(), "重试上传"));
  await click(find(shell(), "重试上传"));
  assert.equal(attempts, 2);
  assert.equal(store.batch?.outcome, "ok");
  assert.ok(!nodes(notchExpandedView()).some((node) => node.props?.key === "retry-upload"));
});

test("changes the list and usage range independently", () => {
  const select = (key: string, index: number) => {
    const group = nodes(shell()).find((node) => node.props?.key === key)!;
    (group.props!.onChange as (index: number) => void)(index);
  };
  select("list-tab", 1);
  assert.equal(store.listTab, "top");
  assert.equal(store.range, "today");
  select("range", 1);
  assert.equal(store.range, "month");
  assert.equal(store.listTab, "top");
});
