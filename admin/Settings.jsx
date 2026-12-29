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
  "banner_preferences_button",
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
      <p>
        <a href="/docs/#mcp-oauth">Configure OAuth for MCP</a>
      </p>
    </>
  );
}

export function Settings({ id, config: initial = defaults, onSave }) {
  const config = useRef(initial).current;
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
  const toggle = (name, label) => (
    <label className="toggle">
      {label}
      <input
        type="checkbox"
        role="switch"
        name={name}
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
                Combines enabled Accessibility, Feedback and Cookie settings
                controls. Cookie settings appears after a choice when its button
                is enabled.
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
              {toggle("banner", "Ask before setting cookies")}
              <p>
                With cookies on and the banner off, tracking cookies start
                immediately. Page views can be recorded before consent.
              </p>
              {toggle("clicks", "Track link and button clicks")}
              <p>
                Label controls with data-sk-label. Exclude sensitive areas with
                data-sk-ignore. Target URLs omit query strings and fragments.
              </p>
              {toggle("journeys", "Track visitor journeys")}
              <p>
                Link pages, clicks, sections and scroll depth in one tab. If you
                use an external consent manager, load the tracker after
                approval.
              </p>
            </article>
            <article id="banner">
              <h2>Cookie banner</h2>
              {toggle(
                "banner_preferences_button",
                "Show Cookie settings button",
              )}
              <p>
                Visitors can reopen the banner after accepting or declining.
                Enable cookie recognition and the built-in banner to use this
                button.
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
                Count opens, changes and options active at close without visitor
                IDs.
              </p>
              {side("accessibility_side", "Bottom ", "left")}
              {field(
                "accessibility_brand",
                "Accessibility brand · blank to hide",
                50,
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
              {field("brand", "Brand · blank to hide", 50)}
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
                Track opens, available rating clicks, send attempts and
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
