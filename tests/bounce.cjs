const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

async function check(browser, mode) {
  const page = await browser.newPage();
  const signals = [];
  const events = [];
  const consent = ["allow", "decline", "cookieless"].includes(mode);
  const cookies = consent && mode !== "cookieless";
  await page.route("https://site.test/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/collect/")) {
      if (request.method() === "POST") {
        const batch = [request.postDataJSON()].flat();
        events.push(...batch);
        signals.push(
          ...batch.filter((event) => ["visit", "engaged"].includes(event.kind)),
        );
        return route.fulfill({ status: 202, body: "" });
      }
      return route.fulfill({
        json: { cookies, banner: consent, journeys: consent },
      });
    }
    if (path.endsWith(".js"))
      return route.fulfill({
        body: readFileSync("app/static" + path),
        contentType: "application/javascript",
      });
    return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><body style="height:300vh"><button>Buy</button><script src="/tracker.js" data-site="testing"></script>',
    });
  });
  if (mode === "blocked")
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw Error();
        },
      }),
    );
  await page.goto("https://site.test/");
  await page.waitForTimeout(700);
  if (consent || mode === "blocked") assert.deepEqual(signals, []);
  if (consent) {
    assert.equal(events.length, 0);
    assert.equal((await page.context().cookies()).length, 0);
    await page
      .getByText(
        mode === "decline"
          ? "Decline"
          : cookies
            ? "Accept cookies"
            : "Allow analytics",
        { exact: true },
      )
      .click();
  }
  if (mode === "time") await page.waitForTimeout(10200);
  else if (mode === "scroll")
    await page.evaluate(() => scrollTo(0, innerHeight * 1.5));
  else if (mode === "path") {
    await page.reload();
    await page.waitForTimeout(650);
    assert.deepEqual(
      signals.map((e) => e.kind),
      ["visit"],
    );
    await page.evaluate(() => {
      history.pushState({}, "", "/next");
      dispatchEvent(new Event("sitekraken:view"));
    });
  } else await page.getByText("Buy").dblclick();
  await page.waitForTimeout(700);
  if (mode === "blocked" || mode === "decline") assert.deepEqual(signals, []);
  else {
    assert.deepEqual(
      signals.map((e) => e.kind),
      ["visit", "engaged"],
      mode,
    );
    assert.equal(signals[0].tab, signals[1].tab);
  }
  if (mode === "decline") assert.equal(events.length, 0);
  if (consent && mode !== "decline") {
    assert.ok(
      events.some((e) => e.kind === "view") &&
        events.some((e) => e.kind === "pulse") &&
        events.some((e) => e.kind === "page"),
    );
    assert.ok(events.every((e) => e.consented === true));
    assert.equal((await page.context().cookies()).length, cookies ? 2 : 1);
    const before = events.length;
    await page.evaluate(() => {
      dispatchEvent(new Event("sitekraken:view"));
      dispatchEvent(new Event("sitekraken:consent"));
      const root = document.querySelector("[data-sk-controls]").shadowRoot;
      root.querySelector("#sk-cookie-banner button").click();
      dispatchEvent(new Event("sitekraken:view"));
    });
    await page.getByText("Buy", { exact: true }).click();
    await page.reload();
    await page.waitForTimeout(700);
    assert.equal(events.length, before);
    assert.equal((await page.context().cookies()).length, 1);
  }
  if (!consent) assert.equal((await page.context().cookies()).length, 0);
  await page.close();
  console.log(mode, "passed");
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await Promise.all(
      [
        "time",
        "scroll",
        "path",
        "click",
        "blocked",
        "allow",
        "decline",
        "cookieless",
      ].map((mode) => check(browser, mode)),
    );
  } finally {
    await browser.close();
  }
})();
