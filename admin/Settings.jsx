import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AuditLog } from "./AuditLog.jsx";
import { followLink } from "./routes.js";
import { settingsNav } from "./settingsNav.js";
import { team } from "../app/static/team.js";
import { modal } from "./dialogs.js";
import { api, session } from "./api.js";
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
  brand_url: "https://sitekraken.com",
  accessibility_brand: "SiteKraken",
  accessibility_brand_url: "https://sitekraken.com",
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
  connection: "MCP",
  team: "Team",
  privacy: "Privacy",
  audit: "Audit log",
};
const widgetSections = {
  banner: "Cookie banner",
  accessibility: "Accessibility",
  feedback: "Feedback",
  alert: "Alert banner",
};
const sectionLinks = (items) =>
  Object.entries(items).map(([id, label]) => (
    <a key={id} href={"#" + id}>{label}</a>
  ));

function formValues(form) {
  const values = new FormData(form);
  if (values.get("retention_mode") !== "custom") values.delete("retention_days");
  return values;
}
const snapshot = (form) => JSON.stringify(Array.from(formValues(form)));

function McpConnection({ site }) {
  const [connection, setConnection] = useState(null);
  const [failed, setFailed] = useState(false);
  const serverUrl = useRef(null);
  useEffect(() => {
    let active = true;
    if (site !== "new") {
      api("mcp/connections/" + site).then(
        (result) => { if (active) setConnection(result); },
        () => { if (active) setFailed(true); },
      );
    }
    return () => { active = false; };
  }, [site]);

  const copyServerUrl = async () => {
    try {
      await navigator.clipboard.writeText(connection.url);
      toast("MCP server URL copied");
    } catch {
      if (!serverUrl.current) return;
      const range = document.createRange();
      range.selectNodeContents(serverUrl.current);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      toast("Copy the selected URL manually");
    }
  };

  const disconnect = (id) => {
    modal(
      "Revoke MCP access",
      '<form><p>This removes the client’s access to this website. To restore it, the client must request access again.</p><button class="black">Revoke access</button></form>',
      async () => {
        await api("mcp/connections/" + site + "/" + id, "DELETE");
        setConnection((current) => ({
          ...current,
          connections: current.connections.filter((grant) => grant.id !== id),
        }));
        document.querySelector("dialog[open]")?.close();
        toast("MCP access revoked");
      },
    );
  };

  return (
    <>
      <p>Connect from Codex and sign in to SiteKraken to choose which MCP-enabled websites the client can read.</p>
      {failed && <p role="alert">Could not load MCP connections.</p>}
      {connection && (
        <>
          <p className="mcp-server-url">
            <span>Server URL</span>
            <code ref={serverUrl}>{connection.url}</code>
            <button
              type="button"
              className="mcp-copy-url"
              aria-label="Copy MCP server URL"
              title="Copy MCP server URL"
              onClick={copyServerUrl}
            >
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="8" width="12" height="12" rx="2" />
                <path d="M16 4H6a2 2 0 0 0-2 2v10" />
              </svg>
            </button>
          </p>
          {connection.connections.length ? (
            <ul className="mcp-connections">
              {connection.connections.map(({ id, client, email }) => (
                <li className="member" key={id}>
                  <span><strong>{client}</strong><br /><small>{email}</small></span>
                  <button type="button" onClick={() => disconnect(id)}>Revoke access</button>
                </li>
              ))}
            </ul>
          ) : <p>No OAuth clients have access to this site.</p>}
        </>
      )}
      <p><a href="/docs/#mcp-oauth">Connect Codex with OAuth</a></p>
    </>
  );
}

export function Settings({ id, config: initial = defaults, overviewHref, onCreate, onSave }) {
  const config = useRef(initial).current;
  const [bannerEnabled, setBannerEnabled] = useState(Boolean(config.banner));
  const [ratingEnabled, setRatingEnabled] = useState(config.rating_enabled ?? true);
  const [dirty, setDirty] = useState(false);
  const [retentionMode, setRetentionMode] = useState(
    config.retention_days === 0 ? "unlimited" : config.retention_days ? "custom" : "default",
  );
  const create = id === "new";
  const ref = useRef(null);
  const inviteHost = useRef(null);
  const savedValues = useRef(null);
  useLayoutEffect(() => {
    const form = ref.current;
    form.querySelectorAll("select").forEach(enhance);
    bindAppearance(form);
    bindBanner(form);
    bindValidation(form, form.querySelector("#status"));
    if (create) websiteWizard(form);
    else {
      document.title = "Admin · SiteKraken";
      const panel = document.getElementById("team-content");
      team({
        api,
        key: id,
        modal,
        panel,
        inviteHost: inviteHost.current,
      }).catch((e) => {
        panel.textContent = e.message;
      });
      savedValues.current = snapshot(form);
      setDirty(false);
      const updateDirty = (event) => {
        if (event.target === form || event.target.form === form)
          setDirty(snapshot(form) !== savedValues.current);
      };
      form.addEventListener("input", updateDirty);
      form.addEventListener("change", updateDirty);
      const unbindNav = settingsNav(form);
      return () => {
        form.removeEventListener("input", updateDirty);
        form.removeEventListener("change", updateDirty);
        unbindNav();
      };
    }
  }, [create, id]);
  async function save(e) {
    e.preventDefault();
    const form = ref.current,
      btn = form.querySelector(".savebar button.black");
    if (btn.disabled || (!create && !dirty)) return;
    btn.disabled = true;
    const credential = session.token;
    try {
      const values = formValues(form),
        body = Object.fromEntries(values);
      const submitted = JSON.stringify(Array.from(values));
      body.rating_min = Number(body.rating_min || config.rating_min || 1);
      body.rating_scale = Number(body.rating_scale || config.rating_scale || 5);
      body.retention_days = body.retention_mode === "custom"
        ? Number(body.retention_days)
        : body.retention_mode === "unlimited" ? 0 : null;
      delete body.retention_mode;
      for (const name of toggles) body[name] = values.has(name);
      body.origins = body.origins.split(/\s+/).filter(Boolean);
      const result = await api("sites/" + id, "PUT", body);
      if (credential !== session.token) return;
      if (create) {
        onCreate(result.id, { ...body, role: "admin" }, form.isConnected);
      } else {
        savedValues.current = submitted;
        setDirty(snapshot(form) !== submitted);
        onSave({ ...body, role: "admin" });
        if (form.isConnected) toast("Changes saved");
      }
    } catch (error) {
      if (form.isConnected) showFailure(error, form, form.querySelector("#status"));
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
  const connection = (
    <article id="connection">
      <h2>MCP connection</h2>
      {toggle("mcp", "Allow read-only MCP access")}
      <McpConnection site={id} />
    </article>
  );
  return (
    <main className="wrap">
      <div className="page-intro">
        <a href={overviewHref} onClick={followLink}>← Overview</a>
        <h1>{create ? "Add website" : "Admin"}</h1>
      </div>
      <div className="workspace">
        <nav aria-label="Admin sections">
          {!create && (
            <>
              {sectionLinks(sections)}
              <h2 className="settings-nav-heading">Widgets</h2>
              {sectionLinks(widgetSections)}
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
              <h3>Data retention</h3>
              <label>
                Automatically delete old analytics
                <select
                  name="retention_mode"
                  defaultValue={retentionMode}
                  onChange={(event) => setRetentionMode(event.target.value)}
                >
                  <option value="default">Default retention</option>
                  <option value="custom">Custom retention period</option>
                  <option value="unlimited">Keep data indefinitely</option>
                </select>
              </label>
              <label hidden={retentionMode !== "custom"}>
                Retention period in days
                <input
                  type="number"
                  name="retention_days"
                  min="1"
                  max="36500"
                  step="1"
                  defaultValue={config.retention_days || 90}
                  required={retentionMode === "custom"}
                />
              </label>
              <p>
                The default keeps detailed analytics for 90 days and daily page-view totals
                for 24 months. A custom period applies to both. Cleanup runs hourly, and
                deleted data cannot be recovered by changing this setting.
              </p>

            </article>
            {!create && connection}
            {!create && (
              <article id="team">
                <h2>Team</h2>
                <div id="team-content">Loading members…</div>
              </article>
            )}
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
            {!create && <AuditLog />}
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
              {toggle("rating_enabled", "Show rating", (e) => setRatingEnabled(e.target.checked))}
              <div className="rating-options" hidden={!ratingEnabled}>
                <label>
                  Rating display
                  <select
                    name="rating_style"
                    defaultValue={config.rating_style ?? "numbers"}
                  >
                    <option value="numbers">Numbers</option>
                    <option value="stars">Stars</option>
                  </select>
                </label>
                <div className="caption-fields">
                  <label>
                    Minimum rating
                    <input type="number" name="rating_min" min="1" max="10" required defaultValue={config.rating_min ?? 1} />
                  </label>
                  <label>
                    Maximum rating
                    <input type="number" name="rating_scale" min="1" max="10" required defaultValue={config.rating_scale ?? 5} />
                  </label>
                </div>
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
                <p>Choose at least three rating values. Earlier feedback keeps its original scale.</p>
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
            {create && connection}
            <div className="savebar" hidden={!create && !dirty}>
              <span role="status" id="status" />
              <a href={overviewHref} onClick={followLink}>Cancel</a>
              <button className="black">Save changes</button>
            </div>
          </form>
          {!create && <div ref={inviteHost} />}
        </div>
      </div>
    </main>
  );
}
