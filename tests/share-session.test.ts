import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vite-plus/test";
import { refresh, setToken, stop } from "../src/state/account.ts";
import { setDraft, submitComposer } from "../src/state/composer.ts";
import { store } from "../src/state/store.ts";
import { dropFiles, isUploading } from "../src/state/upload.ts";
import { host, requestURL } from "./helpers.ts";

beforeEach(() => {
  host();
  stop();
  setToken("");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {},
        readText: async () => "",
        read: async () => [],
      },
    },
  });
});

function response(url: string | URL | Request, account: string): Response {
  const path = new URL(requestURL(url)).pathname;
  return Response.json({
    code: 200,
    data: path.endsWith("/usage")
      ? {
          api_count_day: account === "new" ? 2 : 1,
          storage_usage_mb: "0",
          storage_usage_limit_mb: "100",
          file_count: 0,
        }
      : path.endsWith("/links")
        ? [
            {
              slug: account,
              domain: "s.ee",
              short_url: `https://s.ee/${account}`,
              target_url: "https://example.com",
              visit_count: 1,
              created_at: 1,
            },
          ]
        : path.endsWith("/texts")
          ? [
              {
                id: 1,
                title: account,
                domain: "fs.to",
                slug: account,
                short_url: `https://fs.to/${account}`,
                content_preview: account,
                text_type: "plain_text",
                is_expired: false,
                created_at: 1,
              },
            ]
          : [{ filename: account, size: 1, url: `https://i.see.you/${account}`, created_at: 1 }],
  });
}

test("clears previous account data and ignores late refreshes after changing tokens", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url: string | URL | Request) =>
    response(url, "old"),
  );
  setToken("old");
  await refresh();
  let release!: (value: Response) => void;
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (url: string | URL | Request, init?: RequestInit) => {
      if (new Headers(init?.headers).get("Authorization") === "old") {
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      return response(url, "new");
    },
  );
  const previous = refresh();
  setToken("new");
  const cleared = [
    store.account.usage,
    store.account.links,
    store.account.texts,
    store.account.files,
    store.account.updatedAt,
    store.composer,
  ];
  const current = refresh();
  release(response("https://s.ee/api/v1/usage", "old"));
  await Promise.all([previous, current]);
  stop();
  assert.deepEqual(cleared, [null, [], [], [], 0, { kind: "idle", error: "" }]);
  assert.equal(store.account.usage?.api_count_day, 2);
  assert.equal(store.account.links[0]?.slug, "new");
  assert.equal(store.account.texts[0]?.title, "new");
  assert.equal(store.account.files[0]?.filename, "new");
});

test("ignores late reads and preserves new uploads after changing tokens", async () => {
  const reads = new Map<string, (value: Uint8Array) => void>();
  Object.assign($metrix, {
    files: {
      stat: async () => ({ type: "file", size: 1, mtime: 1, identity: "id" }),
      read: async (path: string) => new Promise<Uint8Array>((resolve) => reads.set(path, resolve)),
    },
  });
  let requests = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    requests++;
    throw new Error("Unexpected upload");
  });
  setToken("old-file");
  const previous = dropFiles(["/old.txt"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  setToken("new-file");
  const current = dropFiles(["/new.txt"]);
  await new Promise((resolve) => setTimeout(resolve, 0));

  const activeBatch = store.batch;
  reads.get("/old.txt")?.(new Uint8Array([1]));
  await previous;

  assert.equal(requests, 0);
  assert.equal(isUploading(), true);
  assert.equal(store.batch, activeBatch);

  stop();
  reads.get("/new.txt")?.(new Uint8Array([2]));
  await current;
});

for (const kind of ["link", "text"] as const) {
  test(`ignores late ${kind} results from the previous account`, async () => {
    setToken(`old-${kind}`);
    const replies: ((value: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url: string | URL | Request) =>
      /\/(shorten|text)$/.test(requestURL(url))
        ? new Promise<Response>((resolve) => replies.push(resolve))
        : response(url, "new"),
    );
    setDraft(kind === "link" ? "https://example.com/old" : "旧正文");
    const previous = submitComposer();
    setToken(`new-${kind}`);
    setDraft(kind === "link" ? "https://example.com/new" : "新正文");
    const current = submitComposer();

    assert.equal(replies.length, 2);
    replies[0]!(Response.json({ code: 200, data: { short_url: "https://s.ee/old" } }));
    await previous;
    assert.deepEqual(store.composer, { kind: "busy" });

    replies[1]!(Response.json({ code: 200, data: { short_url: "https://s.ee/new" } }));
    await current;
    stop();
    assert.equal(store.composer.kind, "done");
    if (store.composer.kind === "done") {
      assert.equal(store.composer.url, "https://s.ee/new");
    }
  });
}
