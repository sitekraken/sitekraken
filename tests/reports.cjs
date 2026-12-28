const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(7000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 800 });
      await p.goto("http://127.0.0.1:18140/");
      await p.waitForSelector(".chart");
      const pick = async (label, id = "report-view") => {
        await p.click("#" + id + " + .picker");
        await p.getByRole("option", { name: label, exact: true }).click();
      };
      await pick("Last 7 days", "days");
      await p.waitForFunction(
        () => document.querySelectorAll(".chart rect").length === 7,
      );
      for (const [title, selector] of [
        ["Feedback", ".response"],
        ["Consent", ".decision"],
        ["Accessibility", "table"],
        ["Journeys", "details"],
        ["Traffic history", ".month-row"],
        ["Overview", ".chart"],
      ]) {
        await pick(title);
        await p.waitForSelector(selector);
        assert.equal(await p.innerText(".view-title .picker"), title);
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
        if (title === "Traffic history") {
          await p.locator("details summary").first().click();
          await p.locator("details[open] > .month-row").first().waitFor();
        }
      }
      assert.equal(await p.innerText("#days + .picker"), "Last 7 days");
      await p.goBack();
      await p.waitForSelector(".month-row");
      await p.reload();
      await p.waitForSelector(".month-row");
      console.log(width, "report navigation passed");
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
