import {beforeEach, describe, expect, it, vi} from "vitest";

function createStorageApi() {
  const localMemory = {};
  const sessionMemory = {};

  function createApi(memory) {
    return {
      get: vi.fn(async (keys) => {
        if (Array.isArray(keys)) {
          return keys.reduce((result, key) => {
            result[key] = memory[key];
            return result;
          }, {});
        }

        if (typeof keys === "string") {
          return {[keys]: memory[keys]};
        }

        return {};
      }),
      set: vi.fn(async (values) => {
        Object.assign(memory, values);
      }),
      remove: vi.fn(async (keys) => {
        const keyList = Array.isArray(keys) ? keys : [keys];
        for (const key of keyList) {
          delete memory[key];
        }
      })
    };
  }

  return {
    localMemory,
    sessionMemory,
    localApi: createApi(localMemory),
    sessionApi: createApi(sessionMemory)
  };
}

async function setupContextMenuTest({
  settings = {
    baseUrl: "https://oss.pwpush.com",
    apiToken: "",
    instantPushSelectedText: false,
    lastPushOptions: {
      expireAfterDays: 7,
      expireAfterViews: 5,
      retrievalStep: true,
      passphrase: "should-not-be-sent"
    }
  },
  instanceStatus = {instanceType: "oss"},
  createPushImpl = null,
  openPopupImpl = null,
  copyResult = false,
  executeScriptImpl = null
} = {}) {
  vi.resetModules();
  const storage = createStorageApi();
  storage.localMemory.settings = settings;
  storage.localMemory.instanceStatus = instanceStatus;

  const createPush = createPushImpl || vi.fn(async () => ({
    ok: true,
    status: 201,
    data: {
      urlToken: "dummy-url-token",
      shareUrl: "https://oss.pwpush.com/p/dummy-url-token",
      expires_at: "2026-12-05T00:00:00.000Z",
      views_remaining: 5
    }
  }));
  const openPopup = openPopupImpl || vi.fn(async () => {
    throw new Error("openPopup requires a user gesture");
  });
  const openOptionsPage = vi.fn(async () => {});
  const setBadgeText = vi.fn(async () => {});
  const setBadgeBackgroundColor = vi.fn(async () => {});
  const setTitle = vi.fn(async () => {});
  const sendMessage = vi.fn(async () => ({ok: copyResult}));
  const createDocument = vi.fn(async () => {});
  const closeDocument = vi.fn(async () => {});
  const hasDocument = vi.fn(async () => false);
  const contextMenusCreate = vi.fn(async () => {});
  const contextMenusRemoveAll = vi.fn(async () => {});
  const executeScript = executeScriptImpl;

  global.chrome = {
    runtime: {
      openOptionsPage,
      getURL: (path) => `chrome-extension://test/${path}`,
      sendMessage
    },
    i18n: {
      getMessage: vi.fn(() => "")
    },
    storage: {
      local: storage.localApi,
      session: storage.sessionApi
    },
    action: {
      openPopup,
      setBadgeText,
      setBadgeBackgroundColor,
      setTitle
    },
    offscreen: {
      createDocument,
      closeDocument,
      hasDocument
    },
    contextMenus: {
      create: contextMenusCreate,
      removeAll: contextMenusRemoveAll,
      onClicked: {addListener: vi.fn()}
    },
    scripting: executeScript ? {executeScript} : undefined
  };

  vi.doMock("../../src/lib/api-client.js", () => ({
    createPush
  }));

  const module = await import("../../src/lib/context-menu.js");
  return {
    module,
    storage,
    createPush,
    openPopup,
    openOptionsPage,
    setBadgeText,
    setTitle,
    sendMessage,
    createDocument,
    closeDocument,
    contextMenusCreate,
    contextMenusRemoveAll,
    executeScript
  };
}

describe("context menus", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("registers selection and link menus", async () => {
    const setup = await setupContextMenuTest();
    await setup.module.registerContextMenus();

    expect(setup.contextMenusRemoveAll).toHaveBeenCalledTimes(1);
    expect(setup.contextMenusCreate).toHaveBeenCalledWith(expect.objectContaining({
      id: setup.module.MENU_PUSH_SELECTED_TEXT,
      contexts: ["selection"]
    }));
    expect(setup.contextMenusCreate).toHaveBeenCalledWith(expect.objectContaining({
      id: setup.module.MENU_PUSH_THIS_LINK,
      contexts: ["link"]
    }));
  });

  it("stashes selected text in session storage and falls back to a badge when openPopup fails", async () => {
    const setup = await setupContextMenuTest();
    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-selected-secret"
    }, {id: 42, windowId: 1});

    expect(setup.storage.sessionMemory.contextMenuStash.kind).toBe("prefill");
    expect(setup.storage.sessionMemory.contextMenuStash.source).toBe("selection");
    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe("dummy-selected-secret");
    expect(setup.storage.localMemory.contextMenuStash).toBe(undefined);
    expect(setup.createPush).not.toHaveBeenCalled();
    expect(setup.openPopup).toHaveBeenCalledTimes(1);
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "1"});
    expect(setup.setTitle).toHaveBeenCalledWith(expect.objectContaining({
      title: expect.stringContaining("toolbar icon")
    }));
  });

  it("opens the popup and skips the badge when openPopup succeeds", async () => {
    const setup = await setupContextMenuTest({
      openPopupImpl: vi.fn(async () => {})
    });
    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-selected-secret"
    }, {id: 42, windowId: 7});

    expect(setup.openPopup).toHaveBeenCalledWith({windowId: 7});
    expect(setup.setBadgeText).not.toHaveBeenCalled();
    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe("dummy-selected-secret");
  });

  it("stashes a link URL for confirm-first even when instant push is enabled", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://oss.pwpush.com",
        apiToken: "",
        instantPushSelectedText: true,
        lastPushOptions: {expireAfterDays: 7, expireAfterViews: 5, retrievalStep: true}
      }
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_THIS_LINK,
      linkUrl: "https://example.com/docs"
    }, {id: 9});

    expect(setup.createPush).not.toHaveBeenCalled();
    expect(setup.storage.sessionMemory.contextMenuStash).toMatchObject({
      kind: "prefill",
      source: "link",
      payload: "https://example.com/docs"
    });
  });

  it("rejects non-http links without storing them", async () => {
    const setup = await setupContextMenuTest();
    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_THIS_LINK,
      linkUrl: "javascript:alert(1)"
    }, {id: 9});

    expect(setup.createPush).not.toHaveBeenCalled();
    expect(setup.storage.sessionMemory.contextMenuStash.kind).toBe("error");
    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe("");
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "!"});
  });

  it("opens Settings when no server is configured", async () => {
    const setup = await setupContextMenuTest({
      settings: {baseUrl: "", apiToken: "", instantPushSelectedText: false}
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-selected-secret"
    }, {id: 3});

    expect(setup.openOptionsPage).toHaveBeenCalledTimes(1);
    expect(setup.createPush).not.toHaveBeenCalled();
    expect(setup.storage.sessionMemory.contextMenuStash.kind).toBe("error");
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "!"});
  });

  it("creates an instant push without a passphrase and falls back to badge plus result stash when copy fails", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://oss.pwpush.com",
        apiToken: "",
        instantPushSelectedText: true,
        selectedWorkspaceId: null,
        lastPushOptions: {
          expireAfterDays: 3,
          expireAfterViews: 2,
          retrievalStep: false,
          passphrase: "ignored"
        }
      },
      copyResult: false
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-instant-secret"
    }, {id: 11, url: "https://example.com"});

    expect(setup.createPush).toHaveBeenCalledWith("dummy-instant-secret", expect.objectContaining({
      baseUrl: "https://oss.pwpush.com",
      passphrase: "",
      expireAfterDays: 3,
      expireAfterViews: 2,
      retrievalStep: false
    }));
    expect(setup.storage.sessionMemory.contextMenuStash).toMatchObject({
      kind: "result",
      shareUrl: "https://oss.pwpush.com/p/dummy-url-token",
      copied: false
    });
    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe(undefined);
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "1"});
    expect(setup.createDocument).toHaveBeenCalledWith(expect.objectContaining({
      reasons: ["CLIPBOARD"]
    }));
    expect(setup.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "copyToClipboard",
      target: "offscreen",
      text: "https://oss.pwpush.com/p/dummy-url-token"
    }));
    expect(setup.closeDocument).toHaveBeenCalledTimes(1);
    expect(setup.openPopup).toHaveBeenCalledTimes(1);
  });

  it("copies a custom-domain html_url instead of rewriting it onto the configured host", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://eu.example.com",
        apiToken: "dummy-token",
        instantPushSelectedText: true,
        lastPushOptions: {expireAfterDays: 7, expireAfterViews: 5, retrievalStep: true}
      },
      copyResult: true,
      createPushImpl: vi.fn(async () => ({
        ok: true,
        status: 201,
        data: {
          urlToken: "abc123",
          shareUrl: "https://custom.example.com/p/abc123/r"
        }
      }))
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-instant-secret"
    }, {id: 12});

    expect(setup.storage.sessionMemory.contextMenuStash).toMatchObject({
      kind: "result",
      shareUrl: "https://custom.example.com/p/abc123/r",
      copied: true
    });
    expect(setup.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "copyToClipboard",
      target: "offscreen",
      text: "https://custom.example.com/p/abc123/r"
    }));
  });

  it("falls back to the configured host plus token when instant push has no share URL", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://eu.example.com",
        apiToken: "dummy-token",
        instantPushSelectedText: true,
        lastPushOptions: {expireAfterDays: 7, expireAfterViews: 5, retrievalStep: true}
      },
      copyResult: true,
      createPushImpl: vi.fn(async () => ({
        ok: true,
        status: 201,
        data: {
          urlToken: "abc123",
          shareUrl: ""
        }
      }))
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-instant-secret"
    }, {id: 13});

    expect(setup.storage.sessionMemory.contextMenuStash.shareUrl).toBe("https://eu.example.com/p/abc123");
    expect(setup.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      text: "https://eu.example.com/p/abc123"
    }));
  });

  it("sets a copied badge when instant push clipboard injection succeeds", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://oss.pwpush.com",
        apiToken: "",
        instantPushSelectedText: true,
        lastPushOptions: {expireAfterDays: 7, expireAfterViews: 5, retrievalStep: true}
      },
      copyResult: true
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-instant-secret"
    }, {id: 11});

    expect(setup.storage.sessionMemory.contextMenuStash.copied).toBe(true);
    expect(setup.openPopup).not.toHaveBeenCalled();
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "OK"});
    expect(setup.createDocument).toHaveBeenCalledWith(expect.objectContaining({
      url: "src/offscreen/clipboard.html",
      reasons: ["CLIPBOARD"]
    }));
    expect(setup.closeDocument).toHaveBeenCalledTimes(1);
  });

  it("stashes API errors and shows an error badge", async () => {
    const setup = await setupContextMenuTest({
      settings: {
        baseUrl: "https://oss.pwpush.com",
        apiToken: "",
        instantPushSelectedText: true,
        lastPushOptions: {expireAfterDays: 7, expireAfterViews: 5, retrievalStep: true}
      },
      createPushImpl: vi.fn(async () => ({
        ok: false,
        errorMessage: "Unable to reach this server. Check URL, network, or CORS settings."
      }))
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "dummy-instant-secret"
    }, {id: 4});

    expect(setup.storage.sessionMemory.contextMenuStash).toMatchObject({
      kind: "error",
      payload: "dummy-instant-secret",
      message: "Unable to reach this server. Check URL, network, or CORS settings."
    });
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: "!"});
  });

  it("preserves newlines from the page selection instead of collapsed selectionText", async () => {
    const multiline = "-----BEGIN OPENSSH PRIVATE KEY-----\nalpha\nbravo\n-----END OPENSSH PRIVATE KEY-----";
    const setup = await setupContextMenuTest({
      executeScriptImpl: vi.fn(async () => [{result: multiline}])
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "-----BEGIN OPENSSH PRIVATE KEY----- alpha bravo -----END OPENSSH PRIVATE KEY-----",
      frameId: 0
    }, {id: 42, windowId: 1});

    expect(setup.executeScript).toHaveBeenCalledWith(expect.objectContaining({
      target: {tabId: 42, frameIds: [0]}
    }));
    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe(multiline);
  });

  it("falls back to selectionText when executeScript fails", async () => {
    const setup = await setupContextMenuTest({
      executeScriptImpl: vi.fn(async () => {
        throw new Error("Cannot access a chrome:// URL");
      })
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "collapsed-secret",
      frameId: 0
    }, {id: 7});

    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe("collapsed-secret");
  });

  it("falls back to selectionText when executeScript returns empty", async () => {
    const setup = await setupContextMenuTest({
      executeScriptImpl: vi.fn(async () => [{result: ""}])
    });

    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "fallback-secret",
      frameId: 2
    }, {id: 8});

    expect(setup.storage.sessionMemory.contextMenuStash.payload).toBe("fallback-secret");
  });

  it("ignores empty selected text", async () => {
    const setup = await setupContextMenuTest();
    await setup.module.handleContextMenuClick({
      menuItemId: setup.module.MENU_PUSH_SELECTED_TEXT,
      selectionText: "   "
    }, {id: 1});

    expect(setup.storage.sessionMemory.contextMenuStash).toBe(undefined);
    expect(setup.openPopup).not.toHaveBeenCalled();
  });

  it("clears the action badge and restores the default title", async () => {
    const setup = await setupContextMenuTest();
    await setup.module.clearActionAttention();
    expect(setup.setBadgeText).toHaveBeenCalledWith({text: ""});
    expect(setup.setTitle).toHaveBeenCalledWith({title: "Password Pusher"});
  });
});
