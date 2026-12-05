import {describe, expect, it, vi} from "vitest";

const EXTENSION_ID = "abcdefghijklmnopqrstuvwxyzabcdef";

async function setupServiceWorkerTest({
  settings = {baseUrl: "https://example.com", apiToken: "token-123"},
  detectStatus = {
    connected: true,
    checkedAt: "2026-01-01T00:00:00.000Z",
    instanceType: "pro"
  },
  detectError = null
} = {}) {
  vi.resetModules();

  let onInstalledListener = null;
  let onMessageListener = null;

  const openOptionsPage = vi.fn(async () => {});
  const getSettings = vi.fn(async () => settings);
  const saveInstanceStatus = vi.fn(async (status) => status);
  const registerContextMenus = vi.fn(async () => {});
  const handleContextMenuClick = vi.fn(async () => {});
  const detectInstance = detectError
    ? vi.fn(async () => {
      throw detectError;
    })
    : vi.fn(async () => detectStatus);

  global.chrome = {
    runtime: {
      id: EXTENSION_ID,
      getManifest: vi.fn(() => ({
        update_url: "https://clients2.google.com/service/update2/crx"
      })),
      openOptionsPage,
      onInstalled: {
        addListener: vi.fn((callback) => {
          onInstalledListener = callback;
        })
      },
      onMessage: {
        addListener: vi.fn((callback) => {
          onMessageListener = callback;
        })
      }
    },
    contextMenus: {
      onClicked: {
        addListener: vi.fn()
      }
    }
  };

  vi.doMock("../../src/lib/storage.js", () => ({
    getSettings,
    saveInstanceStatus
  }));

  vi.doMock("../../src/lib/instance-detection.js", () => ({
    detectInstance
  }));

  vi.doMock("../../src/lib/context-menu.js", () => ({
    registerContextMenus,
    handleContextMenuClick
  }));

  await import("../../src/background/service-worker.js");

  return {
    onInstalledListener,
    onMessageListener,
    openOptionsPage,
    getSettings,
    saveInstanceStatus,
    detectInstance,
    registerContextMenus,
    handleContextMenuClick
  };
}

async function flushAsyncCallbacks() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("background/service-worker", () => {
  it("opens options page when no server is configured", async () => {
    const setup = await setupServiceWorkerTest({
      settings: {baseUrl: "", apiToken: ""}
    });
    expect(typeof setup.onInstalledListener).toBe("function");

    await setup.onInstalledListener({reason: "install"});
    expect(setup.registerContextMenus).toHaveBeenCalled();
    expect(setup.openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it("does not open options page when a server is already configured", async () => {
    const setup = await setupServiceWorkerTest({
      settings: {baseUrl: "https://example.com", apiToken: "token-123"}
    });

    await setup.onInstalledListener({reason: "update"});
    expect(setup.registerContextMenus).toHaveBeenCalled();
    expect(setup.openOptionsPage).not.toHaveBeenCalled();
  });

  it("ignores unknown runtime messages", async () => {
    const setup = await setupServiceWorkerTest();
    const sendResponse = vi.fn();

    const keepChannelOpen = setup.onMessageListener({type: "unknown"}, {id: EXTENSION_ID}, sendResponse);
    expect(keepChannelOpen).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it("returns configured-instance status for recheck message", async () => {
    const setup = await setupServiceWorkerTest({
      settings: {baseUrl: "https://example.com", apiToken: "token-123", selectedWorkspaceId: "42"},
      detectStatus: {connected: true, instanceType: "pro"}
    });
    const sendResponse = vi.fn();

    const keepChannelOpen = setup.onMessageListener({type: "recheckInstance"}, {id: EXTENSION_ID}, sendResponse);
    expect(keepChannelOpen).toBe(true);

    await flushAsyncCallbacks();
    expect(setup.detectInstance).toHaveBeenCalledWith({
      baseUrl: "https://example.com",
      token: "token-123",
      workspaceId: "42"
    });
    expect(setup.saveInstanceStatus).toHaveBeenCalledWith({connected: true, instanceType: "pro"});
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      status: {connected: true, instanceType: "pro"}
    });
  });

  it("handles missing baseUrl by saving disconnected state", async () => {
    const setup = await setupServiceWorkerTest({
      settings: {baseUrl: "", apiToken: ""}
    });
    const sendResponse = vi.fn();

    setup.saveInstanceStatus.mockResolvedValue({
      connected: false,
      error: "No server has been configured yet."
    });

    setup.onMessageListener({type: "recheckInstance"}, {id: EXTENSION_ID}, sendResponse);
    await flushAsyncCallbacks();

    expect(setup.detectInstance).not.toHaveBeenCalled();
    expect(setup.saveInstanceStatus).toHaveBeenCalledWith({
      connected: false,
      error: "No server has been configured yet."
    });
    expect(sendResponse).toHaveBeenCalledWith({
      ok: true,
      status: {
        connected: false,
        error: "No server has been configured yet."
      }
    });
  });

  it("returns structured error responses when recheck fails", async () => {
    const setup = await setupServiceWorkerTest({
      settings: {baseUrl: "https://example.com", apiToken: "token-123"},
      detectError: new Error("Boom")
    });
    const sendResponse = vi.fn();

    setup.onMessageListener({type: "recheckInstance"}, {id: EXTENSION_ID}, sendResponse);
    await flushAsyncCallbacks();

    expect(sendResponse).toHaveBeenCalledWith({
      ok: false,
      error: "Boom"
    });
  });

  it("ignores messages from other extensions", async () => {
    const setup = await setupServiceWorkerTest();
    const sendResponse = vi.fn();

    const keepChannelOpen = setup.onMessageListener(
      {type: "recheckInstance"},
      {id: "other-extension-id"},
      sendResponse
    );

    expect(keepChannelOpen).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();
    expect(setup.detectInstance).not.toHaveBeenCalled();
  });

  it("does not expose a context-menu test hook on store builds", async () => {
    delete globalThis.pwpushHandleContextMenuClick;
    await setupServiceWorkerTest();
    expect(globalThis.pwpushHandleContextMenuClick).toBeUndefined();
  });

  it("exposes the context-menu handler for unpacked installs", async () => {
    delete globalThis.pwpushHandleContextMenuClick;
    vi.resetModules();
    const registerContextMenus = vi.fn(async () => {});
    const handleContextMenuClick = vi.fn(async () => {});
    global.chrome = {
      runtime: {
        id: EXTENSION_ID,
        getManifest: vi.fn(() => ({manifest_version: 3})),
        openOptionsPage: vi.fn(async () => {}),
        onInstalled: {addListener: vi.fn()},
        onMessage: {addListener: vi.fn()}
      },
      contextMenus: {onClicked: {addListener: vi.fn()}}
    };
    vi.doMock("../../src/lib/storage.js", () => ({
      getSettings: vi.fn(async () => ({})),
      saveInstanceStatus: vi.fn(async (status) => status)
    }));
    vi.doMock("../../src/lib/instance-detection.js", () => ({
      detectInstance: vi.fn(async () => ({}))
    }));
    vi.doMock("../../src/lib/context-menu.js", () => ({
      registerContextMenus,
      handleContextMenuClick
    }));
    await import("../../src/background/service-worker.js");
    expect(globalThis.pwpushHandleContextMenuClick).toBe(handleContextMenuClick);
  });
});
