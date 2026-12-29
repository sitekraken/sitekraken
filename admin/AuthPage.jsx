import React, { useEffect, useState, useRef } from "react";
import { api } from "./api.js";
import { bindValidation, showFailure } from "../app/static/forms.js";

export function AuthPage({ policy, invitation, onLogin }) {
  const { setup } = policy;
  const [register, setRegister] = useState(Boolean(setup || invitation));
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const form = useRef(null),
    status = useRef(null);
  const title = setup
    ? "Create owner account"
    : register
      ? "Create account"
      : "Sign in";
  useEffect(() => {
    document.title = title + " · SiteKraken";
    bindValidation(form.current, status.current);
    if (sessionStorage.getItem("sk-expired")) {
      sessionStorage.removeItem("sk-expired");
      status.current.textContent =
        "Your session expired. Sign in again to continue.";
    }
    form.current.elements.email.focus({ preventScroll: true });
  }, [title]);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (register && invitation && !setup) data.invitation = invitation;
    setBusy(true);
    try {
      const result = await api(
        register ? "register" : "session",
        "POST",
        data,
        "",
      );
      sessionStorage.setItem("sk-session", result.token);
      if (setup) location.replace("/settings?site=new");
      else await onLogin(result.site);
    } catch (error) {
      if (form.current) showFailure(error, form.current, status.current);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <img src="/logos/kraken-small.svg" alt="" />
          <span className="wordmark">SiteKraken</span>
        </div>
        <h1 id="auth-title">{title}</h1>
        {setup ? (
          <p>Set up your SiteKraken server and add your first website.</p>
        ) : invitation ? (
          <p>Use the email address your site admin invited.</p>
        ) : null}
        <form key={title} ref={form} noValidate onSubmit={submit}>
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="username"
              autoCapitalize="none"
              required
            />
          </label>
          <label htmlFor="password">Password</label>
          <div className="auth-password">
            <input
              id="password"
              type={visible ? "text" : "password"}
              name="password"
              minLength={12}
              maxLength={256}
              autoComplete={register ? "new-password" : "current-password"}
              required
            />
            <button
              type="button"
              aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}
            >
              {visible ? "Hide" : "Show"}
            </button>
          </div>
          {register && <p>Use at least 12 characters.</p>}
          {setup && (
            <>
              <label>
                Setup key
                <input
                  type="password"
                  name="registration_key"
                  autoComplete="off"
                  required
                />
              </label>
              <p>
                Find REGISTRATION_KEY in your server environment or .env file.
              </p>
            </>
          )}
          <div className="field-error" role="alert" ref={status} />
          <button type="submit" className="black" disabled={busy}>
            {busy ? "Please wait…" : title}
          </button>
        </form>
        {!setup && invitation && (
          <button
            className="auth-switch"
            id={register ? "switchAuth" : "register"}
            disabled={busy}
            onClick={() => {
              setVisible(false);
              setRegister(!register);
            }}
          >
            {register
              ? "Already have an account? Sign in"
              : "Create an account"}
          </button>
        )}
      </section>
    </main>
  );
}
