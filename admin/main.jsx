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
const server = settings && params.has("server");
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
  const [policy, setPolicy] = useState(null);
  const [account, setAccount] = useState({});
  const [sites, setSites] = useState(session.token ? null : demo);
  const [site, setSite] = useState(session.token ? "" : "demo");
  const [error, setError] = useState("");
  const config = sites?.[site],
    guest = sites === demo,
    admin = config?.role === "admin";
  async function enter(selected) {
    const profile = await api("account");
    setAccount(profile);
    if (selected) history.replaceState(null, "", "/");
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
    if (
      settings &&
      (creating || server ? !profile.owner : configs[id]?.role !== "admin")
    ) {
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
  const signIn = (register = false, state = policy) =>
    login(
      enter,
      register || state?.setup,
      state?.setup ? null : invitation,
      state || {},
    );
  useEffect(() => {
    if (session.token) enter().catch((e) => setError(e.message));
    else
      api("registration")
        .then((state) => {
          setPolicy(state);
          if (state.setup || invitation) signIn(true, state);
          else if (sessionStorage.getItem("sk-expired")) {
            sessionStorage.removeItem("sk-expired");
            signIn(false, state);
            document.querySelector("#error").textContent =
              "Your session expired. Sign in again to continue.";
          } else if (settings) signIn(false, state);
        })
        .catch((e) => setError(e.message));
  }, []);
  async function savePolicy(event) {
    event.preventDefault();
    const value = event.currentTarget.elements.public_registration.checked;
    try {
      const saved = await api("registration", "PUT", {
        public_registration: value,
      });
      setAccount({ ...account, ...saved });
      toast("Server settings saved");
    } catch (e) {
      toast(e.message);
    }
  }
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
                {account.owner && <option value="new">+ Add website</option>}
              </Picker>
              <Live key={site} site={site} />
            </>
          )}
          <div className="spacer" />
          {guest &&
            (policy?.public_registration || policy?.setup || invitation) && (
              <button id="register" onClick={() => signIn(true)}>
                {policy?.setup ? "Create owner account" : "Register"}
              </button>
            )}
          {account.owner && !creating && (
            <button
              id="server"
              onClick={() =>
                location.assign(server ? "/" : "/settings?server=1")
              }
            >
              {server ? "Dashboard" : "Server"}
            </button>
          )}
          {admin && !creating && (
            <button id="team" onClick={openTeam}>
              <img src="/users.svg" alt="" />
              Team
            </button>
          )}
          {admin && !creating && (
            <>
              <button id="install" onClick={() => install(site)}>
                <img src="/code-xml.svg" alt="" />
                Install
              </button>
              {!settings && (
                <button
                  id="settings"
                  onClick={() => location.assign("/settings?site=" + site)}
                >
                  <img src="/settings-2.svg" alt="" />
                  Settings
                </button>
              )}
            </>
          )}
          <button
            hidden={guest && policy?.setup}
            className="black"
            id="auth"
            onClick={() => (guest ? signIn() : signOut())}
          >
            {guest ? (policy?.setup ? "Setup" : "Sign in") : "Sign out"}
          </button>
        </div>
      </header>
      {account.unclaimed && (
        <p className="wrap">
          Server setup is incomplete. Ask your host to set OWNER_EMAIL to an
          existing account and redeploy.
        </p>
      )}
      {error ? (
        <main className="wrap">
          <p role="alert">{error}</p>
        </main>
      ) : !sites ? (
        <main className="wrap">Loading…</main>
      ) : server && account.owner ? (
        <main className="wrap">
          <h1>Server settings</h1>
          <form id="siteForm" onSubmit={savePolicy}>
            <article>
              <label className="toggle">
                Public registration
                <input
                  role="switch"
                  name="public_registration"
                  type="checkbox"
                  defaultChecked={account.public_registration}
                />
              </label>
              <p>
                When enabled, anyone can create an account. They still need a
                team invitation to access a website. Only the server owner can
                add websites.
              </p>
              <button className="black">Save changes</button>
            </article>
          </form>
        </main>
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
              {account.owner
                ? "Add your first website to start collecting analytics."
                : "Open an invitation link from your site admin to access a website."}
            </p>
            {account.owner && (
              <button
                className="black"
                id="create"
                onClick={() => select("new")}
              >
                Add website
              </button>
            )}
          </article>
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
