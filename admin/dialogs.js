import { bindValidation, showFailure, toast } from "../app/static/forms.js";
import { present } from "../app/static/modal.js";
import { esc } from "../app/static/charts.js";
import { enhance } from "../app/static/select.js";
import { api } from "./api.js";
const $ = (s) => document.querySelector(s);
const dialog = $("dialog"),
  content = $("#content");
export function modal(title, html, submit) {
  $("#title").textContent = title;
  $("#error").textContent = "";
  content.innerHTML = html;
  content.scrollTop = 0;
  content.querySelectorAll("select").forEach(enhance);
  if (submit) bindValidation($("#content form"), $("#error"));
  if (submit)
    $("#content form").onsubmit = async (e) => {
      e.preventDefault();
      const btn = $("#content form button.black");
      btn.disabled = true;
      try {
        await submit(new FormData(e.target));
      } catch (err) {
        if (e.target.isConnected) showFailure(err, e.target, $("#error"));
        else
          modal("Could not load websites", "<p>" + esc(err.message) + "</p>");
      } finally {
        btn.disabled = false;
      }
    };
  present(dialog);
}
$("#close").onclick = () => dialog.close();

export function login(onLogin, register = false, invitation, policy = {}) {
  const setup = policy.setup;
  const canSwitch = !setup && (invitation || policy.public_registration);
  const title = setup
    ? "Create owner account"
    : register
      ? "Create account"
      : "Sign in";
  modal(
    title,
    `<form>${invitation ? "<p>Use the email address your site administrator invited.</p>" : ""}
 <label>Email address<input type="email" name="email" autocomplete="email" required autofocus></label>
 <label>Password<input name="password" type="password" minlength="12" maxlength="256" autocomplete="${register ? "new" : "current"}-password" required></label>
 ${register ? "<p>Use at least 12 characters.</p>" : ""}
 ${setup ? '<label>Setup key<input type="password" name="registration_key" autocomplete="off" required></label><p>Use REGISTRATION_KEY from your server environment.</p>' : ""}
 <button class="black">${title}</button></form>${canSwitch ? `<button id="switchAuth">${register ? "Already registered? Sign in" : "Create an account"}</button>` : ""}`,
    async (f) => {
      const result = await api(
        register ? "register" : "session",
        "POST",
        {
          ...Object.fromEntries(f),
          ...(register && invitation ? { invitation } : {}),
        },
        "",
      );

      sessionStorage.setItem("sk-session", result.token);
      if (setup) {
        location.replace("/settings?site=new");
        return;
      }
      dialog.close();
      await onLogin(result.site);
      if (!dialog.open) toast(register ? "Account created" : "Signed in");
    },
  );
  if (canSwitch)
    $("#switchAuth").onclick = () =>
      login(onLogin, !register, invitation, policy);
}
export function install(site) {
  const tag = `<script defer src="${location.origin}/tracker.js" data-site="${site}"></script>`;
  modal(
    "Install SiteKraken",
    `<p>Add your website origin in Settings, then paste this into the head of each page.</p><pre>${esc(tag)}</pre><button class="black" id="copy">Copy script</button><p>Use a public HTTPS address for production. Localhost only works on this computer.</p>`,
  );
  $("#copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(tag);
      $("#error").textContent = "";
      toast("Tracking script copied");
    } catch {
      $("#error").textContent = "Select the script and copy it manually.";
    }
  };
}
