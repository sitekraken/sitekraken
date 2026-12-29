const { chromium } = require("playwright");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
(async () => {
  const base = process.argv.includes("--standalone")
    ? "http://127.0.0.1:18143"
    : "http://127.0.0.1:18140";
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => console.log(e.message));
    const saves = [];
    p.on("request", (r) => {
      if (r.url().endsWith("/api/sites/new")) saves.push(r.postDataJSON());
    });
    await p.goto(base);
    const pageStart = await p.evaluate(() => performance.timeOrigin);
    const setup = (
      await (await p.request.get(base + "/api/registration")).json()
    ).setup;
    const password = process.env.TEST_OWNER_PASSWORD;
    assert.ok(password, "Set TEST_OWNER_PASSWORD for the isolated test owner");
    if (setup) {
      await p.getByRole("heading", { name: "Create owner account" }).waitFor();
      await p.fill("[name=registration_key]", process.env.REGISTRATION_KEY);
    } else await p.getByRole("heading", { name: "Sign in" }).waitFor();
    await p.fill("[name=email]", "no-domain");
    await p.fill("[name=password]", "short");
    await p.click(".auth-card form button.black");
    assert.equal(await p.locator(".field-error:visible").count(), 2);
    await p.fill("[name=email]", "owner@example.org");
    await p.fill("[name=password]", password);
    await p.click(".auth-card form button.black");
    if (setup) {
      await p.waitForURL(base + "/admin?site=new");
      await p.waitForSelector(".wizard #general");
      assert.equal(saves.length, 0);
      console.log("Owner signup opened the website wizard automatically");
    } else {
      await p.waitForSelector("#create, #sites + .picker");
      if (await p.locator("#create").count()) await p.click("#create");
      else {
        await p.click("#sites + .picker");
        await p.getByRole("option", { name: "+ Add website" }).click();
      }
    }
    for (const skip of [true, false]) {
      if (!skip) {
        await p.setViewportSize({ width: 390, height: 780 });
        await p.click("#sites + .picker");
        await p.getByRole("option", { name: "+ Add website" }).click();
      }
      const next = () => p.click(".savebar .black");
      await p.fill("[name=name]", "   ");
      await next();
      assert.equal(
        await p.innerText(".field-error:visible"),
        "Enter a website name.",
      );
      await p.fill("[name=name]", skip ? "Minimal" : "Custom");
      await p.fill("[name=origins]", "https://example.org/path");
      await next();
      assert(await p.isVisible("#general"));
      assert.match(await p.innerText(".field-error:visible"), /Origin 1/);
      await p.fill("[name=origins]", "https://example.org/");
      await next();
      await p.waitForSelector("#privacy");
      if (skip) await p.click("#skip");
      else {
        await p.click("[name=cookies]");
        await p.click("[name=banner]");
        await p.fill("[name=banner_title]", "Cookie settings");
        await next();
        await p.click("[name=feedback]");
        await p.fill("[name=prompt]", "Your thoughts?");
        await next();
        await p.click("#back");
        assert.equal(await p.inputValue("[name=prompt]"), "Your thoughts?");
        await next();
      }
      await p.waitForSelector("#review");
      assert.equal(saves.length, skip ? 0 : 1);
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        skip ? 1280 : 390,
      );
      await next();
      await p.waitForSelector("#copy");
      assert.equal(await p.evaluate(() => performance.timeOrigin), pageStart);
      assert.equal(await p.innerText(".toast"), "Website created");
      assert.match(
        await p.innerText("#content pre"),
        /data-site="[a-f0-9]{20}"/,
      );
      const config = saves.at(-1);
      assert.deepEqual(config.origins, ["https://example.org"]);
      assert.equal(config.feedback, !skip);
      assert.equal(config.cookies, !skip);
      assert.equal(config.rating_scale, 5);
      await p.click("#close");
      await p.waitForSelector('#reports[aria-busy="false"] svg.chart');
      assert.equal(await p.locator(".metric b").nth(1).innerText(), "—");
      await p
        .getByRole("button", { name: "About Bounce rate", exact: true })
        .waitFor();
      assert.doesNotMatch(await p.innerText(".legend"), /Cookie visitors/);
      console.log(
        skip ? "Quick setup verified" : "Custom mobile setup verified",
      );
    }
    await p.getByRole("button", { name: "Menu", exact: true }).click();
    await p.click("#settings");
    await p.fill("[name=name]", "Updated website");
    await p.route(
      "**/api/sites/*",
      (route) =>
        route.fulfill({
          status: 429,
          headers: { "Retry-After": "15" },
          json: {},
        }),
      { times: 1 },
    );
    await p.click(".savebar .black");
    await p.getByText(/try again in 15 seconds/).waitFor();
    assert.equal(await p.inputValue("[name=name]"), "Updated website");
    await p.click(".savebar .black");
    await p.getByText("Changes saved").waitFor();
    assert.equal(await p.innerText("#status"), "");
    await p.reload();
    assert.equal(await p.inputValue("[name=name]"), "Updated website");
    console.log("Rejected save, retry and persistence verified");
    assert.equal(
      await p.locator("#server,[name=public_registration]").count(),
      0,
    );
    const guest = await browser.newPage();
    guest.setDefaultTimeout(6000);
    await guest.goto(base);
    await guest.waitForSelector(".auth-card form");
    assert.equal(
      await guest
        .locator(".chart,#reports,header,dialog[open],#register,#switchAuth")
        .count(),
      0,
    );
    const email = randomUUID() + "@example.org";
    await p.click('nav a[href="#team"]');
    await p.fill("#team input[type=email]", email);
    await p.click("#team button.black");
    await p.waitForSelector("#copyInvite");
    const code = new URL(await p.innerText("#content pre")).hash.slice(
      "#invite=".length,
    );
    await guest.goto(base + "/?join=1#invite=" + code);
    await guest.fill("[name=email]", email);
    await guest.fill("[name=password]", randomUUID());
    await guest.click(".auth-card form button.black");
    await guest.getByRole("button", { name: "Account menu" }).waitFor();
    assert.equal(new URL(guest.url()).hash, "");
    assert.equal(
      await guest.locator("#server,#create,#team,#settings").count(),
      0,
    );
    await guest.reload();
    const guestStart = await guest.evaluate(() => performance.timeOrigin);
    await guest.getByRole("button", { name: "Account menu" }).click();
    await guest.click("#auth");
    await guest.getByRole("heading", { name: "Sign in" }).waitFor();
    assert.equal(await guest.locator("#reports").count(), 0);
    assert.equal(await guest.evaluate(() => performance.timeOrigin), guestStart);
    console.log(
      "Team invitations, login-only mode and invitation signup verified",
    );
  } finally {
    await browser.close();
  }
})();
