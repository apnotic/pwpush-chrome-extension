import {promises as fs} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium, expect, test} from "@playwright/test";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionPath = path.resolve(__dirname, "../..");
const ARTIFACTS_DIR = "/opt/cursor/artifacts";

await fs.mkdir(ARTIFACTS_DIR, {recursive: true});

const HOSTED_COPY = {
  us: {
    title: "us.pwpush.com",
    description: "United States. Free to use anonymously or with an account. Pro features available."
  },
  eu: {
    title: "eu.pwpush.com",
    description: "European Union. Free to use anonymously or with an account. Pro features available."
  },
  au: {
    title: "au.pwpush.com",
    description: "Australia (Sydney). Free to use anonymously or with an account. Pro features available."
  },
  oss: {
    title: "oss.pwpush.com",
    description: "The open source edition, run by Apnotic. Free."
  }
};

async function waitForExtension(context) {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", {timeout: 5000});
  }
  return serviceWorker;
}

function hostedCard(page, presetKey) {
  return page.locator(`#hostedPanel label.choice-card:has(input[value="${presetKey}"])`);
}

async function launchExtension(testInfo, extraOptions = {}) {
  const context = await chromium.launchPersistentContext(testInfo.outputPath("user-data-dir"), {
    channel: "chromium",
    headless: true,
    viewport: {width: 1280, height: 900},
    ...extraOptions,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      "--headless=new",
      ...(extraOptions.args || [])
    ]
  });
  // Never hit production Password Pusher hosts from this copy-only UI check.
  await context.route(/https:\/\/([a-z]+\.)?pwpush\.com\//i, async (route) => {
    await route.abort();
  });
  const serviceWorker = await waitForExtension(context);
  const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1];
  return {context, extensionId};
}

async function openHostedSettings(context, extensionId) {
  const page = await context.newPage();
  await page.emulateMedia({colorScheme: "light"});
  await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
  await page.waitForLoadState("networkidle");
  // Fresh Settings already opens the Hosted tab with no region selected.
  // Do not click the tab: that would auto-select us.pwpush.com.
  await expect(page.locator("#hostedTabButton")).toHaveClass(/active/);
  await expect(page.locator("#hostedPanel")).toBeVisible();
  await expect(page.locator('input[name="serverChoice"]:checked')).toHaveCount(0);
  return page;
}

async function expectHostedCopy(page) {
  await expect(page.locator("#hostedPanel")).not.toContainText("(Pro)");
  await expect(page.locator("#hostedPanel")).not.toContainText("(OSS)");
  for (const [presetKey, copy] of Object.entries(HOSTED_COPY)) {
    const card = hostedCard(page, presetKey);
    await expect(card.locator("strong")).toHaveText(copy.title);
    await expect(card.locator("small")).toHaveText(copy.description);
  }
}

async function expectHostedFlags(page) {
  for (const region of ["us", "eu", "au"]) {
    const flag = hostedCard(page, region).locator("img.hosted-flag");
    await expect(flag).toBeVisible();
    await expect(flag).toHaveAttribute("alt", "");
    await expect(flag).toHaveAttribute("aria-hidden", "true");
    await expect(flag).toHaveAttribute("src", new RegExp(`/assets/flags/${region}\\.svg$`));
    const box = await flag.boundingBox();
    expect(box?.width, `${region} flag width`).toBeGreaterThan(12);
    expect(box?.width, `${region} flag width`).toBeLessThan(22);
  }
  await expect(hostedCard(page, "oss").locator("img.hosted-flag")).toHaveCount(0);
}

test.describe("Hosted instance list copy", () => {
  test("English Settings Hosted tab uses hostname titles and free-to-use descriptions", async ({}, testInfo) => {
    const {context, extensionId} = await launchExtension(testInfo);
    const page = await openHostedSettings(context, extensionId);

    await expectHostedCopy(page);
    await expectHostedFlags(page);
    await expect(page.locator("#hostedTabButton")).toHaveText("Hosted by Apnotic");
    await expect(page.locator("#hostedPanel legend")).toHaveText("Hosted by Apnotic, LLC");

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-tab-en.png"),
      fullPage: true
    });
    await page.locator("#hostedPanel").screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-list-en.png")
    });

    await context.close();
  });

  test("English Settings Hosted tab flags remain readable in dark mode", async ({}, testInfo) => {
    const {context, extensionId} = await launchExtension(testInfo);
    const page = await openHostedSettings(context, extensionId);
    await page.emulateMedia({colorScheme: "dark"});
    await expectHostedCopy(page);
    await expectHostedFlags(page);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-tab-en-dark.png"),
      fullPage: true
    });
    await page.locator("#hostedPanel").screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-list-en-dark.png")
    });

    await context.close();
  });

  test("Japanese UI uses translated hosted descriptions", async ({}, testInfo) => {
    const {context, extensionId} = await launchExtension(testInfo, {
      locale: "ja-JP",
      args: ["--lang=ja"]
    });
    const page = await openHostedSettings(context, extensionId);

    await expect(page.locator("html")).toHaveAttribute("lang", /ja/i);
    await expect(page.locator("#hostedTabButton")).toHaveText("Apnoticのホスティング");
    await expect(page.locator("#hostedPanel legend")).toHaveText("Apnotic, LLCのホスティング");
    await expect(hostedCard(page, "us").locator("strong")).toHaveText("us.pwpush.com");
    await expect(hostedCard(page, "us").locator("small")).toHaveText(
      "米国。匿名でもアカウントでも無料で利用できます。Proの機能も利用できます。"
    );
    await expect(hostedCard(page, "eu").locator("small")).toHaveText(
      "欧州連合（EU）。匿名でもアカウントでも無料で利用できます。Proの機能も利用できます。"
    );
    await expect(hostedCard(page, "au").locator("small")).toHaveText(
      "オーストラリア（シドニー）。匿名でもアカウントでも無料で利用できます。Proの機能も利用できます。"
    );
    await expect(hostedCard(page, "oss").locator("small")).toHaveText(
      "Apnoticが運営するオープンソース版です。無料です。"
    );
    await expectHostedFlags(page);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-tab-ja.png"),
      fullPage: true
    });
    await page.locator("#hostedPanel").screenshot({
      path: path.join(ARTIFACTS_DIR, "settings-hosted-list-ja.png")
    });

    await context.close();
  });
});
