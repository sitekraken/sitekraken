// Run from the repository root with Playwright and Chrome installed.
// Default mode serves local JS and intercepts events. --integration uses skbench.
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const http = require("node:http");
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
const integration = process.argv.includes("--integration");
const base = "http://127.0.0.1:18140";
const credentials = {
  email: "owner@example.org",
  password: process.env.TEST_OWNER_PASSWORD,
};
let token, origin;
async function api(path, method = "GET", body) {
  const response = await fetch(base + "/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  assert.ok(response.ok, path + " " + response.status);
  return response.json();
}
const server = http.createServer((req, res) => {
  const id = req.url.slice(1).split("?")[0];
  res.setHeader("Content-Type", "text/html");
  if (id === "finished") return res.end("Finished");
  res.end(`<!doctype html><meta charset="utf-8">
 <script defer src="${base}/tracker.js" data-site="${id}"></script>
 <button data-sk-label="Buy"><span>Checkout</span></button>
 <a id="docs" href="/docs?api_key=secret#private"><span>Docs</span></a>
 <a data-stay href="/summer"><span>Voir l’été →</span><span hidden>secret</span></a>
 <button><span>Open</span>   <span>details</span></button>
 <button>person@example.org</button>
 <div data-sk-ignore><button id="ignored">Ignore</button></div>
 <div role="link" data-sk-url="https://user:secret@example.org/go?key=secret#private" data-sk-label="Start">Start</div>
 <button id="fake">Fake</button>
 <input type="button" id="submit" value="secret">
 <a data-sk-label="Next" href="/finished?token=secret">Continue</a>
 <script>document.addEventListener("click",e=>{if(e.target.closest("#docs,[data-stay]"))e.preventDefault()})</script>`);
});
async function run(browser, mode) {
  const grouped = !integration && mode === "aggregate";
  const config = {
    ...(grouped
      ? {
          global_widget_button: true,
          feedback: true,
          accessibility: true,
          label: "Feedback",
          prompt: "Share feedback",
          brand: "Widget Lab",
          brand_url: "https://example.org/feedback",
          accessibility_brand: "Widget Lab",
          accessibility_brand_url: "https://example.org/accessibility",
          side: "right",
          accessibility_color: "#182641",
          feedback_color: "#182641",
        }
      : {}),
    alert: mode === "aggregate" || mode === "journey",
    alert_side: mode === "journey" ? "top" : "bottom",
    alert_type: mode === "journey" ? "info" : "warning",
    alert_info_color: "#18365c",
    alert_warning_color: "#713b0d",
    alert_text: "Scheduled maintenance on Friday",
    name: "Clicks " + mode,
    origins: [origin],
    cookies: mode !== "journey",
    banner: mode !== "journey",
    clicks: mode !== "off",
    journeys: mode === "journey",
  };
  const id = integration ? (await api("sites/new", "PUT", config)).id : mode;
  const page = await browser.newPage();
  const clicks = [];
  const collected = [];
  page.setDefaultTimeout(6000);
  await page.route(base + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === "POST") {
      const events = [JSON.parse(req.postData())].flat();
      collected.push(...events);
      clicks.push(...events.filter((e) => ["link", "button"].includes(e.kind)));
    }
    if (integration) return route.continue();
    const headers = { "Access-Control-Allow-Origin": origin };
    if (path.endsWith("/global_widget.png"))
      return route.fulfill({
        headers,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvXcAAAAASUVORK5CYII=",
          "base64",
        ),
      });
    if (path.startsWith("/collect/"))
      return route.fulfill({
        headers,
        json: req.method() === "POST" ? {} : config,
      });
    if (
      ![
        "/tracker.js",
        "/widgets.js",
        "/journeys.js",
        "/banner.js",
        "/modal.js",
        "/alert-icon.svg",
        "/alert-info.svg",
        "/alert-warning.svg",
        "/cookie-icon.svg",
        "/toolbox.svg",
      ].includes(path)
    )
      return route.abort();
    return route.fulfill({
      headers,
      contentType: path.endsWith(".svg")
        ? "image/svg+xml"
        : "application/javascript",
      body: readFileSync("app/static" + path),
    });
  });
  await page.goto(origin + "/" + id + "?token=secret");
  if (config.alert) {
    const announcement = page.getByRole("complementary", {
      name: "Announcement",
    });
    await announcement.waitFor();
    assert.equal(await announcement.innerText(), config.alert_text);
    await announcement
      .locator('img[src$="/alert-' + config.alert_type + '.svg"]')
      .waitFor();
    assert.equal(
      await announcement.evaluate((el) => getComputedStyle(el).backgroundColor),
      mode === "journey" ? "rgb(24, 54, 92)" : "rgb(113, 59, 13)",
    );
    const { x, y, width, height } = await announcement.boundingBox();
    assert.equal(
      await announcement
        .locator("p")
        .evaluate((el) => getComputedStyle(el).textAlign),
      "left",
    );
    if (mode === "journey") {
      const body = await page.locator("body").boundingBox();
      assert.equal(y, body.y);
      assert.equal(width, body.width);
      const firstControl = await page
        .getByRole("button", { name: "Checkout", exact: true })
        .boundingBox();
      assert.ok(firstControl.y >= y + height);
    } else {
      assert.equal(x, 0);
      assert.equal(width, page.viewportSize().width);
      await page.waitForFunction((height) => {
        const alert = document
          .querySelector("[data-sk-controls]")
          .shadowRoot.querySelector(".site-alert");
        return alert.getBoundingClientRect().bottom < height;
      }, page.viewportSize().height);
    }
  }
  const preferences = page.getByRole("button", {
    name: "Cookie settings",
    exact: true,
  });
  const launcher = page.getByRole("button", {
    name: /^(Website tools|Visit options)$/,
  });
  if (grouped) {
    await launcher.waitFor();
    await launcher.locator('img[src$="/toolbox.svg"]').waitFor();
    assert.equal((await launcher.innerText()).trim(), "");
    await launcher.click();
    assert.equal(await preferences.isVisible(), false);
    for (const name of ["Feedback", "Accessibility"]) {
      await page.getByRole("button", { name, exact: true }).press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const edges = await dialog.evaluate((el) => {
        const header = el.querySelector("header");
        return {
          dialog: el.getBoundingClientRect().toJSON(),
          header: header.getBoundingClientRect().toJSON(),
          shellColor: getComputedStyle(el).backgroundColor,
          headerColor: getComputedStyle(header).backgroundColor,
          radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
          focusInset: parseFloat(
            getComputedStyle(header.querySelector(".close")).outlineOffset,
          ),
        };
      });
      assert.equal(edges.dialog.top, edges.header.top);
      assert.equal(edges.dialog.width, edges.header.width);
      assert.equal(edges.shellColor, edges.headerColor);
      assert.ok(edges.radius > 0);
      assert.ok(edges.focusInset < 0);
      const brand = dialog
        .locator("footer")
        .getByRole("link", { name: "Widget Lab" });
      assert.equal(
        await brand.getAttribute("href"),
        "https://example.org/" + name.toLowerCase(),
      );
      assert.equal(await brand.getAttribute("rel"), "noopener noreferrer");
      if (name === "Feedback") {
        const viewport = page.viewportSize();
        await page.setViewportSize({ width: 390, height: 330 });
        assert.ok(
          await dialog.evaluate((el) => {
            const body = el.querySelector("main");
            const header = el.querySelector("header");
            const footer = el.querySelector("footer");
            const headerTop = header.getBoundingClientRect().top;
            const footerTop = footer.getBoundingClientRect().top;
            body.scrollTop = body.scrollHeight;
            return (
              body.scrollTop > 0 &&
              el.scrollTop === 0 &&
              headerTop === header.getBoundingClientRect().top &&
              footerTop === footer.getBoundingClientRect().top
            );
          }),
        );
        await page.setViewportSize(viewport);
        await dialog
          .getByRole("textbox", { name: "Your feedback" })
          .fill("Useful page");
        await dialog
          .locator("footer")
          .getByRole("button", { name: "Send feedback" })
          .click();
        await dialog.getByText("Thank you for your feedback!").waitFor();
        assert.deepEqual(collected, [
          {
            kind: "feedback",
            message: "Useful page",
            path: "/" + id,
            rating: 0,
            rating_min: 1,
            rating_scale: 5,
          },
        ]);
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      assert.equal(await launcher.getAttribute("aria-expanded"), "false");
      await launcher.click();
    }
    await launcher.press("Escape");
  }
  const openPreferences = async () => {
    if (grouped) await launcher.click();
    await preferences.locator('img[src$="/cookie-icon.svg"]').waitFor();
    assert.equal((await preferences.innerText()).trim(), "");
    await preferences.click();
  };
  const press = (label) => page.getByText(label, { exact: true }).click();
  if (mode === "journey") {
    await page.waitForFunction(() =>
      Object.keys(sessionStorage).some((k) => k.endsWith("_journey")),
    );
    assert.equal(await page.getByText("Decline", { exact: true }).count(), 0);
  } else {
    await page.getByText("Decline", { exact: true }).waitFor();
    await press("Checkout");
    assert.equal((await page.context().cookies()).length, 0);
    assert.equal(await preferences.isVisible(), false);
    await press(mode === "decline" ? "Decline" : "Accept cookies");
    if (grouped) {
      config.global_widget_label = "Visit options";
      config.global_widget_icon = true;
      config.global_widget_color = "#efe6d5";
    }
    await page.reload();
    if (grouped) {
      const custom = page.getByRole("button", {
        name: "Visit options",
        exact: true,
      });
      await custom.waitFor();
      assert.equal(await custom.innerText(), "Visit options");
      assert.equal(
        await custom.evaluate((el) => getComputedStyle(el).backgroundColor),
        "rgb(239, 230, 213)",
      );
      await page.waitForFunction(() => {
        const image = document
          .querySelector("[data-sk-controls]")
          .shadowRoot.querySelector(".tools-launcher img");
        return (
          image.src.endsWith("/global_widget.png") && image.naturalWidth > 0
        );
      });
    }
    await openPreferences();
    await press(mode === "decline" ? "Accept cookies" : "Decline");
    assert.equal(
      (await page.context().cookies()).length,
      mode === "decline" ? 2 : 1,
    );
    await openPreferences();
    await press(mode === "decline" ? "Decline" : "Accept cookies");
  }
  await press("Checkout");
  await press("Docs");
  await press("Voir l’été →");
  await page.getByRole("button", { name: "Open details", exact: true }).click();
  await press("person@example.org");
  await press("Start");
  await page.click("#submit");
  await press("Ignore");
  await page.evaluate(() => {
    document.querySelector("#fake").click();
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div data-sk-click="button" data-sk-url="/pay" data-sk-label="Pay">Pay</div>',
    );
  });
  await press("Pay");
  await press("Continue");
  await page.waitForURL("**/finished?token=secret");
  await wait(650);
  const eligible = mode === "journey" || mode === "aggregate";
  assert.equal(clicks.length, eligible ? 9 : 0, mode + " click count");
  if (eligible) {
    assert.deepEqual(
      clicks.map((c) => [c.kind, c.target, c.destination]),
      [
        ["button", "Buy", ""],
        ["link", "docs", origin + "/docs"],
        ["link", "Voir l’été →", origin + "/summer"],
        ["button", "Open details", ""],
        ["button", "Unlabeled", ""],
        ["link", "Start", "https://example.org/go"],
        ["button", "submit", ""],
        ["button", "Pay", origin + "/pay"],
        ["link", "Next", origin + "/finished"],
      ],
    );
    assert.ok(
      clicks.every((c) => !!c.journey === (mode === "journey") && !c.visitor),
    );
    assert.ok(
      !/secret|private|api_key|person@example\.org/.test(
        JSON.stringify(clicks),
      ),
    );
  }
  await page.close();
  console.log(mode, clicks.length, "clicks");
  return { id, clicks };
}
async function main() {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if (integration) {
      assert.equal(
        execFileSync(
          "docker",
          [
            "compose",
            "-p",
            process.env.TEST_PROJECT || "skbench",
            "port",
            "gateway",
            "8080",
          ],
          { encoding: "utf8" },
        ).trim(),
        "127.0.0.1:18140",
      );
      token = (await api("session", "POST", credentials)).token;
    }
    const runs = [];
    for (const mode of ["aggregate", "journey", "off", "decline"])
      runs.push(await run(browser, mode));
    if (integration) {
      await wait(2000);
      for (const { id, clicks } of runs) {
        const report = await api("report/" + id);
        assert.equal(report.clicks.length, clicks.length);
        for (const event of clicks)
          assert.ok(
            report.clicks.some(
              (r) =>
                r.target === event.target &&
                r.destination === event.destination &&
                r.hits === 1 &&
                r.kind === event.kind,
            ),
          );
      }
      const dashboard = await browser.newPage();
      dashboard.setDefaultTimeout(5000);
      await dashboard.goto(base + "?site=" + runs[0].id);
      await dashboard.fill("[name=email]", credentials.email);
      await dashboard.fill("[name=password]", credentials.password);
      await dashboard.click(".auth-card form button.black");
      await dashboard
        .getByRole("button", { name: "Account menu", exact: true })
        .waitFor();
      await dashboard
        .locator(".clicks")
        .getByText("https://example.org/go", { exact: true })
        .first()
        .waitFor();
      assert.ok(
        (await dashboard.locator(".clicks").innerText()).includes(
          "https://example.org/go",
        ),
      );
      console.log("Dashboard and materialized click totals verified");
      await dashboard.click("#settings");
      const switches = dashboard.getByRole("switch");
      await switches.first().waitFor();
      assert.equal(await switches.count(), 10);
      const access = dashboard.locator('[name="accessibility"]');
      const initial = await access.isChecked();
      await access.press("Space");
      assert.equal(await access.isChecked(), !initial);
      await dashboard.check("[name=feedback]");
      await dashboard.fill("[name=rating_low]", "Hard");
      await dashboard.fill("[name=rating_high]", "Easy");
      await dashboard.fill("[name=rating_min]", "3");
      await dashboard.fill("[name=rating_scale]", "10");
      await dashboard.click("[name=rating_style] + .picker");
      await dashboard
        .getByRole("option", { name: "Stars", exact: true })
        .click();
      const custom = {
        banner_title: "Your privacy",
        banner_message: "Your choice. <b>Plain text</b>",
        banner_allow: "Accept",
        banner_decline: "No thanks",
      };
      for (const [key, text] of Object.entries(custom)) {
        await dashboard.fill("[name=" + key + "]", text);
        assert.ok(
          (await dashboard.locator(".banner-preview").innerText()).includes(
            text,
          ),
        );
      }
      await dashboard.click(".savebar button");
      await dashboard.getByText("Changes saved").waitFor();
      await dashboard.reload();
      await switches.first().waitFor();
      assert.equal(await access.isChecked(), !initial);
      assert.equal(
        await dashboard.inputValue("[name=banner_title]"),
        custom.banner_title,
      );
      const user = await browser.newPage({
        viewport: { width: 390, height: 780 },
      });
      user.setDefaultTimeout(5000);
      await user.goto(origin + "/" + runs[0].id);
      await user.getByText(custom.banner_message, { exact: true }).waitFor();
      assert.equal((await user.context().cookies()).length, 0);
      await user.getByText(custom.banner_decline, { exact: true }).click();
      assert.equal((await user.context().cookies()).length, 1);
      await user.evaluate(() =>
        window.dispatchEvent(new Event("sitekraken:consent")),
      );
      await user.getByText(custom.banner_allow, { exact: true }).click();
      assert.equal((await user.context().cookies()).length, 2);
      await user.click(".tab");
      await user.getByText("3 · Hard", { exact: true }).waitFor();
      await user.getByText("10 · Easy", { exact: true }).waitFor();
      const stars = user.locator(".rating:has(svg)");
      assert.equal(await stars.count(), 8);
      assert.equal(await stars.evaluateAll(
        (buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size,
      ), 1);
      await user.click('[aria-label="10 out of 10"]');
      await user.fill("textarea", "A rated response");
      await user.click("form .primary");
      await user.getByText("Thank you for your feedback!").waitFor();
      await dashboard.uncheck("[name=rating_enabled]");
      assert.equal(await dashboard.isVisible(".rating-options"), false);
      await dashboard.click("#defaultBanner");
      await dashboard.click(".savebar button");
      await dashboard.getByText("Changes saved").waitFor();
      assert.equal((await api("sites"))[runs[0].id].banner_message, "");
      await user.reload();
      await user.click(".tab");
      assert.equal(await user.locator(".ratings,.rating-range").count(), 0);
      await user.fill("textarea", "A text-only response");
      await user.click("form .primary");
      await user.getByText("Thank you for your feedback!").waitFor();
      await wait(2100);
      const report = await api("report/" + runs[0].id + "?days=7");
      const rated = report.feedback.find((r) => r.message === "A rated response");
      assert.equal(rated.rating, 10);
      assert.equal(rated.rating_min, 3);
      assert.equal(rated.rating_scale, 10);
      assert.equal(
        report.feedback.find((r) => r.message === "A text-only response")
          .rating,
        0,
      );
      console.log("Rating labels, rated and text-only submissions verified");
      console.log(
        "Cookie banner preview, saved plain text, both choices and reset verified",
      );
    }
  } finally {
    await browser.close();
  }
}
main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => server.close());
