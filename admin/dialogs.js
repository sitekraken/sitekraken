import { bindValidation, showFailure, toast } from "../app/static/forms.js";
import { present } from "../app/static/modal.js";
import { esc } from "../app/static/charts.js";
import { adminUrl, followLink, navigate } from "./routes.js";
import { enhance } from "../app/static/select.js";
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

export function install(site) {
  const tag = `<script defer src="${location.origin}/tracker.js" data-site="${site}"></script>`;
  const generalUrl = adminUrl(site) + "#general";
  modal(
    "Install SiteKraken",
    `<pre>${esc(tag)}</pre><button class="black" id="copy">Copy script</button><p>Open <a href="${generalUrl}" id="install-origins">Admin → General</a>, enter your website’s origin in <b>Allowed origins</b>, and click <b>Save changes</b>. Then paste the script into the <code>&lt;head&gt;</code> of each page you want to track.</p><p>Use a public HTTPS address for production. Localhost only works on this computer.</p>`,
  );
  $("#install-origins").onclick = (event) =>
    followLink(event, (href) => {
      dialog.close();
      queueMicrotask(() => navigate(href));
    });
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
