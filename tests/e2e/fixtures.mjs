import {mkdirSync} from "node:fs";
import path from "node:path";

const OPTIONS_PATH = "/src/options/options.html";
const settledInstallOptions = new WeakSet();

export function optionsPageUrl(extensionId) {
  return `chrome-extension://${extensionId}${OPTIONS_PATH}`;
}

export function isOptionsPageUrl(url, extensionId) {
  const href = String(url);
  if (!href.includes(OPTIONS_PATH)) {
    return false;
  }
  if (!extensionId) {
    return true;
  }
  return href.includes(`chrome-extension://${extensionId}/`);
}

export function artifactsDir(testInfo) {
  const dir =
    process.env.ARTIFACTS_DIR ||
    (typeof testInfo?.outputPath === "function" ? testInfo.outputPath() : "") ||
    path.resolve("test-results");
  mkdirSync(dir, {recursive: true});
  return dir;
}

export async function waitForExtension(context) {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker");
  }
  return serviceWorker;
}

export function extensionIdFromServiceWorker(serviceWorker) {
  return serviceWorker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1];
}

function findOpenOptionsPage(context, extensionId) {
  return context.pages().find((page) => !page.isClosed() && isOptionsPageUrl(page.url(), extensionId));
}

/**
 * Fresh installs have no baseUrl, so the service worker's onInstalled handler
 * calls chrome.runtime.openOptionsPage(). That navigation races with a test
 * that newPage()+goto(options.html) on a slow runner.
 *
 * Wait for the install-opened tab (existing about:blank may be reused, or a
 * new tab may appear) before the test creates pages or calls goto.
 */
export async function waitForInstallOpenedOptionsPage(context, extensionId) {
  const already = findOpenOptionsPage(context, extensionId);
  if (already) {
    await already.waitForLoadState("domcontentloaded");
    settledInstallOptions.add(context);
    return already;
  }

  const page = await new Promise((resolve) => {
    let finished = false;
    const watched = new Set();

    const finish = (found) => {
      if (finished) {
        return;
      }
      finished = true;
      context.off("page", onPage);
      resolve(found);
    };

    const watch = (candidate) => {
      if (!candidate || candidate.isClosed() || watched.has(candidate)) {
        return;
      }
      watched.add(candidate);
      candidate.waitForURL((url) => isOptionsPageUrl(url, extensionId), {timeout: 0})
        .then(() => finish(candidate))
        .catch(() => {});
    };

    const onPage = (created) => watch(created);

    context.on("page", onPage);
    for (const existing of context.pages()) {
      watch(existing);
    }
  });

  await page.waitForLoadState("domcontentloaded");
  settledInstallOptions.add(context);
  return page;
}

export async function readyExtension(context) {
  const serviceWorker = await waitForExtension(context);
  const extensionId = extensionIdFromServiceWorker(serviceWorker);
  if (!extensionId) {
    throw new Error("Unable to determine extension id from service worker URL");
  }
  await waitForInstallOpenedOptionsPage(context, extensionId);
  return {serviceWorker, extensionId};
}

/**
 * Open Settings without racing the install-time openOptionsPage() call.
 * Reuses the auto-opened tab when it is still around (reload so seeded
 * chrome.storage is visible). After that tab was closed, opens a new one —
 * safe because readyExtension/waitForInstallOpenedOptionsPage already let
 * the install navigation finish.
 */
export async function openOptionsPage(context, extensionId) {
  if (!settledInstallOptions.has(context)) {
    await waitForInstallOpenedOptionsPage(context, extensionId);
  }

  const optionsUrl = optionsPageUrl(extensionId);
  const existing = findOpenOptionsPage(context, extensionId);
  if (existing) {
    await existing.bringToFront();
    await existing.reload({waitUntil: "domcontentloaded"});
    await existing.waitForLoadState("networkidle");
    return existing;
  }

  const page = await context.newPage();
  await page.goto(optionsUrl, {waitUntil: "domcontentloaded"});
  await page.waitForLoadState("networkidle");
  return page;
}
