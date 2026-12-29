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

import { adminUrl, dashboardUrl, followLink, navigate, useLocation } from "./routes.js";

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
  const [error, setError] = useState("");
  const url = useLocation();
  const settings = url.pathname === "/admin";
  const requested = url.searchParams.get("site");
  const creating = settings && requested === "new";
  const invitation = new URLSearchParams(url.hash.slice(1)).get("invite");
  const saved = requested === "new" ? sessionStorage.getItem("sk-site") :
    requested || sessionStorage.getItem("sk-site");
  const site = sites && (Object.hasOwn(sites, saved) ? saved : Object.keys(sites)[0]);
  const config = sites?.[site];
  const admin = config?.role === "admin";
  const dashboardHref = dashboardUrl(site);
  const allowed = !settings || (creating ? account.owner : admin);
  const ready = sites !== null;

  useLayoutEffect(() => {
    if (!account.theme) return;
    document.documentElement.dataset.theme = account.theme;
    sessionStorage.setItem("sk-theme", account.theme);
  }, [account.theme]);

  useLayoutEffect(() => {
    if (!ready) return;
    if (!allowed) {
      navigate(dashboardHref, { replace: true });
      return;
    }
    if (site) sessionStorage.setItem("sk-site", site);
    if (!location.hash) window.scrollTo(0, 0);
  }, [ready, allowed, settings, creating, site, dashboardHref]);

  useEffect(() => {
    setMenuOpen(false);
  }, [url.pathname, url.search, url.hash]);

  useEffect(() => {
    if (!admin || settings || url.searchParams.get("install") !== "1") return;
    const next = new URL(location.href);
    next.searchParams.delete("install");
    navigate(next, { replace: true });
    install(site);
    toast("Website created");
  }, [admin, settings, site, url.search]);

  async function enter(selected, firstSetup = false) {
    const credential = session.token;
    const entry = new URL(location.href);
    const invite = new URLSearchParams(entry.hash.slice(1)).get("invite");
    const profile = await api("account");
    if (invite && !selected) {
      try {
        selected = (await api("join", "POST", { code: invite })).id;
      } catch (e) {
        if (credential !== session.token) return;
        modal("Invitation unavailable", "<p>" + esc(e.message) + "</p>");
      }
    }
    const configs = await api("sites");
    if (credential !== session.token) return;
    if (firstSetup) navigate(adminUrl("new"), { replace: true });
    else if (selected) navigate(dashboardUrl(selected), { replace: true });
    else if (invite) {
      entry.hash = "";
      entry.searchParams.delete("join");
      navigate(entry, { replace: true });
    }
    setAccount(profile);
    setSites(configs);
    setError("");
  }

  async function start() {
    const credential = session.token;
    setError("");
    try {
      if (credential) await enter();
      else setPolicy(await api("registration"));
    } catch (e) {
      if (credential === session.token) setError(e.message);
    }
  }

  function leave() {
    session.clear();
    delete document.documentElement.dataset.theme;
    document.querySelector("dialog[open]")?.close();
    setSites(null);
    setAccount({});
    setPolicy(null);
    navigate("/", { replace: true });
    start();
  }

  useEffect(() => {
    window.addEventListener("sk-session-expired", leave);
    start();
    return () => window.removeEventListener("sk-session-expired", leave);
  }, []);

  function select(id) {
    if (id === "new" || settings) {
      navigate(adminUrl(id));
      return;
    }
    const next = new URL(location.href);
    if (!next.searchParams.has("site") && site) {
      next.searchParams.set("site", site);
      navigate(next, { replace: true });
    }
    next.searchParams.set("site", id);
    navigate(next);
  }

  function siteCreated(id, value, active) {
    setSites((current) => current && { ...current, [id]: value });
    if (!active) return;
    navigate(dashboardUrl(id), { replace: true });
    install(id);
    toast("Website created");
  }

  async function signOut() {
    const credential = session.token;
    try {
      await api("session", "DELETE");
    } catch {
      // Clear the local session even if the server is unavailable.
    } finally {
      if (session.token === credential) leave();
    }
  }

  function followNav(event) {
    if (followLink(event)) setMenuOpen(false);
  }
  if (!sites) {
    if (error)
      return (
        <main className="auth-page">
          <section className="auth-card">
            <p role="alert">{error}</p>
            <button className="black" onClick={start}>
              Try again
            </button>
          </section>
        </main>
      );
    if (policy)
      return (
        <AuthPage key={invitation} policy={policy} invitation={invitation} onLogin={enter} />
      );
    return (
      <main className="auth-page" role="status">
        Loading SiteKraken…
      </main>
    );
  }
  if (!allowed) return null;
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
          <a href={dashboardHref} onClick={followNav} aria-label="SiteKraken dashboard">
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
              onClick={followNav}
              aria-current={!settings ? "page" : undefined}
            >
              <img src="/chart-no-axes-combined.svg" alt="" />
              Dashboard
            </a>
            {admin && !creating && (
              <>
                <a
                  id="settings"
                  href={adminUrl(site)}
                  onClick={followNav}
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
          key={creating ? "new" : site}
          id={creating ? "new" : site}
          config={creating ? undefined : config}
          owner={account.owner}
          overviewHref={dashboardHref}
          onCreate={siteCreated}
          onSave={(value) => setSites((current) => current && { ...current, [site]: value })}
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
