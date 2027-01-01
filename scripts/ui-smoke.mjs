import { chromium } from "playwright-core";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const passes = [];

function check(condition, message) {
  if (condition) {
    passes.push(message);
    console.log(`  ok  ${message}`);
  } else {
    failures.push(message);
    console.error(`FAIL  ${message}`);
  }
}

async function main() {
  const server = await createServer({
    root,
    logLevel: "error",
    server: { port: 1431, strictPort: true, host: "127.0.0.1" },
  });
  await server.listen();

  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({
    viewport: { width: 860, height: 600 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const url = "http://127.0.0.1:1431";
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector(".search-input");
    await page.waitForTimeout(500);

    const shotDir = path.join(root, "test-results", "ui");
    fs.mkdirSync(shotDir, { recursive: true });
    const shot = async (name) => {
      await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
    };

    const clearQuery = async () => {
      await page.fill(".search-input", "");
      await page.waitForTimeout(160);
    };
    const goHome = async () => {
      for (let i = 0; i < 4; i++) {
        if ((await page.locator(".search-input").count()) > 0) break;
        await page.keyboard.press("Escape");
        await page.waitForTimeout(180);
      }
      await page.waitForSelector(".search-input");
    };
    const expectToast = async (text) => {
      await page.locator(".toast", { hasText: text }).waitFor({ timeout: 2500 });
      check(true, `toast: ${text}`);
    };

    /* ------------------------------ home ------------------------------ */
    console.log("\n[home]");
    check((await page.locator(".search-input").count()) === 1, "launcher input present");
    const welcome = page.locator(".modal-card--welcome");
    await welcome.waitFor({ timeout: 2500 });
    check(
      (await welcome.locator(".welcome-title").textContent()) === "Welcome to SpotlightForWindows",
      "first run shows welcome tour",
    );
    check(
      (await welcome.locator(".welcome-highlights li").count()) >= 5,
      "welcome highlights what's new",
    );
    await shot("00-welcome");
    await welcome.locator(".btn", { hasText: "Start using it" }).click();
    await welcome.waitFor({ state: "detached", timeout: 2000 });
    await page.waitForTimeout(180);
    const focused = await page.evaluate(() =>
      document.activeElement?.classList.contains("search-input"),
    );
    check(Boolean(focused), "search input auto-focused");
    const quickTitles = await page.locator(".result-row .result-title").allTextContents();
    check(quickTitles.includes("Clipboard History"), "quick action: Clipboard History");
    check(quickTitles.includes("Developer Toolbox"), "quick action: Developer Toolbox");
    check(quickTitles.includes("Emoji Picker"), "quick action: Emoji Picker");
    check(quickTitles.includes("Notes"), "quick action: Notes");
    check(quickTitles.includes("Settings"), "quick action: Settings");
    check(
      (await page.locator(".section-title").first().textContent())?.includes("Quick Actions"),
      "home shows Quick Actions section",
    );
    check((await page.locator(".footer-hints").textContent())?.includes("Actions"), "footer hints show Actions");
    const coffee = page.locator(".app-footer .coffee-link");
    check((await coffee.count()) === 1 && (await coffee.isVisible()), "support link visible in footer");
    check(
      ((await coffee.textContent()) ?? "").trim() === "Buy me a coffee",
      "support link shows a visible label",
    );
    const coffeeBox = await coffee.boundingBox();
    check(
      Boolean(coffeeBox && coffeeBox.x > 0 && coffeeBox.x + coffeeBox.width <= 860),
      "support link fits inside the footer at 860px",
    );
    await shot("01-home");

    /* --------------------------- calculator --------------------------- */
    console.log("\n[calculator & conversions]");
    await page.fill(".search-input", "2+2*3");
    await page.waitForSelector(".preview-result");
    check((await page.locator(".result-title").first().textContent()) === "8", "2+2*3 = 8");
    check((await page.locator(".preview-result").textContent()) === "8", "preview shows calculator result");
    await page.keyboard.press("Control+Enter");
    await expectToast("Copied result");
    await page.keyboard.press("Escape");
    check((await page.inputValue(".search-input")) === "", "Esc clears the query");
    await shot("02-calculator");

    await page.fill(".search-input", "10 km to mi");
    await page.waitForTimeout(220);
    check(
      (await page.locator(".result-title").first().textContent()) === "6.213712 mi",
      "10 km to mi converts to 6.213712 mi",
    );
    await page.fill(".search-input", "100 c to f");
    await page.waitForTimeout(220);
    check((await page.locator(".result-title").first().textContent())?.includes("212"), "100 °C = 212 °F");
    await page.fill(".search-input", "#FFB62E");
    await page.waitForTimeout(220);
    check((await page.locator(".result-title").first().textContent()) === "#FFB62E", "inline hex color detection");
    await page.fill(".search-input", "1766580000");
    await page.waitForTimeout(220);
    check(
      (await page.locator(".preview-kind").first().textContent())?.length > 0 &&
        (await page.locator(".detail-row").count()) >= 4,
      "inline timestamp detection",
    );

    /* ---------------------------- emoji mode -------------------------- */
    console.log("\n[emoji inline mode]");
    await page.fill(".search-input", ":rocket");
    await page.waitForTimeout(260);
    check((await page.locator(".result-title").first().textContent()) === "Rocket", ":rocket finds Rocket");
    check((await page.locator(".result-row").count()) === 1, "emoji fuzzy noise is filtered");
    check((await page.locator(".search-mode").textContent()) === "Emoji", "emoji mode pill shown");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(160);

    /* --------------------------- quicklinks --------------------------- */
    console.log("\n[quicklinks & web fallback]");
    await page.fill(".search-input", "gh tauri");
    await page.waitForTimeout(250);
    check(
      (await page.locator(".result-title").first().textContent())?.includes("Search GitHub for “tauri”"),
      "keyword quicklink builds dynamic title",
    );
    check(
      (await page.locator(".preview-url").textContent())?.includes("github.com/search?q=tauri"),
      "keyword quicklink builds URL",
    );
    await page.fill(".search-input", "snap window top");
    await page.waitForTimeout(250);
    check(
      (await page.locator(".result-title").first().textContent()) === "Snap Window Top",
      "exact window command outranks loosely matching commands and files",
    );
    await page.fill(".search-input", "readme");
    await page.waitForTimeout(350);
    const sections = await page.locator(".section-title").allTextContents();
    check((await page.locator(".result-title").first().textContent()) === "README.md", "exact file result ranks first for readme");
    check(sections.some((s) => s.includes("Files")), "file search returns Files section");
    check(
      (await page.locator(".result-title").allTextContents()).includes("README.md"),
      "file search finds README.md from mock index",
    );
    check(sections.some((s) => s.includes("Search the web")), "web fallbacks shown");

    /* ------------------------- scopes & previews ------------------------ */
    console.log("\n[search scopes & previews]");
    await page.fill(".search-input", "app:spot");
    await page.waitForTimeout(300);
    check(
      (await page.locator(".section-title").allTextContents()).every((s) => s.includes("Applications")),
      "app: scope limits results to applications",
    );
    check(
      (await page.locator(".result-title").allTextContents()).includes("Spotify"),
      "app:spot finds Spotify",
    );
    await page.fill(".search-input", "ext:pdf resume");
    await page.waitForTimeout(420);
    check(
      (await page.locator(".result-title").allTextContents()).includes("Issac_John_Resume_v2.pdf"),
      "ext:pdf filter finds a PDF",
    );
    check(
      (await page.locator(".section-title").allTextContents()).every((s) => s.includes("Files")),
      "file filters imply the Files scope",
    );
    await page.fill(".search-input", "type:image");
    await page.waitForTimeout(420);
    check(
      (await page.locator(".result-title").allTextContents()).some((t) => t.includes("dashboard.png")),
      "type:image lists image files",
    );
    await page.fill(".search-input", "readme");
    await page.waitForTimeout(360);
    await page.keyboard.press("F3");
    await page.waitForSelector(".modal-card--preview");
    check(
      (await page.locator(".file-preview-text").textContent())?.includes("README.md"),
      "F3 opens a text preview for the selected file",
    );
    await shot("02b-file-preview");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    check((await page.locator(".modal-card--preview").count()) === 0, "Escape closes the preview");
    const focusAfterPreview = await page.evaluate(() =>
      document.activeElement?.classList.contains("search-input"),
    );
    check(Boolean(focusAfterPreview), "focus returns to the search input after preview");

    /* ------------------- windows settings + natural -------------------- */
    console.log("\n[windows settings & natural language]");
    await page.fill(".search-input", "wifi");
    await page.waitForTimeout(300);
    check(
      (await page.locator(".section-title").allTextContents()).some((s) => s.includes("Windows Settings")),
      "typing wifi surfaces a Windows Settings page",
    );
    check(
      (await page.locator(".result-title").allTextContents()).includes("Wi-Fi"),
      "Windows Settings result is Wi-Fi",
    );
    await page.fill(".search-input", "timer 5m");
    await page.waitForTimeout(260);
    check(
      (await page.locator(".result-title").first().textContent()) === "Start a 5-minute timer",
      "timer 5m natural-language result appears",
    );
    await page.keyboard.press("Enter");
    await expectToast("Timer set for");
    await page.fill(".search-input", "shutdown in 30 minutes");
    await page.waitForTimeout(260);
    check(
      (await page.locator(".result-title").first().textContent()) === "Shut down in 30 minutes",
      "shutdown in 30 minutes natural-language result appears",
    );
    await page.fill(".search-input", "remind me in 20 minutes to stretch");
    await page.waitForTimeout(260);
    check(
      (await page.locator(".result-title").first().textContent())?.includes("Remind me in 20 minutes to stretch"),
      "reminder natural-language result appears",
    );
    await page.fill(".search-input", "ps firefox");
    await page.waitForTimeout(500);
    check(
      (await page.locator(".section-title").allTextContents()).some((s) => s.includes("Processes")),
      "ps search shows the Processes section",
    );
    check(
      (await page.locator(".result-title").first().textContent()) === "firefox.exe",
      "ps firefox finds the process",
    );
    await page.keyboard.press("Enter");
    await page.waitForSelector(".modal-card");
    check(
      (await page.locator(".modal-title").textContent()) === "End firefox.exe?",
      "ending a process asks for confirmation",
    );
    await page.locator(".modal-card .btn", { hasText: "Cancel" }).click();
    await page.waitForTimeout(120);

    /* ------------------------------ help ------------------------------- */
    console.log("\n[help view]");
    await page.fill(".search-input", "?");
    await page.waitForTimeout(250);
    check(
      (await page.locator(".result-title").first().textContent()) === "Help & Shortcuts",
      "? query offers Help & Shortcuts",
    );
    await page.keyboard.press("Enter");
    await page.waitForSelector(".help-view");
    check(
      (await page.locator(".help-view .panel-title").textContent()) === "Help & Shortcuts",
      "help view opens",
    );
    check((await page.locator(".help-card").count()) >= 6, "help view shows shortcut and syntax cards");
    check(
      (await page.locator(".help-view").textContent())?.toLowerCase().includes("screenshot"),
      "help view documents the screenshot tool",
    );
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");
    await clearQuery();

    /* -------------------------- screenshot tools ---------------------- */
    console.log("\n[screenshot commands]");
    await page.fill(".search-input", "screenshot");
    await page.waitForTimeout(350);
    const shotTitles = await page.locator(".result-title").allTextContents();
    check(shotTitles.includes("Screenshot"), "screenshot command appears in search");
    check(shotTitles.includes("Capture Full Screen"), "full-screen capture command appears");
    check(shotTitles.includes("Capture Window"), "window capture command appears");
    await clearQuery();

    /* --------------------------- emoji view --------------------------- */
    console.log("\n[emoji picker view]");
    await page.locator(".result-row", { hasText: "Emoji Picker" }).click();
    await page.waitForSelector(".emoji-grid");
    check((await page.locator(".panel-title").textContent()) === "Emoji Picker", "emoji view opens");
    await page.keyboard.type("rocket");
    await page.waitForTimeout(200);
    check((await page.locator(".emoji-cell").count()) === 1, "emoji search filters to one result");
    check((await page.locator(".preview-emoji-big").textContent()) === "🚀", "emoji preview shows rocket");
    await page.keyboard.press("Control+Enter");
    await expectToast("Copied 🚀");
    await page.locator(".view-search-input").fill("");
    await page.waitForTimeout(150);
    await page.locator(".chip", { hasText: "Smileys" }).click();
    await page.waitForTimeout(150);
    check((await page.locator(".emoji-cell").count()) > 20, "category chips filter the grid");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");

    /* ------------------------- clipboard view ------------------------- */
    console.log("\n[clipboard history]");
    await page.locator(".result-row", { hasText: "Clipboard History" }).click();
    await page.waitForSelector(".panel-title");
    check((await page.locator(".panel-title").textContent()) === "Clipboard History", "clipboard view opens");
    check((await page.locator(".list-pane .result-row").count()) === 5, "seeded clipboard entries shown");
    await page.keyboard.press("Control+Enter");
    await expectToast("Copied to clipboard");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(100);
    await page.keyboard.press("Control+P");
    await page.waitForTimeout(200);
    check(
      (await page.locator(".panel-subtitle").textContent())?.includes("2 pinned"),
      "Ctrl+P pins the selected clipboard entry",
    );
    await page.locator(".btn", { hasText: "Clear unpinned" }).click();
    await page.waitForSelector(".modal-card");
    check(
      (await page.locator(".modal-title").textContent()) === "Clear clipboard history?",
      "clear clipboard opens confirm dialog",
    );
    await page.locator(".modal-card .btn", { hasText: "Cancel" }).click();
    await page.waitForTimeout(100);
    check((await page.locator(".modal-card").count()) === 0, "confirm dialog closes on Cancel");
    await page.locator(".preview-actions .btn-ghost-danger").click();
    await page.waitForTimeout(200);
    check((await page.locator(".list-pane .result-row").count()) === 4, "Delete removes selected entry");
    await page.locator(".list-pane .result-row", { hasText: "Image" }).first().click();
    await page.waitForTimeout(250);
    check((await page.locator(".clip-image-preview").count()) === 1, "clipboard image entry previews");
    await page.locator(".list-pane .result-row", { hasText: "Report.pdf" }).first().click();
    await page.waitForTimeout(200);
    check((await page.locator(".clip-files-list .clip-file-row").count()) === 2, "clipboard file list shows files");
    await shot("03-clipboard");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");

    /* ----------------------------- toolbox ---------------------------- */
    console.log("\n[developer toolbox]");
    await page.locator(".result-row", { hasText: "Developer Toolbox" }).click();
    await page.waitForSelector(".toolbox-nav");
    check((await page.locator(".panel-title").textContent()) === "Developer Toolbox", "toolbox view opens");
    const uuid = await page.locator(".tool-code").first().textContent();
    check(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid ?? ""),
      "UUID generator emits v4 UUIDs",
    );
    await page.locator(".toolbox-nav-item", { hasText: "Base64" }).click();
    await page.fill("#b64-input", "hello");
    await page.waitForTimeout(150);
    check((await page.locator(".tool-output").textContent()) === "aGVsbG8=", "Base64 encode works");
    await page.locator(".btn", { hasText: "Copy output" }).click();
    await expectToast("Copied to clipboard");
    await page.locator(".segmented-item", { hasText: "Decode" }).click();
    await page.fill("#b64-input", "aGVsbG8=");
    await page.waitForTimeout(150);
    check((await page.locator(".tool-output").textContent()) === "hello", "Base64 decode works");
    await page.locator(".toolbox-nav-item", { hasText: "JSON Formatter" }).click();
    await page.fill("#json-input", '{"a":1,"b":[1,2]}');
    await page.locator(".btn", { hasText: "Format" }).click();
    check((await page.locator(".tool-output").textContent())?.includes('\n  "a": 1'), "JSON formatter works");
    await page.locator(".toolbox-nav-item", { hasText: "Password Generator" }).click();
    await page.waitForTimeout(150);
    const pwd = await page.locator(".tool-code--password").textContent();
    check((pwd ?? "").length === 20, "password generator default length 20");
    await page.locator(".check-chip", { hasText: "!@#$" }).click();
    await page.waitForTimeout(150);
    const pwd2 = await page.locator(".tool-code--password").textContent();
    check(/^[a-zA-Z0-9]+$/.test(pwd2 ?? ""), "password symbols can be disabled");
    await shot("04-toolbox");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");

    /* ---------------------------- settings ---------------------------- */
    console.log("\n[settings]");
    await page.locator(".result-row", { hasText: "Settings" }).click();
    await page.waitForSelector(".settings-nav");
    check((await page.locator(".panel-title").last().textContent()) === "Settings", "settings view opens");
    check((await page.locator(".hotkey-current").first().textContent())?.includes("Win"), "hotkey shown in General");
    check(
      (await page.locator(".hotkey-current").nth(1).textContent())?.includes("Alt"),
      "clipboard hotkey shown in General",
    );
    check(
      (await page.locator(".hotkey-current").nth(2).textContent())?.includes("PrintScreen"),
      "screenshot hotkey shown in General",
    );
    await page.fill("#index-root-input", "D:\\Projects");
    await page.locator(".btn", { hasText: "Add" }).click();
    await page.waitForTimeout(200);
    check(
      (await page.locator(".index-root-chip--custom").textContent())?.includes("D:\\Projects"),
      "custom file search folder can be added",
    );
    await page.locator(".link-btn", { hasText: "Reset to default folders" }).click();
    await page.waitForTimeout(200);
    check((await page.locator(".index-root-chip--custom").count()) === 0, "file search folders reset to defaults");

    await page.locator(".settings-nav-item", { hasText: "Commands" }).click();
    await page.locator(".btn", { hasText: "Create your first command" }).click();
    await page.fill("#command-name", "Open Notes");
    await page.fill("#command-keyword", "mynotes");
    await page.fill("#command-line", "notepad");
    await page.locator(".btn", { hasText: "Save command" }).click();
    await expectToast("Custom command saved");
    check((await page.locator(".manager-list-item").count()) === 1, "custom command appears in list");
    await page.locator(".settings-nav-item", { hasText: "Diagnostics" }).click();
    await page.waitForSelector(".diag-grid");
    check(
      (await page.locator(".diag-grid").textContent())?.includes("Memory"),
      "diagnostics shows memory usage",
    );
    check((await page.locator(".diag-log").count()) === 1, "diagnostics shows recent logs");
    check(
      (await page.locator(".btn", { hasText: "Send test notification" }).count()) === 1,
      "diagnostics offers a test notification",
    );
    await shot("04b-diagnostics");
    await page.locator(".settings-nav-item", { hasText: "Snippets" }).click();
    await page.locator(".btn", { hasText: "Create your first snippet" }).click();
    await page.fill("#snippet-name", "Signature");
    await page.fill("#snippet-keyword", "sig");
    await page.fill("#snippet-content", "Best regards,\nIssac");
    await page.locator(".btn", { hasText: "Save snippet" }).click();
    await expectToast("Snippet saved");
    check(
      (await page.locator(".manager-list-item").count()) === 1,
      "new snippet appears in the list",
    );

    await page.locator(".settings-nav-item", { hasText: "Quicklinks" }).click();
    await page.locator(".btn", { hasText: "New" }).click();
    await page.fill("#ql-name", "Example Search");
    await page.fill("#ql-keyword", "ex");
    await page.fill("#ql-url", "https://example.com/search?q={query}");
    await page.locator(".btn", { hasText: "Save quicklink" }).click();
    await expectToast("Quicklink saved");
    check(
      (await page.locator(".manager-list-item").count()) === 7,
      "quicklink added to the list",
    );
    await page.locator(".manager-list-item", { hasText: "Example Search" }).click();
    await page.locator(".btn", { hasText: "Delete" }).click();
    await page.waitForSelector(".modal-card");
    await page.locator(".modal-card .btn-danger").click();
    await expectToast("Quicklink deleted");
    await page.waitForTimeout(150);
    check(
      (await page.locator(".manager-list-item").count()) === 6,
      "quicklink deleted after confirmation",
    );

    await page.locator(".settings-nav-item", { hasText: "Appearance" }).click();
    await page.locator(".segmented-item", { hasText: "Light" }).click();
    await page.waitForTimeout(150);
    check(
      (await page.evaluate(() => document.documentElement.dataset.theme)) === "light",
      "light theme applies to document",
    );
    await shot("05-settings-light");
    await page.locator(".segmented-item", { hasText: "Dark" }).click();
    await page.locator(".accent-tile", { hasText: "Ultra Violet" }).click();
    await page.waitForTimeout(100);
    check(
      (await page.evaluate(() => document.documentElement.dataset.accent)) === "violet",
      "accent color applies to document",
    );
    await shot("06-settings-appearance");
    await page.locator(".accent-tile", { hasText: "Spotlight Amber" }).click();

    await page.locator(".settings-nav-item", { hasText: "Updates" }).click();
    await page.locator(".btn", { hasText: "Check for Updates" }).click();
    await page.waitForSelector(".update-banner--error");
    check(
      (await page.locator(".update-banner--error").textContent())?.includes("desktop app"),
      "manual update check surfaces API errors clearly",
    );
    await page.locator(".settings-nav-item", { hasText: "About" }).click();
    check(
      (await page.locator(".about-hero").textContent())?.includes("SpotlightForWindows"),
      "About section renders brand",
    );
    check(
      (await page.locator(".btn", { hasText: "Copy backup" }).count()) === 1 &&
        (await page.locator(".btn", { hasText: "Import from clipboard" }).count()) === 1,
      "About offers backup export and import",
    );
    await page.locator(".btn", { hasText: "Copy backup" }).click();
    await expectToast("Backup copied to clipboard");
    await page.locator(".btn", { hasText: "Copy repo link" }).click();
    await expectToast("Copied to clipboard");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");

    await page.fill(".search-input", "mynotes");
    await page.waitForTimeout(280);
    check(
      (await page.locator(".result-title").allTextContents()).includes("Open Notes"),
      "custom command searchable by keyword",
    );
    check(
      (await page.locator(".section-title").allTextContents()).some((s) => s.includes("Custom Commands")),
      "custom command section shown",
    );
    await clearQuery();

    /* --------------------------- snippets ----------------------------- */
    console.log("\n[snippets & action panel]");
    await page.fill(".search-input", "signature");
    await page.waitForTimeout(250);
    check(
      (await page.locator(".result-title").allTextContents()).includes("Signature"),
      "snippet searchable by name",
    );
    await page.keyboard.press("Control+Enter");
    await expectToast("Copied snippet");
    await page.keyboard.press("Control+K");
    await page.waitForSelector(".action-panel");
    check(
      (await page.locator(".action-row").allTextContents()).some((t) => t.includes("Paste snippet")),
      "action panel shows primary action",
    );
    check(
      (await page.locator(".action-row").allTextContents()).some((t) => t.includes("Copy only")),
      "action panel shows secondary action",
    );
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(100);
    check(
      (await page.locator(".action-row--selected").textContent())?.includes("Copy only"),
      "arrow keys navigate action panel",
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    check((await page.locator(".action-panel").count()) === 0, "Esc closes action panel");
    await clearQuery();

    /* ------------------------------ notes ----------------------------- */
    console.log("\n[notes]");
    await page.locator(".result-row", { hasText: "Notes" }).click();
    await page.waitForSelector(".notes-empty");
    await page.locator(".btn", { hasText: "Create your first note" }).click();
    await page.waitForSelector(".note-title-input");
    await page.fill(".note-title-input", "Grocery List");
    await page.fill(".note-body-input", "Milk, eggs, coffee");
    await page.waitForTimeout(350);
    await shot("07-notes");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");
    await page.fill(".search-input", "grocery");
    await page.waitForTimeout(250);
    check(
      (await page.locator(".result-title").allTextContents()).includes("Grocery List"),
      "notes are searchable from the launcher",
    );
    await page.keyboard.press("Enter");
    await page.waitForSelector(".note-title-input");
    check(
      (await page.inputValue(".note-title-input")) === "Grocery List",
      "selecting a note opens it in the editor",
    );
    await page.locator(".btn", { hasText: "Copy note" }).click();
    await expectToast("Copied note");
    await page.locator(".btn", { hasText: "Delete" }).click();
    await page.waitForSelector(".modal-card");
    await page.locator(".modal-card .btn-danger").click();
    await page.waitForSelector(".notes-empty");
    check(true, "note deleted after confirmation");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-input");

    /* ------------------------ screenshot overlay ---------------------- */
    console.log("\n[screenshot overlay]");
    const shotErrors = [];
    const shotPage = await context.newPage();
    shotPage.on("pageerror", (err) => shotErrors.push(err.message));
    try {
      await shotPage.goto(`${url}/?screenshot=1`, { waitUntil: "networkidle" });
      await shotPage.waitForSelector(".shot-canvas");
      await shotPage.waitForTimeout(450);
      check((await shotPage.locator(".shot-hint").count()) === 1, "screenshot overlay shows selection hint");
      await shotPage.mouse.move(240, 180);
      await shotPage.mouse.down();
      await shotPage.mouse.move(360, 280, { steps: 6 });
      await shotPage.mouse.move(620, 460, { steps: 10 });
      await shotPage.mouse.up();
      await shotPage.waitForSelector(".shot-toolbar");
      check((await shotPage.locator(".shot-tool-btn").count()) === 9, "screenshot toolbar has annotation tools");
      check((await shotPage.locator(".shot-color").count()) === 6, "screenshot toolbar has color swatches");
      await shotPage.locator('.shot-tool-btn[aria-label="Rectangle"]').click();
      await shotPage.mouse.move(300, 240);
      await shotPage.mouse.down();
      await shotPage.mouse.move(430, 330, { steps: 6 });
      await shotPage.mouse.up();
      await shotPage.waitForTimeout(120);
      check(
        !(await shotPage.locator('.shot-icon-btn[aria-label="Undo"]').isDisabled()),
        "drawing an annotation enables undo",
      );
      await shotPage.locator('.shot-tool-btn[aria-label="Text"]').click();
      await shotPage.mouse.click(360, 380);
      await shotPage.waitForSelector(".shot-text-input");
      await shotPage.keyboard.type("Hello");
      await shotPage.keyboard.press("Enter");
      await shotPage.waitForTimeout(150);
      await shotPage.locator('.shot-icon-btn[aria-label="Undo"]').click();
      await shotPage.waitForTimeout(100);
      check(
        !(await shotPage.locator('.shot-icon-btn[aria-label="Undo"]').isDisabled()),
        "undo removes only the last annotation",
      );
      await shotPage.locator('.shot-icon-btn[aria-label="Clear annotations"]').click();
      await shotPage.waitForTimeout(100);
      check(
        await shotPage.locator('.shot-icon-btn[aria-label="Undo"]').isDisabled(),
        "clear annotations empties the overlay",
      );
      await shotPage.keyboard.press("Escape");
      await shotPage.waitForTimeout(100);
      check(shotErrors.length === 0, `screenshot overlay has no page errors (${shotErrors.join("; ")})`);
      await shot("09-screenshot-overlay");
    } finally {
      await shotPage.close().catch(() => {});
    }

    /* --------------------------- persistence -------------------------- */
    console.log("\n[persistence]");
    await page.fill(".search-input", "signature");
    await page.waitForTimeout(250);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector(".search-input");
    await page.fill(".search-input", "signature");
    await page.waitForTimeout(350);
    check(
      (await page.locator(".result-title").allTextContents()).includes("Signature"),
      "snippets persist across reloads",
    );

    check(pageErrors.length === 0, `no page errors (${pageErrors.join("; ")})`);
    check(consoleErrors.length === 0, `no console errors (${consoleErrors.join("; ")})`);
  } finally {
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

main()
  .then(() => {
    console.log(`\nUI smoke: ${passes.length} passed, ${failures.length} failed`);
    if (failures.length > 0) process.exit(1);
  })
  .catch((err) => {
    console.error("UI smoke crashed:", err);
    process.exit(1);
  });
