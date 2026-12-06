"use strict";

// Render only the shipped markup/CSS and device-local header controls in a
// fresh headless context. Every page request is blocked. No actual workspace,
// engine, personal profile, credentials, microphone, or PiP window is used.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, ".."), read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const html = read("app/index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<link\b[^>]*>/gi, "");
const cases = [["desktop", 1365, 900, false], ["phone", 390, 844, false], ["small-phone", 320, 640, false], ["small-rtl", 320, 640, true]];

(async () => {
  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe", headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--disable-component-update", "--no-first-run"]
  });
  try {
    for (const [label, width, height, rtl] of cases) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", hasTouch: width < 680 });
      try {
        const page = await context.newPage(), errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route("**/*", route => route.abort());
        await page.setContent(html);
        for (const file of ["styles.css", "ares.css", "private-access.css", "workspace-layout.css", "workspace-controls.css"]) await page.addStyleTag({ content: read("app/" + file) });
        await page.evaluate(({ rtl, width }) => {
          const store = new Map();
          Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) } });
          document.documentElement.lang = rtl ? "fa" : "en"; document.documentElement.dir = rtl ? "rtl" : "ltr";
          document.documentElement.dataset.theme = "night";
          document.querySelector("#welcomeView").hidden = true;
          document.querySelector("#sessionHeader").hidden = false;
          document.querySelector("#messageScroll").hidden = false;
          document.querySelector("#sessionTitle").textContent = rtl ? "یک عنوان طولانی برای آزمون نمایش وضعیت گفتگو" : "A long synthetic conversation title to exercise responsive clipping";
          document.querySelector("#sessionStatus span").textContent = rtl ? "در حال کار" : "Working";
          document.querySelector("#abortButton").disabled = false;
          document.querySelector("#archivedMessagesButton").hidden = false;
          document.querySelector("#promptInput").value = "An unsent fixture draft";
          if (width > 680) document.querySelector("#appShell").classList.add("left-panel-collapsed", "right-panel-collapsed");
        }, { rtl, width });
        await page.addScriptTag({ content: read("app/workspace-controls.js") });
        assert.equal(await page.locator("#sessionHeaderDetails").isVisible(), true);
        const expanded = await page.locator("#sessionHeader").boundingBox();
        const toggle = page.locator("#sessionHeaderToggle");
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.equal(await page.locator("#sessionHeaderDetails").isVisible(), false);
        const result = await page.evaluate(() => {
          const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
          return { header: box("sessionHeader"), title: box("sessionTitle"), status: box("sessionStatus"), access: box("sessionAccessButton"), stop: box("abortButton"), toggle: box("sessionHeaderToggle"), message: box("messageScroll"), viewport: innerWidth, pageWidth: document.documentElement.scrollWidth };
        });
        const { header, title, status, access, stop, toggle: restore, message } = result;
        const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const inside = item => item.width > 0 && item.height > 0 && item.left >= header.left - 1 && item.right <= header.right + 1 && item.top >= header.top - 1 && item.bottom <= header.bottom + 1;
        const retained = [title, status, access, stop, restore];
        for (const [i, item] of retained.entries()) {
          assert.ok(inside(item), `${label}: retained item stays inside header ${JSON.stringify(result)}`);
          assert.ok(!retained.slice(i + 1).some(other => overlaps(item, other)), `${label}: retained controls do not overlap ${JSON.stringify(result)}`);
        }
        assert.ok(header.height <= expanded.height, `${label}: compact header does not take more space than expanded`);
        assert.ok(message.top >= header.bottom - 1, `${label}: messages remain below header`);
        assert.ok(result.pageWidth <= result.viewport + 1, `${label}: page has no horizontal overflow`);
        assert.equal(await page.locator("#abortButton").isEnabled(), true);
        assert.equal(await page.evaluate(() => localStorage.getItem("seneschal-chat-header-collapsed.v1")), "1");
        await toggle.focus(); await page.keyboard.press("Enter");
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        assert.equal(await page.locator("#sessionHeaderDetails").isVisible(), true);
        assert.equal(await page.locator("#promptInput").inputValue(), "An unsent fixture draft");
        assert.equal(await page.evaluate(() => localStorage.getItem("seneschal-chat-header-collapsed.v1")), "0");
        assert.deepEqual(errors, [], `${label}: no browser errors`);
        console.log(`PASS ${label}: compact geometry, retained controls, keyboard restoration, storage and draft`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
