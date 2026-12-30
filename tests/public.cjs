const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const origin = "http://127.0.0.1:18982";
const prefix = process.env.PUBLIC_PREFIX || "";
const base = origin + prefix;
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const server = spawn("python3", [
    "-m",
    "http.server",
    "18982",
    "--bind",
    "127.0.0.1",
    "--directory",
    process.env.PUBLIC_ROOT || "public-site",
  ]);
  server.stderr.resume();
  try {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const p = await browser.newPage();
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (
        r.status() >= 400 ||
        !r.url().startsWith(base + "/") ||
        r.url().includes("/api/")
      )
        errors.push(r.url());
    });
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 800 });
      for (const url of ["/", "/docs/", "/demo/"]) {
        await p.goto(base + url);
        if (url === "/docs/") {
          assert.equal(await p.locator("#glossary h3").count(), 25);
          const active = async (id) => {
            await p
              .locator('aside a[aria-current="location"][href="#' + id + '"]')
              .waitFor();
            assert.equal(await p.locator("aside [aria-current]").count(), 1);
          };
          await active("start");
          await p.click('aside a[href="#privacy"]');
          await active("privacy");
          await p.click('aside a[href="#hosting"]');
          await active("hosting");
          await p.goBack();
          await active("privacy");
          await p.evaluate(() =>
            document.getElementById("bounce-rate").scrollIntoView(),
          );
          await active("reports");
          await p.evaluate(() =>
            window.scrollTo(0, document.body.scrollHeight),
          );
          await active("help");
          await p.evaluate(() => window.scrollTo(0, 0));
          await active("start");
        } else await p.waitForSelector(".chart");
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth),
          width,
          url + " overflow",
        );
        assert.equal(await p.getByText(/^(sign in|register)$/i).count(), 0);
        assert.equal(
          await p
            .locator("header")
            .getByRole("link", { name: /^(Features|Self-hosting)$/ })
            .count(),
          0,
        );
        assert.ok(
          await p.evaluate(async () => {
            const family = "Google Sans";
            const loaded = await document.fonts.load(
              '400 16px "' + family + '"',
            );
            const usesFont = (el) =>
              getComputedStyle(el)
                .fontFamily.split(",")[0]
                .replaceAll('"', "") === family;
            return loaded.length > 0 && usesFont(document.body);
          }),
          url + " typography",
        );
        const logo = p.locator("header").getByRole("link", { name: "SiteKraken home" });
        assert.match(await logo.locator("img").getAttribute("src"), /\/kraken-roundel\.svg$/);
        assert.equal((await logo.innerText()).trim(), "");
        if (url === "/") {
          assert.equal(await p.locator(".hero img").count(), 1);
          assert.match(await p.locator(".hero img").getAttribute("src"), /\/logos\/kraken\.svg$/);
        }
        if (width === 390 && url !== "/") {
          const menu = p.getByRole("button", {
            name: "Open menu",
            exact: true,
          });
          const drawer = p.getByRole("dialog", { name: "Site navigation" });
          assert.equal((await menu.innerText()).trim(), "");
          assert.equal(await p.locator("header [data-mobile-nav]").count(), 0);
          await menu.click();
          assert.equal(await menu.getAttribute("aria-expanded"), "true");
          const docsLink = drawer.getByRole("link", {
            name: "Docs",
            exact: true,
          });
          await docsLink.waitFor();
          assert.ok(
            await docsLink.evaluate((link) =>
              !link.querySelector("svg") && getComputedStyle(link).borderRightWidth === "0px"
            ),
          );
          await drawer
            .getByRole("link", {
              name: url === "/docs/" ? /Try demo/ : "About SiteKraken",
            })
            .waitFor();
          const themeToggle = drawer.getByRole("button", { name: "Switch to dark mode" });
          assert.ok(await themeToggle.evaluate((toggle) => {
            const heading = toggle.closest(".mobile-nav-heading");
            const close = heading?.querySelector(".mobile-nav-close");
            if (!close) return false;
            const left = toggle.getBoundingClientRect();
            const right = close.getBoundingClientRect();
            return left.right < right.left && Math.abs(left.top - right.top) < 1 &&
              getComputedStyle(toggle.querySelector(".theme-label")).display === "none";
          }));
          await themeToggle.click();
          await p.waitForSelector('html[data-theme="dark"]');
          await drawer
            .getByRole("button", { name: "Switch to light mode" })
            .click();
          await p.keyboard.press("Escape");
          await drawer.waitFor({ state: "hidden" });
        }
        if (url === "/") {
          assert.equal(await p.locator(".jump").isVisible(), false);
          const menu = p.getByRole("button", {
            name: "Open menu",
            exact: true,
          });
          const drawer = p.getByRole("dialog", { name: "Site navigation" });
          const changeTheme = async (mode) => {
            if (width === 390) {
              await menu.click();
              await drawer.waitFor();
              assert.equal(
                await drawer
                  .getByRole("link", { name: "Docs", exact: true })
                  .count(),
                1,
              );
              assert.equal(
                await drawer.getByRole("link", { name: /Try demo/ }).count(),
                1,
              );
            }
            await p
              .getByRole("button", { name: `Switch to ${mode} mode` })
              .click();
            if (width === 390) {
              await drawer.getByRole("button", { name: "Close menu" }).click();
              await drawer.waitFor({ state: "hidden" });
            }
          };
          const lightBackground = await p
            .locator("body")
            .evaluate((el) => getComputedStyle(el).backgroundColor);
          await changeTheme("dark");
          await p.waitForSelector('html[data-theme="dark"]');
          assert.notEqual(
            await p
              .locator("body")
              .evaluate((el) => getComputedStyle(el).backgroundColor),
            lightBackground,
          );
          await p.reload();
          await p.waitForSelector('html[data-theme="dark"]');
          if (width === 390) {
            await p.setViewportSize({ width: 320, height: 800 });
            assert.equal(
              await p.evaluate(() => document.documentElement.scrollWidth),
              320,
            );
            await p.setViewportSize({ width, height: 800 });
          }
          await changeTheme("light");
          assert.equal(
            await p
              .locator("body")
              .evaluate((el) => getComputedStyle(el).backgroundColor),
            lightBackground,
          );
          await p.evaluate(() => window.scrollTo(0, 600));
          await p.waitForFunction(() => {
            const header = document.querySelector(".marketing-header");
            return (
              header.hasAttribute("data-hidden") &&
              header.getBoundingClientRect().bottom <= 1
            );
          });
          await p.evaluate(() => window.scrollBy(0, -100));
          await p.waitForFunction(() => {
            const header = document.querySelector(".marketing-header");
            return (
              scrollY > 400 &&
              !header.hasAttribute("data-hidden") &&
              Math.abs(header.getBoundingClientRect().top) < 1
            );
          });
          await p
            .getByRole("heading", { name: "Post a sitewide alert" })
            .waitFor();
          const widgetNav = p.getByRole("navigation", {
            name: "Widget previews",
          });
          for (const name of ["Analytics", "Cookie banner", "Website tools"]) {
            const href = await widgetNav
              .getByRole("link", { name, exact: true })
              .getAttribute("href");
            assert.equal(await p.locator(href + " + .widget-card").count(), 1);
          }
          await p.waitForSelector('.widget-stack[data-stacked="true"]');
          for (const name of ["Feedback", "Website tools"]) {
            const link = widgetNav.getByRole("link", { name, exact: true });
            await link.click();
            await p.waitForFunction((text) => {
              const active = document.querySelector(
                '.widget-pages [aria-current="location"]',
              );
              if (active?.textContent !== text) return false;
              const marker = document.querySelector(active.hash);
              const card = marker.nextElementSibling;
              return (
                Math.abs(
                  card.getBoundingClientRect().top -
                    parseFloat(getComputedStyle(card).top),
                ) < 2
              );
            }, name);
            if (name === "Feedback") {
              await p.evaluate(() => window.scrollBy(0, 120));
              await p.waitForFunction(() => {
                const analytics =
                  document.querySelector(
                    "#widget-analytics",
                  ).nextElementSibling;
                const feedback =
                  document.querySelector("#widget-feedback").nextElementSibling;
                const front = feedback.getBoundingClientRect();
                const back = analytics.getBoundingClientRect();
                return (
                  Math.abs(front.top - back.top - 8) < 2 &&
                  Math.abs(front.height - back.height) < 2 &&
                  feedback.contains(
                    document.elementFromPoint(
                      front.left + front.width / 2,
                      front.top + 30,
                    ),
                  )
                );
              });
            }
          }
          await p.setViewportSize({ width, height: 420 });
          await p.waitForFunction(() => {
            const card = document.querySelector(".widget-card");
            return (
              getComputedStyle(card).position === "sticky" &&
              parseFloat(getComputedStyle(card).top) + card.offsetHeight <=
                innerHeight
            );
          });
          await p.emulateMedia({ reducedMotion: "reduce" });
          await p.waitForFunction(
            () => !document.querySelector(".widget-stack").dataset.stacked,
          );
          await p.setViewportSize({ width, height: 800 });
          await p.emulateMedia({ reducedMotion: "no-preference" });
          assert.equal(await p.locator("#comparison").count(), 0);
          const prompt = (await p.locator("#prompt-text").innerText()).trim();
          for (const [name, host, path] of [
            ["Open in ChatGPT", "chatgpt.com", "/"],
            ["Open in Claude", "claude.ai", "/new"],
          ]) {
            const link = p.getByRole("link", { name, exact: true });
            await p.waitForFunction(
              (hostname) =>
                Array.from(
                  document.querySelectorAll("[data-prompt-link]"),
                ).some(
                  (item) =>
                    item.hostname === hostname && item.search.includes("q="),
                ),
              host,
            );
            const destination = new URL(await link.getAttribute("href"));
            assert.equal(destination.hostname, host);
            assert.equal(destination.pathname, path);
            assert.equal(destination.searchParams.get("q"), prompt);
          }
          await p
            .context()
            .grantPermissions(["clipboard-read", "clipboard-write"]);
          await p
            .getByRole("button", { name: "Copy prompt", exact: true })
            .click();
          assert.equal(
            await p.evaluate(() => navigator.clipboard.readText()),
            prompt,
          );
          assert.equal(
            await p
              .locator("h1,h2")
              .evaluateAll((items) =>
                items.some((el) => el.textContent.trim().endsWith(".")),
              ),
            false,
          );
          assert.ok(
            await p
              .locator(".hero em,.chapter em")
              .evaluateAll((nodes) =>
                nodes.every(
                  (el) =>
                    getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)",
                ),
              ),
          );
          await p.locator("#privacy").evaluate((el) => el.scrollIntoView());
          await p.waitForSelector("#privacy.scroll-reveal");
          await p.emulateMedia({ reducedMotion: "reduce" });
          assert.equal(
            await p
              .locator("#privacy")
              .evaluate((el) => getComputedStyle(el).animationName),
            "none",
          );
          await p.emulateMedia({ reducedMotion: "no-preference" });
          await p.locator(".conversation").scrollIntoViewIfNeeded();
          await p.waitForSelector(".insights.scroll-reveal");
          assert.equal(await p.locator(".conversation.play").count(), 0);
          await p.click('[data-topic="device"]');
          await p.getByText(/Desktop accounted/).waitFor();
          assert.equal(await p.locator("#breakdown div").count(), 3);
          await p.click('[data-days="7"]');
          assert.equal(await p.locator(".chart rect").count(), 7);
          assert.equal(
            await p.innerText("#totals div:nth-child(2) b"),
            "36.8%",
          );
          await p.waitForSelector("#world path");
          await p
            .getByText("Cookie-free by default", { exact: true })
            .waitFor();
          assert.equal(
            await p
              .locator(".panel.mint a, .panel.mint button, .panel.mint input")
              .count(),
            0,
          );
          await widgetNav
            .getByRole("link", { name: "Feedback", exact: true })
            .click();
          await p.click("#rating button:last-child");
          assert.equal(await p.innerText('#rating [aria-pressed="true"]'), "5");
          await p.click("#rating button:first-child");
          assert.equal(await p.innerText('#rating [aria-pressed="true"]'), "1");
          assert.doesNotMatch(
            await p.innerText("main"),
            /You selected|Nothing was sent|This preview/i,
          );
          await widgetNav
            .getByRole("link", { name: "Accessibility", exact: true })
            .click();
          await p.click('[data-mode="large"]');
          await p.waitForSelector(".reader p.large");
          await p.locator(".faq summary").first().click();
          assert.equal(await p.locator(".faq details[open]").count(), 1);
          const routes = await p
            .locator("footer a")
            .evaluateAll((links) => [
              ...new Set(links.map((link) => link.pathname)),
            ]);
          for (const route of routes) {
            assert.ok(route.startsWith(prefix + "/"));
            const path = route.slice(prefix.length);
            if (["/docs/", "/demo/", "/about/", "/license.txt"].includes(path))
              continue;
            await p.goto(base + path);
            assert.equal(await p.locator(".policy h1").count(), 1);
            assert.equal(
              await p.evaluate(() => document.documentElement.scrollWidth),
              width,
              path,
            );
          }
        }
        if (url === "/demo/") {
          const buttons = p.locator(".report-info");
          assert.ok((await buttons.count()) >= 12);
          const aligned = await p
            .locator("#reports .report-info")
            .evaluateAll((items) =>
              items.every((item) => {
                const parent = item.parentElement;
                const box = parent.getBoundingClientRect();
                const icon = item.getBoundingClientRect();
                const css = getComputedStyle(parent);
                return (
                  Math.abs(
                    box.right - parseFloat(css.paddingRight) - icon.right,
                  ) < 1 &&
                  Math.abs(box.top + parseFloat(css.paddingTop) - icon.top) < 1
                );
              }),
            );
          assert.ok(
            aligned,
            "Report info buttons align with the top-right of each heading",
          );
          for (const item of await buttons.all()) {
            await item.click();
            assert.equal(
              await p.innerText("#title"),
              (await item.getAttribute("aria-label")).slice(6),
            );
            await p.keyboard.press("Escape");
          }
          await p.evaluate(() => window.scrollTo(0, 0));
          await p.waitForFunction(() => window.scrollY === 0);
          await p.locator("#days + .picker").click();
          await p
            .getByRole("option", { name: "Last 7 days", exact: true })
            .click();
          await p.waitForFunction(
            () => document.querySelectorAll(".chart rect").length === 7,
          );
          for (const [name, selector, min] of [
            ["Feedback", ".response", 10],
            ["Consent", ".decision b", 2],
            ["Accessibility", "#reports tbody tr", 8],
            ["Journeys", "#reports details", 10],
            ["Traffic history", ".month-row", 24],
            ["Overview", ".clicks tbody tr", 10],
          ]) {
            await p.click("#report-view + .picker");
            await p.getByRole("option", { name, exact: true }).click();
            await p.waitForSelector(selector);
            if (name === "Journeys")
              await p.waitForSelector(".path-flow-scroll svg path", {
                state: "attached",
              });
            assert.ok((await p.locator(selector).count()) >= min, name);
            assert.equal(
              await p.evaluate(() => document.documentElement.scrollWidth),
              width,
              name,
            );
          }
          await p.waitForFunction(
            () => document.querySelectorAll(".chart rect").length === 7,
          );
          await p
            .getByRole("button", { name: "About Bounce rate", exact: true })
            .click();
          await p.locator("#content a").click();
          await p.locator("#bounce-rate:target").waitFor();
        }
        console.log(width, url);
      }
    }
    assert.deepEqual(errors, []);
    const early = await browser.newPage({
      viewport: { width: 390, height: 800 },
    });
    let resumePreview;
    const previewGate = new Promise((resolve) => {
      resumePreview = resolve;
    });
    await early.route("**/about/preview.js", async (route) => {
      await previewGate;
      await route.continue();
    });
    try {
      await early.goto(base + "/", { waitUntil: "commit" });
      await early.waitForFunction(() => {
        const links = document.querySelectorAll("header [data-mobile-nav]");
        const trigger = document.querySelector(".mobile-nav-toggle");
        return (
          links.length === 3 &&
          trigger &&
          getComputedStyle(trigger).display !== "none" &&
          Array.from(links).every(
            (item) => getComputedStyle(item).display === "none",
          )
        );
      });
      assert.equal(await early.locator("#mobile-nav").count(), 0);
    } finally {
      resumePreview();
      await early.close();
    }
  } finally {
    server.kill();
    await browser.close();
  }
})();
