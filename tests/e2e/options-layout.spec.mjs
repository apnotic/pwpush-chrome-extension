import {test, expect, chromium} from "@playwright/test";
import path from "node:path";
import {fileURLToPath} from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionPath = path.resolve(__dirname, "../..");
const ARTIFACTS_DIR = "/opt/cursor/artifacts";

async function waitForExtension(context) {
  let serviceWorker = context.serviceWorkers()[0];
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent("serviceworker", {timeout: 5000});
  }
  return serviceWorker;
}

test.describe("Options page two-column layout", () => {
  test("Wide viewport (1280x800): two columns with right-side blocks", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-wide");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];
    
    const page = await context.newPage();
    const optionsUrl = `chrome-extension://${extensionId}/src/options/options.html`;
    await page.goto(optionsUrl);
    await page.waitForLoadState("networkidle");

    // Check container uses grid
    const containerDisplay = await page.evaluate(() => {
      const container = document.querySelector(".container");
      const styles = window.getComputedStyle(container);
      return {
        display: styles.display,
        gridTemplateColumns: styles.gridTemplateColumns,
        gap: styles.gap
      };
    });

    expect(containerDisplay.display).toBe("grid");
    // Should have two columns (each around 50% with gap)
    expect(containerDisplay.gridTemplateColumns).toMatch(/\d+px \d+px/);

    // Check column layout and vertical gaps
    const layoutMetrics = await page.evaluate(() => {
      const leftColumn = document.querySelector(".column-left");
      const rightColumn = document.querySelector(".column-right");
      const brand = document.querySelector(".brand");
      const serverSection = Array.from(document.querySelectorAll("section")).find(s =>
        s.querySelector("h2")?.textContent.includes("Server selection")
      );
      const contextMenuSection = Array.from(document.querySelectorAll("section")).find(s =>
        s.querySelector("h2")?.textContent.includes("Right-click menus")
      );
      const detectedSection = Array.from(document.querySelectorAll("section")).find(s => 
        s.querySelector("h2")?.textContent.includes("Detected instance")
      );
      const aboutSection = Array.from(document.querySelectorAll("section")).find(s => 
        s.querySelector("h2")?.textContent.includes("About Password Pusher")
      );

      const leftColumnStyles = window.getComputedStyle(leftColumn);
      const rightColumnStyles = window.getComputedStyle(rightColumn);
      
      const brandRect = brand.getBoundingClientRect();
      const serverRect = serverSection.getBoundingClientRect();
      const contextMenuRect = contextMenuSection.getBoundingClientRect();
      const detectedRect = detectedSection.getBoundingClientRect();
      const aboutRect = aboutSection.getBoundingClientRect();

      return {
        leftColumn: {
          display: leftColumnStyles.display,
          flexDirection: leftColumnStyles.flexDirection,
          gap: leftColumnStyles.gap,
          x: leftColumn.getBoundingClientRect().x
        },
        rightColumn: {
          display: rightColumnStyles.display,
          flexDirection: rightColumnStyles.flexDirection,
          gap: rightColumnStyles.gap,
          x: rightColumn.getBoundingClientRect().x
        },
        brand: { x: brandRect.x, y: brandRect.y, bottom: brandRect.bottom },
        server: { x: serverRect.x, y: serverRect.y, bottom: serverRect.bottom },
        contextMenu: { x: contextMenuRect.x, y: contextMenuRect.y, bottom: contextMenuRect.bottom },
        detected: { x: detectedRect.x, y: detectedRect.y, bottom: detectedRect.bottom },
        about: { x: aboutRect.x, y: aboutRect.y, bottom: aboutRect.bottom },
        // Calculate gaps
        gapBrandToServer: serverRect.y - brandRect.bottom,
        gapContextMenuToDetected: detectedRect.y - contextMenuRect.bottom,
        gapDetectedToAbout: aboutRect.y - detectedRect.bottom,
        contextMenuParent: contextMenuSection.closest(".column-left, .column-right")?.className || ""
      };
    });

    // Check columns are flex column
    expect(layoutMetrics.leftColumn.display).toBe("flex");
    expect(layoutMetrics.leftColumn.flexDirection).toBe("column");
    expect(layoutMetrics.leftColumn.gap).toBe("24px");
    
    expect(layoutMetrics.rightColumn.display).toBe("flex");
    expect(layoutMetrics.rightColumn.flexDirection).toBe("column");
    expect(layoutMetrics.rightColumn.gap).toBe("24px");

    // Check columns are side by side
    expect(layoutMetrics.rightColumn.x).toBeGreaterThan(layoutMetrics.leftColumn.x);

    // Right-click menus sits at the top of the right column
    expect(layoutMetrics.contextMenuParent).toContain("column-right");
    expect(layoutMetrics.contextMenu.x).toBeGreaterThan(layoutMetrics.server.x);
    expect(layoutMetrics.contextMenu.y).toBeCloseTo(layoutMetrics.brand.y, 0);
    expect(layoutMetrics.detected.y).toBeGreaterThan(layoutMetrics.contextMenu.bottom);

    // Check vertical gaps are consistent (24px gap from flex)
    expect(layoutMetrics.gapBrandToServer).toBeCloseTo(24, 0);
    expect(layoutMetrics.gapContextMenuToDetected).toBeCloseTo(24, 0);
    expect(layoutMetrics.gapDetectedToAbout).toBeCloseTo(24, 0);

    console.log("Wide layout metrics:", layoutMetrics);

    await page.screenshot({path: path.join(ARTIFACTS_DIR, "options-wide-1280.png"), fullPage: true});
    await page.screenshot({path: path.join(ARTIFACTS_DIR, "options_settings_after_wide_1280.png"), fullPage: true});
    await context.close();
  });

  test("Narrow viewport (600px): single column stacked", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-narrow");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 600, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];
    
    const page = await context.newPage();
    const optionsUrl = `chrome-extension://${extensionId}/src/options/options.html`;
    await page.goto(optionsUrl);
    await page.waitForLoadState("networkidle");

    // Check container is single column
    const containerDisplay = await page.evaluate(() => {
      const container = document.querySelector(".container");
      const styles = window.getComputedStyle(container);
      return {
        display: styles.display,
        gridTemplateColumns: styles.gridTemplateColumns
      };
    });

    expect(containerDisplay.display).toBe("grid");
    
    // Check if single column
    const columnCount = containerDisplay.gridTemplateColumns.split(/\s+/).length;
    expect(columnCount).toBe(1);
    console.log("Narrow layout - gridTemplateColumns:", containerDisplay.gridTemplateColumns);
    
    // Check columns stack vertically and gaps remain consistent
    const layoutMetrics = await page.evaluate(() => {
      const leftColumn = document.querySelector(".column-left");
      const rightColumn = document.querySelector(".column-right");
      const brand = document.querySelector(".brand");
      const serverSection = Array.from(document.querySelectorAll("section")).find(s =>
        s.querySelector("h2")?.textContent.includes("Server selection")
      );
      const contextMenuSection = Array.from(document.querySelectorAll("section")).find(s =>
        s.querySelector("h2")?.textContent.includes("Right-click menus")
      );
      const detectedSection = Array.from(document.querySelectorAll("section")).find(s => 
        s.querySelector("h2")?.textContent.includes("Detected instance")
      );
      const aboutSection = Array.from(document.querySelectorAll("section")).find(s => 
        s.querySelector("h2")?.textContent.includes("About Password Pusher")
      );

      const leftColumnStyles = window.getComputedStyle(leftColumn);
      const rightColumnStyles = window.getComputedStyle(rightColumn);
      
      const brandRect = brand.getBoundingClientRect();
      const serverRect = serverSection.getBoundingClientRect();
      const contextMenuRect = contextMenuSection.getBoundingClientRect();
      const detectedRect = detectedSection.getBoundingClientRect();
      const aboutRect = aboutSection.getBoundingClientRect();
      const leftColumnRect = leftColumn.getBoundingClientRect();
      const rightColumnRect = rightColumn.getBoundingClientRect();

      return {
        leftColumn: {
          gap: leftColumnStyles.gap,
          x: leftColumnRect.x,
          y: leftColumnRect.y,
          width: leftColumnRect.width
        },
        rightColumn: {
          gap: rightColumnStyles.gap,
          x: rightColumnRect.x,
          y: rightColumnRect.y,
          width: rightColumnRect.width
        },
        contextMenu: { x: contextMenuRect.x, y: contextMenuRect.y, bottom: contextMenuRect.bottom },
        gapBrandToServer: serverRect.y - brandRect.bottom,
        gapContextMenuToDetected: detectedRect.y - contextMenuRect.bottom,
        gapDetectedToAbout: aboutRect.y - detectedRect.bottom,
        // Check vertical stacking: right column should be below left column
        leftColumnBottom: leftColumnRect.bottom,
        rightColumnTop: rightColumnRect.y,
        contextMenuParent: contextMenuSection.closest(".column-left, .column-right")?.className || ""
      };
    });

    // Gaps should still be 24px within each column
    expect(layoutMetrics.leftColumn.gap).toBe("24px");
    expect(layoutMetrics.rightColumn.gap).toBe("24px");
    expect(layoutMetrics.gapBrandToServer).toBeCloseTo(24, 0);
    expect(layoutMetrics.gapContextMenuToDetected).toBeCloseTo(24, 0);
    expect(layoutMetrics.gapDetectedToAbout).toBeCloseTo(24, 0);

    // Right column should be below left column (stacked)
    expect(layoutMetrics.rightColumnTop).toBeGreaterThanOrEqual(layoutMetrics.leftColumnBottom);
    expect(layoutMetrics.contextMenuParent).toContain("column-right");
    expect(layoutMetrics.contextMenu.y).toBeGreaterThanOrEqual(layoutMetrics.leftColumnBottom);

    console.log("Narrow layout metrics:", layoutMetrics);

    await page.screenshot({path: path.join(ARTIFACTS_DIR, "options-narrow-600.png"), fullPage: true});
    await page.screenshot({path: path.join(ARTIFACTS_DIR, "options_settings_after_narrow_600.png"), fullPage: true});
    await context.close();
  });

  test("Keyboard tab order: left column first, then right column", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-taborder");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];
    
    const page = await context.newPage();
    const optionsUrl = `chrome-extension://${extensionId}/src/options/options.html`;
    await page.goto(optionsUrl);
    await page.waitForLoadState("networkidle");

    // Get focusable elements in DOM order
    const focusableElements = await page.evaluate(() => {
      const selector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
      const elements = Array.from(document.querySelectorAll(selector));
      return elements.map(el => {
        // Find parent section and column
        let section = el.closest("section, header");
        let column = el.closest(".column-left, .column-right");
        let sectionName = "unknown";
        let columnName = "unknown";
        
        if (column) {
          columnName = column.classList.contains("column-left") ? "left" : "right";
        }
        
        if (section) {
          const heading = section.querySelector("h2");
          if (heading) {
            sectionName = heading.textContent.trim();
          } else if (section.classList.contains("brand")) {
            sectionName = "Brand header";
          }
        }
        return {
          tag: el.tagName,
          id: el.id || null,
          type: el.type || null,
          section: sectionName,
          column: columnName
        };
      });
    });

    console.log("Tab order (first 10):", focusableElements.slice(0, 10));

    const serverTabButtonIds = focusableElements
      .filter((el) => el.id === "hostedTabButton" || el.id === "selfHostedTabButton")
      .map((el) => el.id);
    expect(serverTabButtonIds).toEqual(["hostedTabButton", "selfHostedTabButton"]);

    // Check that left column sections appear before right column sections
    const leftColumnElements = focusableElements.filter(el => el.column === "left");
    const rightColumnElements = focusableElements.filter(el => el.column === "right");
    
    // Find indices of first element in each column
    const firstLeftIndex = focusableElements.findIndex(el => el.column === "left");
    const firstRightIndex = focusableElements.findIndex(el => el.column === "right");

    // Left column should come first in tab order
    if (firstLeftIndex !== -1 && firstRightIndex !== -1) {
      expect(firstLeftIndex).toBeLessThan(firstRightIndex);
    }

    console.log("Left column elements:", leftColumnElements.length);
    console.log("Right column elements:", rightColumnElements.length);

    await context.close();
  });

  test("Server tabs: Hosted by Apnotic is left; no saved server opens Hosted with no region selected", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-server-tabs");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];

    const page = await context.newPage();
    const optionsUrl = `chrome-extension://${extensionId}/src/options/options.html`;
    await page.goto(optionsUrl);
    await page.waitForLoadState("networkidle");

    const tabState = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll(".server-tabs .tab-button"));
      const panels = Array.from(document.querySelectorAll(".server-panel"));
      const hostedRect = document.querySelector("#hostedTabButton").getBoundingClientRect();
      const selfHostedRect = document.querySelector("#selfHostedTabButton").getBoundingClientRect();
      const checkedChoice = document.querySelector('input[name="serverChoice"]:checked');
      return {
        tabIds: tabs.map((tab) => tab.id),
        tabLabels: tabs.map((tab) => tab.textContent.trim()),
        tabAriaControls: tabs.map((tab) => tab.getAttribute("aria-controls")),
        panelIds: panels.map((panel) => panel.id),
        hostedX: hostedRect.x,
        selfHostedX: selfHostedRect.x,
        selfHostedActive: document.querySelector("#selfHostedTabButton").classList.contains("active"),
        hostedActive: document.querySelector("#hostedTabButton").classList.contains("active"),
        selfHostedPanelHidden: document.querySelector("#selfHostedPanel").classList.contains("hidden"),
        hostedPanelHidden: document.querySelector("#hostedPanel").classList.contains("hidden"),
        checkedServerChoice: checkedChoice ? checkedChoice.value : null
      };
    });

    expect(tabState.tabIds).toEqual(["hostedTabButton", "selfHostedTabButton"]);
    expect(tabState.tabLabels).toEqual(["Hosted by Apnotic", "Self-Hosted"]);
    expect(tabState.tabAriaControls).toEqual(["hostedPanel", "selfHostedPanel"]);
    expect(tabState.panelIds).toEqual(["hostedPanel", "selfHostedPanel"]);
    expect(tabState.hostedX).toBeLessThan(tabState.selfHostedX);
    expect(tabState.hostedActive).toBe(true);
    expect(tabState.selfHostedActive).toBe(false);
    expect(tabState.hostedPanelHidden).toBe(false);
    expect(tabState.selfHostedPanelHidden).toBe(true);
    expect(tabState.checkedServerChoice).toBeNull();

    const storedSettings = await page.evaluate(() => {
      return new Promise((resolve) => {
        chrome.storage.local.get(["settings"], (result) => resolve(result.settings || null));
      });
    });
    expect(storedSettings?.presetKey || "").toBe("");
    expect(storedSettings?.baseUrl || "").toBe("");

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_fresh_install_hosted_tab_active.png"),
      fullPage: true
    });

    await page.click("#selfHostedTabButton");
    await expect(page.locator("#selfHostedTabButton")).toHaveClass(/active/);
    await expect(page.locator("#selfHostedPanel")).toBeVisible();
    await expect(page.locator("#hostedPanel")).toBeHidden();
    await expect(page.locator('input[name="serverChoice"][value="custom"]')).toBeChecked();

    await context.close();
  });

  test("Saved hosted preset still opens the Hosted by Apnotic tab", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-saved-hosted");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];

    const seedPage = await context.newPage();
    await seedPage.goto(`chrome-extension://${extensionId}/manifest.json`);
    await seedPage.evaluate(() => {
      return new Promise((resolve) => {
        chrome.storage.local.set({
          settings: {
            baseUrl: "https://us.pwpush.com",
            presetKey: "us",
            apiToken: "",
            rememberApiToken: true
          }
        }, () => resolve());
      });
    });
    await seedPage.close();

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
    await page.waitForLoadState("networkidle");

    await expect(page.locator("#hostedTabButton")).toHaveClass(/active/);
    await expect(page.locator("#selfHostedTabButton")).not.toHaveClass(/active/);
    await expect(page.locator("#hostedPanel")).toBeVisible();
    await expect(page.locator("#selfHostedPanel")).toBeHidden();
    await expect(page.locator('input[name="serverChoice"][value="us"]')).toBeChecked();

    const hostedX = await page.locator("#hostedTabButton").evaluate((el) => el.getBoundingClientRect().x);
    const selfHostedX = await page.locator("#selfHostedTabButton").evaluate((el) => el.getBoundingClientRect().x);
    expect(hostedX).toBeLessThan(selfHostedX);

    await context.close();
  });

  test("Saved self-hosted URL still opens the Self-Hosted tab", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-saved-self-hosted");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];
    const dummySelfHostedUrl = "https://pwpush.example.invalid";

    const seedPage = await context.newPage();
    await seedPage.goto(`chrome-extension://${extensionId}/manifest.json`);
    await seedPage.evaluate((baseUrl) => {
      return new Promise((resolve) => {
        chrome.storage.local.set({
          settings: {
            baseUrl,
            presetKey: "custom",
            apiToken: "",
            rememberApiToken: true
          }
        }, () => resolve());
      });
    }, dummySelfHostedUrl);
    await seedPage.close();

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
    await page.waitForLoadState("networkidle");

    await expect(page.locator("#selfHostedTabButton")).toHaveClass(/active/);
    await expect(page.locator("#hostedTabButton")).not.toHaveClass(/active/);
    await expect(page.locator("#selfHostedPanel")).toBeVisible();
    await expect(page.locator("#hostedPanel")).toBeHidden();
    await expect(page.locator('input[name="serverChoice"][value="custom"]')).toBeChecked();
    await expect(page.locator("#customUrl")).toHaveValue(dummySelfHostedUrl);

    await page.screenshot({
      path: path.join(ARTIFACTS_DIR, "settings_saved_self_hosted_tab_active.png"),
      fullPage: true
    });

    await context.close();
  });

  test("About section renders the packaged Apnotic logo and links to apnotic.com", async ({}, testInfo) => {
    const userDataDir = testInfo.outputPath("user-data-apnotic-logo");
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      viewport: {width: 1280, height: 800},
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--headless=new"
      ]
    });

    const serviceWorker = await waitForExtension(context);
    const extensionId = serviceWorker.url().match(/chrome-extension:\/\/([^\/]+)/)?.[1];

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/options/options.html`);
    await page.waitForLoadState("networkidle");

    const logoLink = page.locator("#apnoticLogoLink");
    const logo = page.locator("#apnoticLogo");

    await expect(logoLink).toHaveAttribute("href", "https://www.apnotic.com");
    await expect(logoLink).toHaveAttribute("target", "_blank");
    await expect(logoLink).toHaveAttribute("rel", "noopener noreferrer");
    await expect(logo).toHaveAttribute("alt", "Apnotic logo");
    await expect(logo).toBeVisible();

    const naturalWidth = await logo.evaluate((img) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    const aboutSection = page.locator("section").filter({has: logo});
    await aboutSection.screenshot({path: path.join(ARTIFACTS_DIR, "settings_about_apnotic_logo.png")});
    await page.screenshot({path: path.join(ARTIFACTS_DIR, "settings_page_with_apnotic_logo.png"), fullPage: true});

    await page.emulateMedia({colorScheme: "dark"});
    await aboutSection.screenshot({path: path.join(ARTIFACTS_DIR, "settings_about_apnotic_logo_dark.png")});
    await page.screenshot({path: path.join(ARTIFACTS_DIR, "settings_page_with_apnotic_logo_dark.png"), fullPage: true});

    await context.close();
  });
});
