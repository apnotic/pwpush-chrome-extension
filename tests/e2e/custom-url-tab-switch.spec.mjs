import {promises as fs} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium, expect, test} from "@playwright/test";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionPath = path.resolve(__dirname, "../..");
const ARTIFACTS_DIR = "/opt/cursor/artifacts";
const DUMMY_CUSTOM_URL = "https://pwpush.example.invalid";

await fs.mkdir(ARTIFACTS_DIR, {recursive: true});

const COMMERCIAL_VERSION = {
  edition: "commercial",
  api_version: "2.1",
  application_version: "1.0.0"
};

async function waitForExtension(context) {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", {timeout: 5000});
  }
  return serviceWorker;
}

async function openOptionsPage(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#hostedTabButton")).toBeVisible();
  return page;
}

async function seedStorage(context, extensionId, settings) {
  const bgPage = await context.newPage();
  await bgPage.goto(`chrome-extension://${extensionId}/manifest.json`);
  await bgPage.evaluate((settings) => {
    return new Promise((resolve) => {
      chrome.storage.local.set({settings}, () => resolve());
    });
  }, settings);
  await bgPage.close();
}

async function stubPasswordPusherApis(context) {
  await context.route(/https:\/\/(us|eu|au|oss)\.pwpush\.com\/api\/v2\/|https:\/\/pwpush\.example\.invalid\/api\/v2\//, async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname === "/api/v2/version") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(COMMERCIAL_VERSION)
      });
      return;
    }

    if (url.pathname === "/api/v2/workspaces" || url.pathname === "/api/v2/requests") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({error: "unauthorized"})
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

async function stubHostPermission(page, originPattern) {
  await page.evaluate((originPattern) => {
    const originalContains = chrome.permissions.contains.bind(chrome.permissions);
    const originalRequest = chrome.permissions.request.bind(chrome.permissions);
    chrome.permissions.contains = async (perms) => {
      if (Array.isArray(perms?.origins) && perms.origins.includes(originPattern)) {
        return true;
      }
      return originalContains(perms);
    };
    chrome.permissions.request = async (perms) => {
      if (Array.isArray(perms?.origins) && perms.origins.includes(originPattern)) {
        return true;
      }
      return originalRequest(perms);
    };
  }, originPattern);
}

async function readSavedSettings(page) {
  return page.evaluate(() => {
    return new Promise((resolve) => {
      chrome.storage.local.get(["settings"], (result) => resolve(result.settings || {}));
    });
  });
}

async function switchToSelfHosted(page) {
  await page.click("#selfHostedTabButton");
  await expect(page.locator("#selfHostedTabButton")).toHaveClass(/active/);
  await expect(page.locator("#selfHostedPanel")).toBeVisible();
  await expect(page.locator("#customUrl")).toBeEnabled();
}

async function switchToHosted(page) {
  await page.click("#hostedTabButton");
  await expect(page.locator("#hostedTabButton")).toHaveClass(/active/);
  await expect(page.locator("#hostedPanel")).toBeVisible();
}

test.describe("Custom URL survives Hosted / Self-Hosted tab switches", () => {
  let context;
  let extensionId;

  test.beforeEach(async ({}, testInfo) => {
    context = await chromium.launchPersistentContext(testInfo.outputPath("user-data-dir"), {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 900},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });
    const serviceWorker = await waitForExtension(context);
    extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1];
    await stubPasswordPusherApis(context);
  });

  test.afterEach(async () => {
    await context?.close();
  });

  test("typed custom URL remains after switching to Hosted and back", async () => {
    const page = await openOptionsPage(context, extensionId);
    await switchToSelfHosted(page);
    await page.fill("#customUrl", DUMMY_CUSTOM_URL);
    await expect(page.locator("#customUrl")).toHaveValue(DUMMY_CUSTOM_URL);

    const serverCard = page.locator("section").filter({has: page.locator("#customUrl")});
    await serverCard.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_self_hosted_before_tab_round_trip.png")
    });
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_self_hosted_before_tab_round_trip_full.png"),
      fullPage: true
    });

    await switchToHosted(page);
    await switchToSelfHosted(page);

    await expect(page.locator("#customUrl")).toHaveValue(DUMMY_CUSTOM_URL);
    await expect(page.locator('input[name="serverChoice"][value="custom"]')).toBeChecked();
    await expect(page.locator("#statusMessage")).not.toContainText(/provide a server url/i);

    await serverCard.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_self_hosted_after_tab_round_trip.png")
    });
    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_self_hosted_after_tab_round_trip_full.png"),
      fullPage: true
    });
  });

  test("saved custom URL remains after switching to Hosted and back", async () => {
    await seedStorage(context, extensionId, {
      baseUrl: DUMMY_CUSTOM_URL,
      presetKey: "custom",
      apiToken: "",
      rememberApiToken: true
    });

    const page = await openOptionsPage(context, extensionId);
    await expect(page.locator("#selfHostedTabButton")).toHaveClass(/active/);
    await expect(page.locator("#customUrl")).toHaveValue(DUMMY_CUSTOM_URL);

    await switchToHosted(page);
    await switchToSelfHosted(page);

    await expect(page.locator("#customUrl")).toHaveValue(DUMMY_CUSTOM_URL);
    await expect(page.locator('input[name="serverChoice"][value="custom"]')).toBeChecked();
  });

  test("Save after switching back stores the custom URL", async () => {
    const page = await openOptionsPage(context, extensionId);
    await switchToSelfHosted(page);
    await page.fill("#customUrl", DUMMY_CUSTOM_URL);

    await switchToHosted(page);
    await switchToSelfHosted(page);
    await expect(page.locator("#customUrl")).toHaveValue(DUMMY_CUSTOM_URL);

    await stubHostPermission(page, "https://pwpush.example.invalid/*");
    await page.click("#saveButton");

    await expect(page.locator("#statusMessage")).not.toContainText(/provide a server url/i);
    await expect(page.locator("#statusMessage")).toContainText(/saved|succeed/i, {timeout: 8000});
    await expect(page.locator("#detectedServer")).toHaveText(DUMMY_CUSTOM_URL);

    const saved = await readSavedSettings(page);
    expect(saved.presetKey).toBe("custom");
    expect(saved.baseUrl).toBe(DUMMY_CUSTOM_URL);
  });

  test("Save while Hosted is selected still stores the hosted preset", async () => {
    const page = await openOptionsPage(context, extensionId);
    await switchToSelfHosted(page);
    await page.fill("#customUrl", DUMMY_CUSTOM_URL);

    await switchToHosted(page);
    await expect(page.locator('input[name="serverChoice"][value="us"]')).toBeChecked();

    await page.click("#saveButton");
    await expect(page.locator("#statusMessage")).not.toContainText(/provide a server url/i);
    await expect(page.locator("#statusMessage")).toContainText(/saved|succeed/i, {timeout: 8000});
    await expect(page.locator("#detectedServer")).toHaveText("https://us.pwpush.com");

    const saved = await readSavedSettings(page);
    expect(saved.presetKey).toBe("us");
    expect(saved.baseUrl).toBe("https://us.pwpush.com");
  });
});
