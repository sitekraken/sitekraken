const { chromium } = require("playwright");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const base = "http://127.0.0.1:18140";
    const login = await p.request.post(base + "/api/session", {
      data: {
        email: "owner@example.org",
        password: process.env.TEST_OWNER_PASSWORD,
      },
    });
    const { token } = await login.json();
    const site = await p.request.put(base + "/api/sites/new", {
      headers: { Authorization: "Bearer " + token },
      data: { name: "Test icons", origins: ["https://example.org"] },
    });
    const { id } = await site.json();
    await p.addInitScript((token) => {
      if (sessionStorage.getItem("test-session-seeded")) return;
      sessionStorage.setItem("test-session-seeded", "true");
      sessionStorage.setItem("sk-session", token);
    }, token);
    await p.goto(base + "/settings?site=" + id);
    await p.waitForURL(base + "/admin?site=" + id);
    const active = (key) =>
      p.waitForSelector('nav a[aria-current="location"][href="#' + key + '"]');
    await active("general");
    const nav = p.getByRole("navigation", { name: "Dashboard navigation" });
    assert.deepEqual(
      (await nav.locator(":scope > a, :scope > button").allTextContents()).map(
        (text) => text.trim(),
      ),
      ["Dashboard", "Admin", "Install"],
    );
    await p.getByRole("heading", { name: "Admin", exact: true }).waitFor();
    const sidebar = p.getByRole("navigation", { name: "Admin sections" });
    assert.deepEqual(
      (await sidebar.locator(":scope > a, :scope > h2").allTextContents()).map(
        (text) => text.trim(),
      ),
      [
        "General",
        "MCP",
        "Team",
        "Privacy",
        "Audit log",
        "Widgets",
        "Cookie banner",
        "Accessibility",
        "Feedback",
        "Alert banner",
      ],
    );
    assert.deepEqual(
      await p.locator("#siteForm article").evaluateAll((articles) =>
        articles.map((article) => "#" + article.id),
      ),
      await sidebar.locator("a").evaluateAll((links) =>
        links.map((link) => link.hash),
      ),
    );
    const pageStart = await p.evaluate(() => performance.timeOrigin);
    const admin = nav.getByRole("link", { name: "Admin", exact: true });
    const dashboard = nav.getByRole("link", { name: "Dashboard", exact: true });
    assert.equal(await admin.getAttribute("aria-current"), "page");
    await dashboard.click();
    await p.waitForURL(base + "/?site=" + id);
    assert.equal(await dashboard.getAttribute("aria-current"), "page");
    await p.goBack();
    await active("general");
    await p.goForward();
    await p.waitForURL(base + "/?site=" + id);
    assert.equal(await p.evaluate(() => performance.timeOrigin), pageStart);

    await p.locator("#days + .picker").click();
    await p.getByRole("option", { name: "Today", exact: true }).click();
    await p.waitForURL(/days=1/);
    await p.waitForSelector('#reports[aria-busy="false"] svg.chart');
    assert.equal(await p.locator("#reports svg.chart").evaluate((el) => el.outerHTML.includes("NaN")), false);
    await p.reload();
    await p.getByRole("button", { name: "Date range · Today" }).waitFor();
    await p.goto(base + "/?site=" + id);
    await p.getByRole("button", { name: "Date range · Today" }).waitFor();
    const dashboardStart = await p.evaluate(() => performance.timeOrigin);
    const refreshReports = p.getByRole("button", { name: "Refresh reports" });
    assert.equal(await refreshReports.evaluate((button) => getComputedStyle(button).borderTopWidth), "0px");
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    await p.waitForSelector('#reports[aria-busy="false"]');
    await p.route("**/api/report/**", async (route) => {
      await pending;
      await route.continue();
    }, { times: 1 });
    await refreshReports.click();
    await p.waitForSelector('#reports[aria-busy="true"] .report-skeleton');
    await p.locator("#reports h2").filter({ hasText: /^Top pages/ }).waitFor();
    release();
    await p.waitForSelector('#reports[aria-busy="false"]');
    await nav.getByRole("button", { name: "Install", exact: true }).click();
    const installDialog = p.getByRole("dialog", { name: "Install SiteKraken" });
    const originsLink = installDialog.getByRole("link", {
      name: "Admin → General",
    });
    assert.equal(
      await originsLink.evaluate((link) =>
        link.closest("p").previousElementSibling.matches("#copy"),
      ),
      true,
    );
    const instructions = originsLink.locator("..");
    assert.match(await instructions.innerText(), /origin in Allowed origins, and click Save changes\./);
    assert.equal(await instructions.locator("b").first().evaluate((field) => getComputedStyle(field).display), "inline");
    await originsLink.click();
    await p.waitForURL(base + "/admin?site=" + id + "#general");
    await active("general");
    assert.equal(await p.evaluate(() => performance.timeOrigin), dashboardStart);
    assert.equal(await installDialog.isVisible(), false);
    await p.click('nav a[href="#feedback"]');
    await active("feedback");
    await nav.getByRole("button", { name: "Install", exact: true }).evaluate(
      (button) => button.click(),
    );
    await originsLink.click();
    await active("general");
    await p.waitForFunction(() =>
      document.querySelector("#general").getBoundingClientRect().top >= -5,
    );

    await admin.click();
    await p.waitForURL(base + "/admin?site=" + id);
    await active("general");
    const bannerStatus = p
      .locator("#banner .settings-heading")
      .getByRole("status");
    const consent = p.getByRole("switch", {
      name: "Require consent before tracking",
    });
    const save = p.getByRole("button", { name: "Save changes", exact: true });
    assert.equal(await save.isVisible(), false);
    assert.equal(await bannerStatus.innerText(), "Disabled");
    await consent.check();
    await save.waitFor();
    assert.equal(await bannerStatus.innerText(), "Enabled");
    await consent.uncheck();
    await save.waitFor({ state: "hidden" });
    assert.equal(await bannerStatus.innerText(), "Disabled");
    await consent.check();
    assert.equal(
      await p.locator("header #team, header img[src*='users.svg']").count(),
      0,
    );
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 780 });
      if (width === 390) {
        await p.getByRole("button", { name: "Menu", exact: true }).click();
        assert.equal(await dashboard.isVisible(), true);
        assert.equal(await admin.isVisible(), true);
        await nav.getByRole("button", { name: "Install", exact: true }).click();
        await p.getByRole("dialog", { name: "Install SiteKraken" }).waitFor();
        await p.keyboard.press("Escape");
      }
      for (const section of ["feedback", "connection", "team", "general"]) {
        await p.click('nav a[href="#' + section + '"]');
        await active(section);
      }
      await p.evaluate(() =>
        document.querySelector("#accessibility").scrollIntoView(),
      );
      await active("accessibility");
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    }
    const png = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      c.getContext("2d").fillRect(0, 0, 32, 32);
      return c.toDataURL().split(",")[1];
    });
    const picker = p.waitForEvent("filechooser");
    await p.click("#accessibility .icon-drop");
    await (
      await picker
    ).setFiles({
      name: "picked.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    await p.getByText("picked.png").waitFor();
    const drop = async (type) =>
      p.locator("#feedback .icon-drop").evaluate(
        (el, { png, type }) => {
          const dt = new DataTransfer();
          dt.items.add(
            new File(
              [Uint8Array.from(atob(png), (c) => c.charCodeAt(0))],
              "dropped.png",
              { type },
            ),
          );
          for (const name of ["dragover", "drop"])
            el.dispatchEvent(
              new DragEvent(name, {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
              }),
            );
        },
        { png, type },
      );
    await drop("text/plain");
    await p.waitForSelector("#feedback .field-error");
    await drop("image/png");
    await p.getByText("dropped.png").waitFor();
    await p.click(".savebar .black");
    await p.getByText("Changes saved").waitFor();
    await save.waitFor({ state: "hidden" });
    await p.reload();
    await p.waitForSelector("#team .member");
    assert.equal(await bannerStatus.innerText(), "Enabled");
    assert.equal(await p.locator('.appearance img[src^="data:"]').count(), 2);
    await p.click("#team button.black");
    await p.waitForSelector('#team input[aria-invalid="true"]');
    assert.equal(await save.isVisible(), false);
    await p.click("#feedback .reset-icon");
    await save.waitFor();
    assert.equal(await p.locator('.appearance img[src^="data:"]').count(), 1);
    await p.fill("#team input[type=email]", randomUUID() + "@example.org");
    await p.click("#team button.black");
    await p.waitForSelector("#copyInvite");
    await p.click("#close");
    await p.click("#team [data-invite] + .picker");
    await p.getByRole("option", { name: "Admin", exact: true }).click();
    await p.getByText("Invitation role updated").waitFor();
    await p.reload();
    await p.waitForSelector("#team [data-invite] + .picker");
    assert.equal(await p.innerText("#team [data-invite] + .picker"), "Admin");
    await p.click("#team [data-revoke]");
    await p.getByText("Invitation revoked").waitFor();
    await p.getByRole("link", { name: "Connect Codex with OAuth" }).waitFor();
    await p.locator('[name="retention_mode"] + .picker').click();
    await p.getByRole("option", { name: "Custom retention period" }).click();
    const retention = p.getByLabel("Retention period in days");
    await retention.fill("45");
    await save.click();
    await p.getByText("Changes saved").waitFor();
    await p.reload();
    assert.equal(await retention.inputValue(), "45");
    await p.locator('[name="retention_mode"] + .picker').click();
    await p.getByRole("option", { name: "Keep data indefinitely" }).click();
    await save.click();
    await p.getByText("Changes saved").waitFor();
    await p.reload();
    await p.getByRole("button", { name: /Keep data indefinitely/ }).waitFor();
    assert.equal(await retention.isVisible(), false);
    const accountMenu = p.getByRole("button", {
      name: "Account menu",
      exact: true,
    });
    await accountMenu.click();
    assert.equal(await accountMenu.getAttribute("aria-expanded"), "true");
    await p.keyboard.press("Escape");
    assert.equal(await accountMenu.getAttribute("aria-expanded"), "false");
    const profileAPI = base + "/api/account";
    const headers = { Authorization: "Bearer " + token };
    const saved = await (await p.request.get(profileAPI, { headers })).json();
    try {
      await accountMenu.click();
      const theme = saved.theme === "light" ? "dark" : "light";
      await Promise.all([
        p.waitForResponse(
          (r) =>
            r.url() === profileAPI &&
            r.request().method() === "PATCH" &&
            r.ok(),
        ),
        p.getByRole("button", { name: `Switch to ${theme} mode` }).click(),
      ]);
      await p.evaluate(() => sessionStorage.removeItem("sk-theme"));
      await p.reload();
      await p.waitForSelector(`html[data-theme="${theme}"]`);
      await accountMenu.click();
      await p.getByRole("button", { name: "Edit profile" }).click();
      const profile = p.locator("#profile-form");
      await profile.getByLabel("Display name").fill("Example Analyst");
      const target = profile.locator(".photo-upload");
      await target.evaluate((label, image) => {
        const files = new DataTransfer();
        files.items.add(
          new File(
            [Uint8Array.from(atob(image), (c) => c.charCodeAt(0))],
            "dropped-profile.png",
            { type: "image/png" },
          ),
        );
        label.dispatchEvent(
          new DragEvent("drop", { bubbles: true, dataTransfer: files }),
        );
      }, png);
      await profile.locator('.account-avatar img[src^="data:"]').waitFor();
      await profile.getByRole("button", { name: "Remove photo" }).click();
      const chooser = p.waitForEvent("filechooser");
      await target.click();
      await (
        await chooser
      ).setFiles({
        name: "profile.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
      await profile.locator('.account-avatar img[src^="data:"]').waitFor();
      await profile.getByRole("button", { name: "Save profile" }).click();
      await p.getByText("Profile saved").waitFor();
      await p.reload();
      await accountMenu.locator('.account-avatar img[src^="data:"]').waitFor();
      await accountMenu.click();
      await p.getByText("Example Analyst", { exact: true }).waitFor();
      await p.getByRole("button", { name: "Edit profile" }).click();
      await profile.getByRole("button", { name: "Remove photo" }).click();
      await profile.getByRole("button", { name: "Save profile" }).click();
      await p.getByText("Profile saved").waitFor();
      assert.equal(await accountMenu.locator(".account-avatar img").count(), 0);
      await accountMenu.click();
      await p.getByRole("button", { name: "Sign out", exact: true }).click();
      await p.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    } finally {
      const credentials = {
        email: "owner@example.org",
        password: process.env.TEST_OWNER_PASSWORD,
      };
      const { token: resetToken } = await (
        await p.request.post(base + "/api/session", { data: credentials })
      ).json();
      const result = await p.request.patch(profileAPI, {
        headers: { Authorization: "Bearer " + resetToken },
        data: {
          display_name: saved.display_name,
          avatar: saved.avatar,
          theme: saved.theme,
        },
      });
      assert.ok(result.ok());
    }
    assert.deepEqual(errors, []);
    console.log(
      "Verified desktop and mobile navigation, icon selection, drops, errors, persistence, reset and team invitations",
    );
  } finally {
    await browser.close();
  }
})();
