import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Dashboard, Info, Picker } from "./Reports.jsx";
import { Settings } from "./Settings.jsx";
import { api, session } from "./api.js";
import { AuthPage } from "./AuthPage.jsx";
import { AccountMenu } from "./AccountMenu.jsx";
import { modal, install } from "./dialogs.js";
import { esc } from "../app/static/charts.js";
import { toast } from "../app/static/forms.js";

const settings = location.pathname === "/admin";
const params = new URLSearchParams(location.search);
const creating = settings && params.get("site") === "new";
const invitation = new URLSearchParams(location.hash.slice(1)).get("invite");

function Live({ site }) {
  const [count, set] = useState();
  useEffect(() => {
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef(null);
  const [policy, setPolicy] = useState(null);
  const [account, setAccount] = useState({});
  const [sites, setSites] = useState(null);
  const [site, setSite] = useState("");
  const [error, setError] = useState("");
  const config = sites?.[site],
    admin = config?.role === "admin";
  const dashboardHref = site ? "/?site=" + encodeURIComponent(site) : "/";
  useLayoutEffect(() => {
    if (!account.theme) return;
    document.documentElement.dataset.theme = account.theme;
    sessionStorage.setItem("sk-theme", account.theme);
  }, [account.theme]);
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
      (creating ? !profile.owner : configs[id]?.role !== "admin")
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
  useEffect(() => {
    const start = session.token ? enter() : api("registration").then(setPolicy);
    start.catch((e) => setError(e.message));
  }, []);
  function select(id) {
    if (id === "new") {
      location.assign("/admin?site=new");
      return;
    }
    sessionStorage.setItem("sk-site", id);
    if (settings) location.assign("/admin?site=" + encodeURIComponent(id));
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
  if (!sites) {
    if (error)
      return (
        <main className="auth-page">
          <section className="auth-card">
            <p role="alert">{error}</p>
            <button className="black" onClick={() => location.reload()}>
              Try again
            </button>
          </section>
        </main>
      );
    if (policy)
      return (
        <AuthPage policy={policy} invitation={invitation} onLogin={enter} />
      );
    return (
      <main className="auth-page" role="status">
        Loading SiteKraken…
      </main>
    );
  }
  return (
    <>
      <header
        className="admin-header"
        onKeyDown={(event) => {
          if (
            event.key !== "Escape" ||
            !menuOpen ||
            !menuToggle.current?.offsetWidth
          )
            return;
          setMenuOpen(false);
          menuToggle.current.focus();
        }}
      >
        <div className="wrap row">
          <a href={dashboardHref} aria-label="SiteKraken dashboard">
            <strong>
              <img
                className="brand-mark"
                src="/logos/kraken-small.svg"
                alt=""
              />
              <span className="wordmark">SiteKraken</span>
            </strong>
          </a>
          <button
            type="button"
            className="admin-menu-toggle"
            ref={menuToggle}
            aria-controls="admin-actions"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path
                d={
                  menuOpen ? "M6 6l12 12M18 6L6 18" : "M4 6h16M4 12h16M4 18h16"
                }
              />
            </svg>
            Menu
          </button>
          {config && !creating && (
            <div className="admin-site">
              <span className="site-divider" aria-hidden="true" />
              <Picker id="sites" label="Website" value={site} onChange={select}>
                {Object.entries(sites).map(([id, s]) => (
                  <option key={id} value={id}>
                    {s.name}
                  </option>
                ))}
                {account.owner && <option value="new">+ Add website</option>}
              </Picker>
              <Live key={site} site={site} />
            </div>
          )}
          <nav
            id="admin-actions"
            className="admin-actions"
            data-open={menuOpen}
            aria-label="Dashboard navigation"
          >
            <a
              href={dashboardHref}
              aria-current={!settings ? "page" : undefined}
            >
              <img src="/chart-no-axes-combined.svg" alt="" />
              Dashboard
            </a>
            {admin && !creating && (
              <>
                <a
                  id="settings"
                  href={"/admin?site=" + encodeURIComponent(site)}
                  aria-current={settings ? "page" : undefined}
                >
                  <img src="/settings-2.svg" alt="" />
                  Admin
                </a>
                <button
                  id="install"
                  onClick={() => {
                    if (menuOpen && menuToggle.current?.offsetWidth) {
                      setMenuOpen(false);
                      menuToggle.current.focus();
                    }
                    install(site);
                  }}
                >
                  <img src="/code-xml.svg" alt="" />
                  Install
                </button>
              </>
            )}
          </nav>
          <AccountMenu
            account={account}
            update={(fields) =>
              setAccount((current) => ({ ...current, ...fields }))
            }
            signOut={signOut}
          />
        </div>
      </header>
      {account.unclaimed && (
        <p className="wrap">
          Server setup is incomplete. Ask your host to set OWNER_EMAIL to an
          existing account and redeploy.
        </p>
      )}
      {settings ? (
        <Settings
          id={creating ? "new" : site}
          config={creating ? undefined : config}
          onSave={(value) => setSites({ ...sites, [site]: value })}
        />
      ) : config ? (
        <Dashboard site={site} config={config} loadReport={api} />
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
