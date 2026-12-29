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
    const active = (key) =>
      p.waitForSelector('nav a[aria-current="location"][href="#' + key + '"]');
    await active("general");
    const bannerStatus = p
      .locator("#banner .settings-heading")
      .getByRole("status");
    const consent = p.getByRole("switch", {
      name: "Require consent before tracking",
    });
    assert.equal(await bannerStatus.innerText(), "Disabled");
    await consent.check();
    assert.equal(await bannerStatus.innerText(), "Enabled");
    await consent.uncheck();
    assert.equal(await bannerStatus.innerText(), "Disabled");
    await consent.check();
    assert.equal(
      await p.locator("header #team, header img[src*='users.svg']").count(),
      0,
    );
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 780 });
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
    await p.getByText("Settings saved").waitFor();
    await p.reload();
    await p.waitForSelector("#team .member");
    assert.equal(await bannerStatus.innerText(), "Enabled");
    assert.equal(await p.locator('.appearance img[src^="data:"]').count(), 2);
    await p.click("#feedback .reset-icon");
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
    await p
      .getByRole("button", { name: "Configure OAuth", exact: true })
      .click();
    const oauth = p.locator("#mcp-oauth-form");
    await oauth.locator('[name="issuer"]').fill("https://id.example.org");
    await oauth
      .locator('[name="resource"]')
      .fill("https://sk.example.org/bridge/mcp");
    await oauth
      .locator('[name="introspection_url"]')
      .fill("https://id.example.org/introspect");
    await oauth.locator('[name="client_id"]').fill("test-client");
    await oauth.locator('[name="client_secret"]').fill(randomUUID());
    await oauth.getByRole("button", { name: "Save OAuth settings" }).click();
    await p.getByText("MCP OAuth settings saved").waitFor();
    await p.reload();
    await p.getByRole("button", { name: "Edit OAuth settings" }).click();
    assert.equal(
      await oauth.locator('[name="issuer"]').inputValue(),
      "https://id.example.org",
    );
    assert.equal(
      await oauth.locator('[name="client_secret"]').inputValue(),
      "",
    );
    await p.click("#close");
    await p
      .getByRole("button", { name: "Remove OAuth settings", exact: true })
      .click();
    await p.locator("#remove-oauth-form button").click();
    await p.getByText("MCP OAuth settings removed").waitFor();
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
