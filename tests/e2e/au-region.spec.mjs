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

async function stubHostedApis(context) {
  await context.route(/https:\/\/(us|eu|au)\.pwpush\.com\/api\/v2\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const origin = url.origin;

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

    if (url.pathname === "/api/v2/pushes" && request.method() === "POST") {
      const token = "auregiontoken";
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          url_token: token,
          html_url: `${origin}/p/${token}`
        })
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

async function readSavedSettings(page) {
  return page.evaluate(() => {
    return new Promise((resolve) => {
      chrome.storage.local.get(["settings"], (result) => resolve(result.settings || {}));
    });
  });
}

function hostedCard(page, presetKey) {
  return page.locator(`#hostedPanel label.choice-card:has(input[value="${presetKey}"])`);
}

test.describe("AU hosted region", () => {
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
    await stubHostedApis(context);
  });

  test.afterEach(async () => {
    await context?.close();
  });

  test("settings lists AU with US and EU, saves it, and popup push uses the AU host", async () => {
    const optionsPage = await context.newPage();
    await optionsPage.emulateMedia({colorScheme: "light"});
    await optionsPage.goto(`chrome-extension://${extensionId}/src/options/options.html`);
    await optionsPage.waitForLoadState("networkidle");
    await optionsPage.click("#hostedTabButton");

    const hostedValues = await optionsPage.locator('#hostedPanel input[name="serverChoice"]').evaluateAll(
      (inputs) => inputs.map((input) => input.value)
    );
    expect(hostedValues).toEqual(["us", "eu", "au", "oss"]);
    const manifest = await optionsPage.evaluate(() => chrome.runtime.getManifest());
    expect(manifest.host_permissions).toEqual([
      "https://oss.pwpush.com/*",
      "https://eu.pwpush.com/*",
      "https://us.pwpush.com/*"
    ]);
    expect(manifest.host_permissions).not.toContain("https://au.pwpush.com/*");
    expect(manifest.optional_host_permissions).toContain("https://*/*");
    await expect(optionsPage.locator('input[name="serverChoice"][value="au"]')).toBeVisible();
    await expect(hostedCard(optionsPage, "us").locator("strong")).toHaveText("us.pwpush.com");
    await expect(hostedCard(optionsPage, "eu").locator("strong")).toHaveText("eu.pwpush.com");
    await expect(hostedCard(optionsPage, "au").locator("strong")).toHaveText("au.pwpush.com");
    await expect(hostedCard(optionsPage, "oss").locator("strong")).toHaveText("oss.pwpush.com");
    await expect(optionsPage.locator("#hostedPanel")).not.toContainText("(Pro)");
    await expect(optionsPage.locator("#hostedPanel")).not.toContainText("(OSS)");
    await expect(hostedCard(optionsPage, "us").locator("small")).toHaveText(
      "United States. Free to use anonymously or with an account. Pro features available."
    );
    await expect(hostedCard(optionsPage, "eu").locator("small")).toHaveText(
      "European Union. Free to use anonymously or with an account. Pro features available."
    );
    await expect(hostedCard(optionsPage, "au").locator("small")).toHaveText(
      "Australia (Sydney). Free to use anonymously or with an account. Pro features available."
    );
    await expect(hostedCard(optionsPage, "oss").locator("small")).toHaveText(
      "The open source edition, run by Apnotic. Free."
    );

    await optionsPage.screenshot({
      path: path.join(ARTIFACTS_DIR, "options-region-selector-showing-au.png"),
      fullPage: true
    });

    await optionsPage.check('input[name="serverChoice"][value="au"]');
    await optionsPage.screenshot({
      path: path.join(ARTIFACTS_DIR, "options-au-selected-before-save.png"),
      fullPage: true
    });
    // Headless Chrome leaves chrome.permissions.request pending on the optional-host
    // prompt, so the test grants AU the same way a completed prompt would.
    await optionsPage.evaluate(() => {
      const originPattern = "https://au.pwpush.com/*";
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
    });
    await optionsPage.click("#saveButton");
    await expect(optionsPage.locator("#statusMessage")).toContainText(/saved|succeed/i, {timeout: 8000});
    await expect(optionsPage.locator("#detectedServer")).toHaveText("https://au.pwpush.com");
    await expect(optionsPage.locator('input[name="serverChoice"][value="au"]')).toBeChecked();
    expect(await optionsPage.evaluate(async () => {
      return chrome.permissions.contains({origins: ["https://au.pwpush.com/*"]});
    })).toBe(true);

    const savedAu = await readSavedSettings(optionsPage);
    expect(savedAu.presetKey).toBe("au");
    expect(savedAu.baseUrl).toBe("https://au.pwpush.com");

    await optionsPage.screenshot({
      path: path.join(ARTIFACTS_DIR, "options-au-selected-and-saved.png"),
      fullPage: true
    });

    const popupPage = await context.newPage();
    await popupPage.emulateMedia({colorScheme: "light"});
    await popupPage.setViewportSize({width: 430, height: 700});
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    await popupPage.waitForLoadState("networkidle");
    await expect(popupPage.locator("#serverValue")).toHaveText("https://au.pwpush.com");

    await popupPage.fill("#payload", "australia-region-secret");
    await expect(popupPage.locator("#pushButton")).toBeEnabled();
    await popupPage.click("#pushButton");
    await expect(popupPage.locator("#resultLink")).toContainText("https://au.pwpush.com/p/", {timeout: 8000});

    await popupPage.locator(".popup").screenshot({
      path: path.join(ARTIFACTS_DIR, "popup-au-push-flow.png")
    });
    await popupPage.close();

    await optionsPage.bringToFront();
    await optionsPage.check('input[name="serverChoice"][value="us"]');
    await optionsPage.click("#saveButton");
    await expect(optionsPage.locator("#detectedServer")).toHaveText("https://us.pwpush.com", {timeout: 8000});
    expect((await readSavedSettings(optionsPage)).presetKey).toBe("us");
    await optionsPage.screenshot({
      path: path.join(ARTIFACTS_DIR, "options-us-region-still-works.png"),
      fullPage: true
    });

    await optionsPage.check('input[name="serverChoice"][value="eu"]');
    await optionsPage.click("#saveButton");
    await expect(optionsPage.locator("#detectedServer")).toHaveText("https://eu.pwpush.com", {timeout: 8000});
    expect((await readSavedSettings(optionsPage)).presetKey).toBe("eu");
    await optionsPage.screenshot({
      path: path.join(ARTIFACTS_DIR, "options-eu-region-still-works.png"),
      fullPage: true
    });

    await optionsPage.close();
  });

  test("existing US and EU presets stay selected after reload", async () => {
    for (const region of ["us", "eu"]) {
      const host = `https://${region}.pwpush.com`;
      await seedStorage(context, extensionId, {
        baseUrl: host,
        presetKey: region
      }, {
        connected: true,
        instanceType: "pro",
        features: {supportsWorkspacesApi: "enabled", supportsRequestsApi: "enabled"},
        versionData: COMMERCIAL_VERSION
      });

      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
      await page.waitForLoadState("networkidle");
      await expect(page.locator('input[name="serverChoice"][value="' + region + '"]')).toBeChecked();
      await expect(page.locator("#hostedPanel")).toBeVisible();
      await expect(page.locator("#detectedServer")).toHaveText(host);
      await page.close();
    }
  });
});
