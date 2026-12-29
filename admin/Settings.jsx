import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { settingsNav } from "./settingsNav.js";
import { team } from "../app/static/team.js";
import { modal } from "./dialogs.js";
import { api } from "./api.js";
import { bindValidation, showFailure, toast } from "../app/static/forms.js";
import { websiteWizard } from "../app/static/wizard.js";
import { editor, bindBanner } from "../app/static/banner-editor.js";
import { appearance, bindAppearance } from "../app/static/appearance.js";
import { enhance } from "../app/static/select.js";
import { esc } from "../app/static/charts.js";

const defaults = {
  name: "",
  origins: [],
  label: "Feedback",
  prompt: "How was your experience?",
  brand: "SiteKraken",
  accessibility_brand: "SiteKraken",
  clicks: true,
};
const toggles = [
  "cookies",
  "banner",
  "clicks",
  "journeys",
  "global_widget_button",
  "accessibility",
  "feedback",
  "alert",
  "rating_enabled",
  "mcp",
];
const sections = {
  general: "General",
  privacy: "Privacy",
  banner: "Cookie banner",
  accessibility: "Accessibility",
  feedback: "Feedback",
  alert: "Alert banner",
  connection: "MCP connection",
  team: "Team",
};

function McpConnection() {
  const [connection, setConnection] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    api("mcp-config").then(
      (result) => {
        if (active) setConnection(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (failed) return <p>Could not load the MCP connection settings.</p>;
  if (!connection) return <p role="status">Loading MCP connection…</p>;
  const saved = connection.source === "dashboard";
  function editOAuth() {
    const fields = [
      ["issuer", "OAuth issuer URL", "url", connection.issuer, 512],
      [
        "resource",
        "Public MCP server URL",
        "url",
        connection.resource ||
          (location.protocol === "https:"
            ? location.origin + "/bridge/mcp"
            : ""),
        512,
      ],
      [
        "introspection_url",
        "Token introspection URL",
        "url",
        connection.introspection_url,
        512,
      ],
      [
        "client_id",
        "Introspection client ID",
        "text",
        connection.client_id,
        512,
      ],
      ["client_secret", "Introspection client secret", "password", "", 4096],
      [
        "scope",
        "Required OAuth scope",
        "text",
        connection.scope || "analytics:read",
        128,
      ],
    ];
    const inputs = fields
      .map(
        ([name, label, type, value, max]) =>
          `<label>${label}<input name="${name}" type="${type}" value="${esc(value || "")}" maxlength="${max}"
          ${
            name === "client_secret" && saved
              ? 'placeholder="Leave blank to keep the current secret"'
              : "required"
          } ${type === "password" ? 'autocomplete="new-password"' : ""}></label>`,
      )
      .join("");
    modal(
      "Configure MCP OAuth",
      `<p>Use a provider that supports token introspection with HTTP Basic client authentication. The required scope grants access to all MCP-enabled sites on this server.</p>
        <form id="mcp-oauth-form">${inputs}<button class="black">Save OAuth settings</button></form>`,
      async (values) => {
        setConnection(
          await api("mcp-config", "PUT", Object.fromEntries(values)),
        );
        document.querySelector("#mcp-oauth-form")?.closest("dialog").close();
        toast("MCP OAuth settings saved");
      },
    );
  }
  function removeOAuth() {
    modal(
      "Remove dashboard OAuth settings",
      '<p>This removes the saved OAuth credentials and returns MCP to its deployment settings.</p><form id="remove-oauth-form"><button class="black">Remove OAuth settings</button></form>',
      async () => {
        await api("mcp-config", "DELETE");
        setConnection(await api("mcp-config"));
        document.querySelector("#remove-oauth-form")?.closest("dialog").close();
        toast("MCP OAuth settings removed");
      },
    );
  }
  return (
    <>
      <p>
        Authentication ·{" "}
        {connection.mode === "oauth" ? "OAuth" : "Shared token"}
      </p>
      <p>
        Server URL ·{" "}
        <code>{connection.resource || location.origin + "/bridge/mcp"}</code>
      </p>
      {connection.mode === "oauth" && (
        <p>
          Provider · <code>{connection.issuer}</code>
          <br />
          Required scope · <code>{connection.scope}</code>
        </p>
      )}
      <p>
        Enabling MCP includes this site’s aggregate reports for clients
        authorized by your server.
      </p>
      {connection.editable && (
        <div className="mcp-actions">
          <button type="button" onClick={editOAuth}>
            {saved ? "Edit OAuth settings" : "Configure OAuth"}
          </button>
          {saved && (
            <button type="button" onClick={removeOAuth}>
              Remove OAuth settings
            </button>
          )}
        </div>
      )}
      <p>
        <a href="/docs/#mcp-oauth">Learn more about MCP OAuth</a>
      </p>
    </>
  );
}

export function Settings({ id, config: initial = defaults, onSave }) {
  const config = useRef(initial).current;
  const [bannerEnabled, setBannerEnabled] = useState(Boolean(config.banner));
  const create = id === "new";
  const ref = useRef(null);
  useLayoutEffect(() => {
    const form = ref.current;
    form.querySelectorAll("select").forEach(enhance);
    bindAppearance(form);
    bindBanner(form);
    bindValidation(form, form.querySelector("#status"));
    if (create) websiteWizard(form);
    else {
      const panel = document.getElementById("team-content");
      team({ api, key: id, modal, panel }).catch((e) => {
        panel.textContent = e.message;
      });
      return settingsNav(form);
    }
  }, [create, id]);
  async function save(e) {
    e.preventDefault();
    const form = ref.current,
      btn = form.querySelector(".savebar button.black");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const values = new FormData(form),
        body = Object.fromEntries(values);
      body.rating_scale = Number(body.rating_scale);
      for (const name of toggles) body[name] = values.has(name);
      body.origins = body.origins.split(/\s+/).filter(Boolean);
      const result = await api("sites/" + id, "PUT", body);
      if (create) {
        sessionStorage.setItem("sk-site", result.id);
        location.assign("/?install=1");
      } else {
        onSave({ ...body, role: "admin" });
        toast("Settings saved");
      }
    } catch (error) {
      showFailure(error, form, form.querySelector("#status"));
    } finally {
      btn.disabled = false;
    }
  }
  const toggle = (name, label, onChange) => (
    <label className="toggle">
      {label}
      <input
        type="checkbox"
        role="switch"
        name={name}
        onChange={onChange}
        defaultChecked={
          config[name] ?? ["clicks", "rating_enabled"].includes(name)
        }
      />
    </label>
  );
  const field = (name, label, max) => (
    <label>
      {label}
      <input
        name={name}
        maxLength={max}
        defaultValue={config[name]}
        required={!name.endsWith("brand")}
      />
    </label>
  );
  const brandFields = (name, label) => (
    <>
      {field(name, label, 50)}
      <label>
        Brand URL · optional
        <input
          name={name + "_url"}
          type="url"
          maxLength={2048}
          defaultValue={config[name + "_url"] ?? ""}
          placeholder="https://example.com"
        />
      </label>
    </>
  );
  const side = (name, prefix, fallback) => (
    <label>
      {prefix ? "Button position" : "Screen edge"}
      <select name={name} defaultValue={config[name] || fallback}>
        <option value="left">{prefix}Left</option>
        <option value="right">{prefix}Right</option>
      </select>
    </label>
  );
  return (
    <main className="wrap">
      <div className="page-intro">
        <a href="/">← Overview</a>
        <h1>{create ? "Add website" : "Site settings"}</h1>
      </div>
      <div className="workspace">
        <nav aria-label="Site settings">
          {!create && (
            <>
              {Object.entries(sections).map(([key, label]) => (
                <a key={key} href={"#" + key}>
                  {label}
                </a>
              ))}
            </>
          )}
        </nav>
        <div id="siteForm">
          <form ref={ref} onSubmit={save}>
            <article id="general">
              <h2>General</h2>
              {toggle(
                "global_widget_button",
                "Group widgets under one Website tools button",
              )}
              <p>
                Combines enabled Accessibility, Feedback, and Cookie settings
                controls. Cookie settings appears after a visitor makes a choice
                in the built-in banner.
              </p>
              <div className="global-widget-branding">
                <label>
                  Button label
                  <input
                    name="global_widget_label"
                    maxLength={32}
                    defaultValue={config.global_widget_label ?? ""}
                    placeholder="Leave blank for icon only"
                  />
                </label>
                <div
                  dangerouslySetInnerHTML={{
                    __html: appearance(config, "global_widget"),
                  }}
                />
              </div>
              {field("name", "Website name", 80)}
              <label>
                Allowed origins · one per line
                <textarea
                  name="origins"
                  rows="3"
                  placeholder="https://example.com"
                  defaultValue={config.origins.join("\n")}
                />
              </label>
              <p>Include scheme and port. Leave blank to block all tracking.</p>
            </article>
            <article id="privacy">
              <h2>Privacy</h2>
              {toggle("cookies", "Recognize visitors with a 90-day cookie")}
              <p>
                Optional. This cookie helps SiteKraken recognize the same
                browser on repeat visits for visitor counts. Page views and
                bounce rate work with it off.
              </p>
              {toggle("banner", "Require consent before tracking", (e) =>
                setBannerEnabled(e.target.checked),
              )}
              <p>
                When enabled, visitors must allow tracking before SiteKraken
                records activity. This also applies when visitor cookies are
                off.
              </p>
              {toggle("clicks", "Track link and button clicks")}
              <p>
                Click reports use data-sk-label, then the element ID, then short
                visible text. Exclude sensitive controls with data-sk-ignore.
                Target URLs omit query strings and fragments.
              </p>
              {toggle("journeys", "Track visitor journeys")}
              <p>
                Link pages, clicks, sections, and scroll depth in one tab. If you
                use an external consent manager, load the tracker after
                approval.
              </p>
            </article>
            <article id="banner">
              <div className="settings-heading">
                <h2>Cookie banner</h2>
                <span
                  className="settings-status"
                  data-enabled={bannerEnabled}
                  role="status"
                >
                  {bannerEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>
              <p>
                When the built-in banner is enabled, visitors can reopen it
                after accepting or declining.
              </p>
              <div className="cookie-button-branding">
                <label>
                  Cookie settings button label
                  <input
                    name="banner_preferences_label"
                    maxLength={32}
                    defaultValue={config.banner_preferences_label ?? ""}
                    placeholder="Leave blank for icon only"
                  />
                </label>
                <div
                  dangerouslySetInnerHTML={{
                    __html: appearance(config, "banner_preferences"),
                  }}
                />
              </div>
              <div dangerouslySetInnerHTML={{ __html: editor(config) }} />
            </article>
            <article id="accessibility">
              <h2>Accessibility</h2>
              {toggle("accessibility", "Accessibility controls")}
              <p>
                See how often visitors open the accessibility panel, which settings
                they change, and which options are still on when they close it.
                Reports show totals without storing visitor IDs.
              </p>
              {side("accessibility_side", "Bottom ", "left")}
              {brandFields(
                "accessibility_brand",
                "Accessibility brand · blank to hide",
              )}
              <div
                dangerouslySetInnerHTML={{
                  __html: appearance(config, "accessibility"),
                }}
              />
            </article>
            <article id="feedback">
              <h2>Feedback</h2>
              {toggle("feedback", "Show feedback widget")}
              {field("label", "Button label", 32)}
              {field("prompt", "Question", 120)}
              {brandFields("brand", "Brand · blank to hide")}
              {toggle("rating_enabled", "Show numeric rating")}
              <div className="rating-options">
                <label>
                  Rating scale
                  <select
                    name="rating_scale"
                    defaultValue={config.rating_scale ?? 5}
                  >
                    {Array.from({ length: 9 }, (_, i) => (
                      <option key={i} value={i + 2}>
                        1 to {i + 2}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="caption-fields">
                  <label>
                    Lowest rating label
                    <input
                      name="rating_low"
                      maxLength={40}
                      placeholder="Very poor"
                      defaultValue={config.rating_low ?? ""}
                    />
                  </label>
                  <label>
                    Highest rating label
                    <input
                      name="rating_high"
                      maxLength={40}
                      placeholder="Excellent"
                      defaultValue={config.rating_high ?? ""}
                    />
                  </label>
                </div>
                <p>Earlier feedback keeps its original scale.</p>
              </div>
              {side("side", "", "right")}
              <div
                dangerouslySetInnerHTML={{
                  __html: appearance(config, "feedback"),
                }}
              />
              <p>
                Track opens, available rating clicks, send attempts, and
                successful submissions.
              </p>
            </article>
            <article id="alert">
              <h2>Alert banner</h2>
              {toggle("alert", "Show alert banner")}
              <p>
                Display a full-width message at the top or bottom of your
                website.
              </p>
              <label>
                Banner type
                <select
                  name="alert_type"
                  defaultValue={config.alert_type ?? "alert"}
                >
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="alert">Alert</option>
                </select>
              </label>
              <label>
                Banner position
                <select
                  name="alert_side"
                  defaultValue={config.alert_side ?? "top"}
                >
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                </select>
              </label>
              <label>
                Banner message
                <textarea
                  name="alert_text"
                  rows="3"
                  maxLength={500}
                  defaultValue={config.alert_text ?? ""}
                />
              </label>
              {["info", "warning", "alert"].map((type) => (
                <div
                  key={type}
                  data-alert-style={type}
                  hidden={type !== (config.alert_type ?? "alert")}
                  dangerouslySetInnerHTML={{
                    __html: appearance(
                      config,
                      type === "alert" ? "alert" : "alert_" + type,
                    ),
                  }}
                />
              ))}
            </article>
            <article id="connection">
              <h2>MCP connection</h2>
              {toggle("mcp", "Allow read-only MCP access")}
              <McpConnection />
            </article>
            <div className="savebar">
              <span role="status" id="status" />
              <a href="/">Cancel</a>
              <button className="black">Save settings</button>
            </div>
          </form>
          {!create && (
            <article id="team">
              <h2>Team</h2>
              <div id="team-content">Loading members…</div>
            </article>
          )}
        </div>
      </div>
    </main>
  );
}
