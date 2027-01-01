import { chromium } from "playwright-core";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "screenshots");
fs.mkdirSync(outDir, { recursive: true });

const server = await createServer({
  root,
  logLevel: "error",
  server: { port: 1432, strictPort: true, host: "127.0.0.1" },
});
await server.listen();

const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({
  viewport: { width: 860, height: 600 },
  deviceScaleFactor: 1,
});
const page = await context.newPage();

const shot = async (name) => {
  await page.mouse.move(4, 4);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log("saved", name);
};

const goHome = async () => {
  for (let i = 0; i < 4; i++) {
    if ((await page.locator(".search-input").count()) > 0) break;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(180);
  }
  await page.waitForSelector(".search-input");
};

try {
  await page.goto("http://127.0.0.1:1432", { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".search-input");
  await page.waitForSelector(".modal-card--welcome");
  await page.waitForTimeout(250);
  await shot("welcome");
  await page.locator(".modal-card--welcome .btn", { hasText: "Start using it" }).click();
  await page.waitForTimeout(300);
  await shot("home");

  await page.fill(".search-input", "code");
  await page.waitForTimeout(300);
  await shot("search");

  await page.fill(".search-input", "readme");
  await page.waitForTimeout(350);
  await page.keyboard.press("F3");
  await page.waitForSelector(".modal-card--preview");
  await page.waitForTimeout(250);
  await shot("file-preview");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  await page.fill(".search-input", "?");
  await page.waitForTimeout(250);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".help-view");
  await page.setViewportSize({ width: 920, height: 660 });
  await page.waitForTimeout(300);
  await shot("help");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(250);

  await page.fill(".search-input", "10 km to mi");
  await page.waitForTimeout(250);
  await shot("calculator");

  await page.fill(".search-input", "");
  await page.waitForTimeout(200);
  await page.locator(".result-row", { hasText: "Emoji Picker" }).click();
  await page.waitForSelector(".emoji-grid");
  await shot("emoji");

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.locator(".result-row", { hasText: "Clipboard History" }).click();
  await page.waitForSelector(".clipboard-glyph");
  await shot("clipboard");

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.locator(".result-row", { hasText: "Developer Toolbox" }).click();
  await page.waitForSelector(".toolbox-nav");
  await page.setViewportSize({ width: 920, height: 620 });
  await page.waitForTimeout(350);
  await page.locator(".toolbox-nav-item", { hasText: "Color Converter" }).click();
  await shot("toolbox");

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.locator(".result-row", { hasText: "Settings" }).click();
  await page.waitForSelector(".settings-nav");
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.waitForTimeout(350);
  await shot("settings");
  await page.locator(".settings-nav-item", { hasText: "Appearance" }).click();
  await page.locator(".segmented-item", { hasText: "Light" }).click();
  await shot("settings-light");

  await page.locator(".segmented-item", { hasText: "Dark" }).click();
  await page.locator(".settings-nav-item", { hasText: "Snippets" }).click();
  await page.locator(".btn", { hasText: "New" }).click();
  await page.fill("#snippet-name", "Email signature");
  await page.fill("#snippet-keyword", "sig");
  await page.fill("#snippet-content", "Best regards,\nIssac");
  await page.locator(".btn", { hasText: "Save snippet" }).click();
  await shot("settings-snippets");
  await page.locator(".toast").waitFor({ state: "detached", timeout: 3000 }).catch(() => {});

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(300);
  await page.locator(".result-row", { hasText: "Notes" }).click();
  await page.waitForSelector(".notes-empty");
  await page.locator(".btn", { hasText: "Create your first note" }).click();
  await page.waitForSelector(".note-title-input");
  await page.fill(".note-title-input", "Launch checklist");
  await page.fill(
    ".note-body-input",
    "1. Install the latest build\n2. Try Win+Space from the desktop\n3. Pin a clipboard entry\n4. Send feedback",
  );
  await page.setViewportSize({ width: 920, height: 620 });
  await page.waitForTimeout(400);
  await shot("notes");

  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.locator(".result-row", { hasText: "Settings" }).click();
  await page.waitForSelector(".settings-nav");
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.locator(".settings-nav-item", { hasText: "Appearance" }).click();
  await page.locator(".segmented-item", { hasText: "Light" }).click();
  await page.keyboard.press("Escape");
  await page.waitForSelector(".search-input");
  await page.setViewportSize({ width: 860, height: 600 });
  await page.waitForTimeout(350);
  await page.fill(".search-input", "");
  await page.waitForTimeout(200);
  await shot("home-light");

  // Screenshot editor (mock capture)
  const overlay = await context.newPage();
  await overlay.setViewportSize({ width: 1280, height: 720 });
  await overlay.goto("http://127.0.0.1:1432/?screenshot=1", { waitUntil: "networkidle" });
  await overlay.waitForSelector(".shot-canvas");
  await overlay.waitForTimeout(600);
  await overlay.mouse.move(100, 80);
  await overlay.mouse.down();
  await overlay.mouse.move(400, 250, { steps: 6 });
  await overlay.mouse.move(850, 545, { steps: 8 });
  await overlay.mouse.up();
  await overlay.waitForSelector(".shot-toolbar");
  await overlay.locator('.shot-tool-btn[aria-label="Arrow"]').click();
  await overlay.mouse.move(760, 480);
  await overlay.mouse.down();
  await overlay.mouse.move(660, 400, { steps: 6 });
  await overlay.mouse.move(560, 320, { steps: 6 });
  await overlay.mouse.up();
  await overlay.locator('.shot-color[aria-label="Color Amber"]').click();
  await overlay.locator('.shot-tool-btn[aria-label="Rectangle"]').click();
  await overlay.mouse.move(470, 300);
  await overlay.mouse.down();
  await overlay.mouse.move(760, 470, { steps: 8 });
  await overlay.mouse.up();
  await overlay.locator('.shot-tool-btn[aria-label="Text"]').click();
  await overlay.mouse.click(150, 470);
  await overlay.waitForSelector(".shot-text-input");
  await overlay.keyboard.type("Quick crop + annotate");
  await overlay.keyboard.press("Enter");
  await overlay.waitForTimeout(250);
  await overlay.screenshot({ path: path.join(outDir, "screenshot-tool.png") });
  console.log("saved screenshot-tool");
  await overlay.close();
} finally {
  await browser.close();
  await server.close();
}
