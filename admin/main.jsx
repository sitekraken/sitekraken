import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Dashboard, Info, Picker } from "./Reports.jsx";
import { Settings } from "./Settings.jsx";
import { api, session } from "./api.js";
import { modal, login, install } from "./dialogs.js";
import { team } from "../app/static/team.js";
import { esc } from "../app/static/charts.js";
import { toast } from "../app/static/forms.js";

const settings = location.pathname === "/settings";
const params = new URLSearchParams(location.search);
const creating = settings && params.get("site") === "new";
const demo = { demo: { name: "Acme Corp", banner: true, cookies: true } };
const invitation = new URLSearchParams(location.hash.slice(1)).get("invite");

function Live({ site }) {
  const [count, set] = useState(site === "demo" ? 18 : undefined);
  useEffect(() => {
    if (site === "demo") return;
    let active = true;
    async function update() {
      if (document.hidden) return;
      try {
        const n = await api("live/" + site);
        if (active) set(n);
      } catch {
        if (active) set(null);
      }
    }
    update();
    const timer = setInterval(update, 10000);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [site]);
  return (
    <>
      <small id="badge" className={count ? "live" : ""}>
        {site === "demo" ? "Sample data · " : ""}
        {count === null
          ? "Live unavailable"
          : count === undefined
            ? "Checking activity…"
            : count + " live " + (count === 1 ? "viewer" : "viewers")}
      </small>
      <Info title="Live viewers" />
    </>
  );
}

function App() {
  const [sites, setSites] = useState(session.token ? null : demo);
  const [site, setSite] = useState(session.token ? "" : "demo");
  const [error, setError] = useState("");
  const config = sites?.[site],
    guest = sites === demo,
    admin = config?.role === "admin";
  async function enter() {
    let selected;
    if (invitation && location.hash) {
      try {
        selected = (await api("join", "POST", { code: invitation })).id;
        history.replaceState(null, "", location.pathname);
      } catch (e) {
        modal("Invitation unavailable", "<p>" + esc(e.message) + "</p>");
      }
    }
    const configs = await api("sites");
    const saved =
      selected || params.get("site") || sessionStorage.getItem("sk-site");
    const id = Object.hasOwn(configs, saved) ? saved : Object.keys(configs)[0];
    if (settings && !creating && configs[id]?.role !== "admin") {
      location.replace("/");
      return;
    }
    if (id) sessionStorage.setItem("sk-site", id);
    setSite(id);
    setSites(configs);
    setError("");
    if (params.get("install") === "1" && configs[id]?.role === "admin") {
      history.replaceState(null, "", "/");
      install(id);
      toast("Website created");
    }
  }
  const signIn = (register = false) => login(enter, register, invitation);
  useEffect(() => {
    if (session.token) enter().catch((e) => setError(e.message));
    else if (sessionStorage.getItem("sk-expired")) {
      sessionStorage.removeItem("sk-expired");
      signIn();
      document.querySelector("#error").textContent =
        "Your session expired. Sign in again to continue.";
    } else if (invitation || settings) signIn();
  }, []);
  function select(id) {
    if (id === "new") {
      location.assign("/settings?site=new");
      return;
    }
    sessionStorage.setItem("sk-site", id);
    if (settings) location.assign("/settings?site=" + id);
    else {
      setSite(id);
      const url = new URL(location.href);
      url.searchParams.delete("site");
      history.replaceState(null, "", url);
    }
  }
  async function signOut() {
    try {
      await api("session", "DELETE");
    } finally {
      session.clear();
      location.replace("/");
    }
  }
  function openTeam() {
    team({ api, key: site, modal }).catch((e) =>
      modal("Site members", "<p>" + esc(e.message) + "</p>"),
    );
  }
  return (
    <>
      <header>
        <div className="wrap row">
          <strong>
            <img className="brand-mark" src="/logos/current-brand.svg" alt="" />
            SiteKraken
          </strong>
          {config && !creating && (
            <>
              <span className="slash">/</span>
              <Picker id="sites" label="Website" value={site} onChange={select}>
                {Object.entries(sites).map(([id, s]) => (
                  <option key={id} value={id}>
                    {s.name}
                  </option>
                ))}
                {!guest && <option value="new">+ Add website</option>}
              </Picker>
              <Live key={site} site={site} />
            </>
          )}
          <div className="spacer" />
          {guest && (
            <button id="register" onClick={() => signIn(true)}>
              Register
            </button>
          )}
          {admin && !creating && (
            <button id="team" onClick={openTeam}>
              <img src="/users.svg" alt="" />
              Team
            </button>
          )}
          {(guest || admin) && !creating && (
            <>
              <button
                id="install"
                onClick={() => (guest ? signIn() : install(site))}
              >
                <img src="/code-xml.svg" alt="" />
                Install
              </button>
              {!settings && (
                <button
                  id="settings"
                  onClick={() =>
                    guest ? signIn() : location.assign("/settings?site=" + site)
                  }
                >
                  <img src="/settings-2.svg" alt="" />
                  Settings
                </button>
              )}
            </>
          )}
          <button
            className="black"
            id="auth"
            onClick={() => (guest ? signIn() : signOut())}
          >
            {guest ? "Sign in" : "Sign out"}
          </button>
        </div>
      </header>
      {error ? (
        <main className="wrap">
          <p role="alert">{error}</p>
        </main>
      ) : !sites ? (
        <main className="wrap">Loading…</main>
      ) : settings && !guest ? (
        <Settings
          id={creating ? "new" : site}
          config={creating ? undefined : config}
          onSave={(value) => setSites({ ...sites, [site]: value })}
          onTeam={openTeam}
        />
      ) : config ? (
        <Dashboard site={site} config={config} />
      ) : (
        <main className="wrap">
          <article className="welcome">
            <h1>Welcome to SiteKraken</h1>
            <p>
              Add your first website or open an invitation from your site admin.
            </p>
            <button className="black" id="create" onClick={() => select("new")}>
              Add website
            </button>
          </article>
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
