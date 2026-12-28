const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

async function check(browser, mode) {
  const page = await browser.newPage();
  const signals = [];
  const consent = ["allow", "decline"].includes(mode);
  await page.route("https://site.test/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/collect/")) {
      if (request.method() === "POST")
        signals.push(
          ...[request.postDataJSON()]
            .flat()
            .filter((e) => ["visit", "engaged"].includes(e.kind)),
        );
      return route.fulfill({ json: { cookies: consent, banner: consent } });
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
  if (consent)
    await page
      .getByText(mode === "allow" ? "Accept cookies" : "Decline", {
        exact: true,
      })
      .click();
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
  if (!consent) assert.equal((await page.context().cookies()).length, 0);
  await page.close();
  console.log(mode, "passed");
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await Promise.all(
      ["time", "scroll", "path", "click", "blocked", "allow", "decline"].map(
        (mode) => check(browser, mode),
      ),
    );
  } finally {
    await browser.close();
  }
})();
