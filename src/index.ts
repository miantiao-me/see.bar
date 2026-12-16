import { readToken } from "./api/see.ts";
import { initLanguage, resolveLang, type WorkerEnv } from "./config/i18n.ts";
import { stopThemeWatch } from "./config/theme.ts";
import { refresh, setToken, stop } from "./state/account.ts";
import {
  handleSelectionAction,
  handleShareAction,
  prefillFromClipboard,
} from "./state/composer.ts";
import {
  REFRESH_MS,
  bumpClipboardEpoch,
  initCapabilities,
  setLang,
  store,
  syncInputs,
  syncShortcut,
} from "./state/store.ts";
import { renderWithThumbs, scheduleThumbEnrich } from "./state/thumbs.ts";
import { actionFiles, beginUpload, captureAndUpload, updatePanelState } from "./state/upload.ts";
import { notchView } from "./ui/notch.ts";
import { panelView } from "./ui/panel.ts";
import { trayView } from "./ui/tray.ts";
import { widgetView } from "./ui/widget.ts";

export async function scheduled(env: WorkerEnv): Promise<void> {
  setLang(resolveLang(env));
  syncInputs(env.inputs);
  setToken(readToken());
  if (store.token) await refresh();
  else $metrix.invalidate();
}

export function render(env: WorkerEnv) {
  setLang(resolveLang(env));
  syncInputs(env.inputs);
  return renderWithThumbs(() => {
    const notch = $metrix.platform === "linux" ? undefined : notchView();
    return {
      tray: trayView(),
      panel: panelView(),
      ...(notch ? { notch } : {}),
      widget: widgetView(),
    };
  });
}

export async function event(name: string, payload?: Record<string, unknown>): Promise<void> {
  if (name === "lifecycle") {
    switch (payload?.type) {
      case "start":
        await Promise.all([initLanguage(), initCapabilities(scheduleThumbEnrich)]);
        return;
      case "stop":
        stop();
        stopThemeWatch();
        await syncShortcut("");
        return;
      case "collapse":
        bumpClipboardEpoch();
        return;
      case "expand":
        void prefillFromClipboard();
        if (store.token && Date.now() - store.account.updatedAt > REFRESH_MS) void refresh();
        return;
    }
    return;
  }
  if (name === "panel" && payload) {
    updatePanelState(payload as MetrixPanelState);
    return;
  }
  if (name === "outputs") {
    if (store.token && $metrix.platform !== "linux" && $metrix.outputs?.()?.notch === "expanded") {
      scheduleThumbEnrich();
    }
    $metrix.invalidate();
    return;
  }
  if (name === "file-action" && payload) {
    const action = payload as unknown as MetrixFileActionPayload;
    if (action.id === "share") {
      if (action.inputs) syncInputs(action.inputs);
      setToken(readToken());
      void beginUpload(async () => actionFiles(action.items), {
        waitUntil: action.waitUntil ?? null,
      });
    }
    return;
  }
  if (name === "selection-action" && payload) {
    const action = payload as unknown as MetrixSelectionActionPayload;
    if (action.inputs) syncInputs(action.inputs);
    setToken(readToken());
    handleSelectionAction(action);
    return;
  }
  if (name === "share-action" && payload) {
    const action = payload as unknown as MetrixShareActionPayload;
    if (action.inputs) syncInputs(action.inputs);
    setToken(readToken());
    handleShareAction(action);
    return;
  }
  if (name === "shortcut") {
    setToken(readToken());
    void captureAndUpload();
  }
}

export default { scheduled, render, event };
