import {promises as fs} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium, expect, test} from "@playwright/test";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionPath = path.resolve(__dirname, "../..");
const ARTIFACTS_DIR = "/opt/cursor/artifacts";

await fs.mkdir(ARTIFACTS_DIR, {recursive: true});

const COMMERCIAL_VERSION = {
  edition: "commercial",
  api_version: "2.1",
  application_version: "1.0.0",
  features: {
    requests: {enabled: true},
    pushes: {file_attachments: {enabled: true}},
    workspaces: {enabled: true}
  }
};

const CUSTOM_HTML_URL = "https://custom.example.com/p/abc123/r";
const FALLBACK_TOKEN = "fallbacktoken";

async function waitForExtension(context) {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", {timeout: 5000});
  }
  return serviceWorker;
}

async function seedStorage(context, extensionId, settings, instanceStatus) {
  const bgPage = await context.newPage();
  await bgPage.goto(`chrome-extension://${extensionId}/manifest.json`);
  await bgPage.evaluate(({settings, instanceStatus}) => {
    return new Promise((resolve) => {
      chrome.storage.local.set({settings, instanceStatus}, () => resolve());
    });
  }, {settings, instanceStatus});
  await bgPage.close();
  await new Promise((resolve) => setTimeout(resolve, 150));
}

async function stubCreateApis(context, {includeHtmlUrl}) {
  await context.route(/https:\/\/eu\.pwpush\.com\/api\/v2\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/api/v2/version") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(COMMERCIAL_VERSION)
      });
      return;
    }

    if (url.pathname === "/api/v2/pushes" && request.method() === "POST") {
      const body = includeHtmlUrl
        ? {
          url_token: "abc123",
          html_url: CUSTOM_HTML_URL,
          json_url: "https://custom.example.com/p/abc123/r.json"
        }
        : {
          url_token: FALLBACK_TOKEN
        };
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(body)
      });
      return;
    }

    if (url.pathname.endsWith("/preview") && request.method() === "GET") {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({})
      });
      return;
    }

    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({})
    });
  });
}

async function openPopupAndPush(context, extensionId, payload) {
  const popupPage = await context.newPage();
  await popupPage.emulateMedia({colorScheme: "light"});
  await popupPage.setViewportSize({width: 430, height: 700});
  await popupPage.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  await popupPage.waitForLoadState("networkidle");
  await expect(popupPage.locator("#serverValue")).toHaveText("https://eu.pwpush.com");
  await popupPage.fill("#payload", payload);
  await expect(popupPage.locator("#pushButton")).toBeEnabled();
  await popupPage.click("#pushButton");
  return popupPage;
}

test.describe("Custom domain share URLs", () => {
  test("popup shows html_url on a custom domain when the API returns it", async ({}, testInfo) => {
    const context = await chromium.launchPersistentContext(testInfo.outputPath("user-data-custom"), {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 900},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    try {
      const serviceWorker = await waitForExtension(context);
      const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1];
      await stubCreateApis(context, {includeHtmlUrl: true});
      await seedStorage(context, extensionId, {
        baseUrl: "https://eu.pwpush.com",
        apiToken: "dummy-api-token",
        presetKey: "eu"
      }, {
        connected: true,
        instanceType: "pro",
        versionData: COMMERCIAL_VERSION
      });

      const popupPage = await openPopupAndPush(context, extensionId, "custom-domain-secret");
      await expect(popupPage.locator("#resultLink")).toHaveText(CUSTOM_HTML_URL, {timeout: 8000});
      await expect(popupPage.locator("#resultLink")).not.toContainText("eu.pwpush.com");

      await popupPage.locator(".popup").screenshot({
        path: path.join(ARTIFACTS_DIR, "popup-custom-domain-html-url.png")
      });
      await popupPage.close();
    } finally {
      await context.close();
    }
  });

  test("popup falls back to the configured host when html_url is missing", async ({}, testInfo) => {
    const context = await chromium.launchPersistentContext(testInfo.outputPath("user-data-fallback"), {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 900},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    try {
      const serviceWorker = await waitForExtension(context);
      const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1];
      await stubCreateApis(context, {includeHtmlUrl: false});
      await seedStorage(context, extensionId, {
        baseUrl: "https://eu.pwpush.com",
        apiToken: "dummy-api-token",
        presetKey: "eu"
      }, {
        connected: true,
        instanceType: "pro",
        versionData: COMMERCIAL_VERSION
      });

      const popupPage = await openPopupAndPush(context, extensionId, "fallback-host-secret");
      await expect(popupPage.locator("#resultLink")).toHaveText(
        `https://eu.pwpush.com/p/${FALLBACK_TOKEN}`,
        {timeout: 8000}
      );

      await popupPage.locator(".popup").screenshot({
        path: path.join(ARTIFACTS_DIR, "popup-share-url-fallback.png")
      });
      await popupPage.close();
    } finally {
      await context.close();
    }
  });
});
