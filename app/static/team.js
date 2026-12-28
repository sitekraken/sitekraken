import { enhance } from "./select.js";
import { toast, bindValidation, showFailure } from "./forms.js";
import { esc } from "./charts.js";

export async function team({ api, key, modal, panel }) {
  const endpoint = "team/" + key;
  const { members, pending, me } = await api(endpoint);
  const options = (role) =>
    ["viewer", "admin"]
      .map(
        (r) =>
          `<option value="${r}" ${role === r ? "selected" : ""}>${r === "admin" ? "Admin" : "Viewer"}</option>`,
      )
      .join("");
  const rows = members
    .map(
      (m) =>
        `<div class="member"><span>${esc(m.email)}</span>${m.owner ? "<small>Owner</small>" : me === m.id ? "<small>Admin · You</small>" : `<select aria-label="Role for ${esc(m.email)}" data-account="${m.id}">${options(m.role)}</select><button type="button" data-remove="${m.id}">Remove</button>`}</div>`,
    )
    .join("");
  const invites = pending
    .map(
      (p) =>
        `<div class="member"><span>${esc(p.email)}</span><select aria-label="Invitation role for ${esc(p.email)}" data-invite="${esc(p.email)}">${options(p.role)}</select><button type="button" data-revoke="${esc(p.email)}">Revoke</button></div>`,
    )
    .join("");
  panel.innerHTML = `<p>Admins manage settings and members. Viewers can read reports and feedback. Role changes save immediately. Pending invitations keep their original links.</p>
 <form><label>Email address<input name="email" type="email" required></label>
 <label>Access<select name="role">${options("viewer")}</select></label>
 <button class="black">Create invitation</button><span role="alert" class="field-error"></span></form>
 <h3>Members</h3>${rows}${invites ? "<h3>Pending invitations</h3>" + invites : ""}`;
  panel.querySelectorAll("select").forEach(enhance);
  const form = panel.querySelector("form"),
    error = form.querySelector("[role=alert]");
  bindValidation(form, error);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const button = form.querySelector("button.black");
    button.disabled = true;
    try {
      const { code } = await api(endpoint, "POST", Object.fromEntries(f));
      const link = location.origin + "/#invite=" + code;
      modal(
        "Invitation ready",
        `<p>Share this single-use link directly with ${esc(f.get("email"))}. It expires in 7 days. No email has been sent.</p><pre>${esc(link)}</pre><button id="copyInvite" class="black">Copy link</button>`,
      );
      document.querySelector("#copyInvite").onclick = async (e) => {
        const b = e.currentTarget;
        try {
          await navigator.clipboard.writeText(link);
          toast("Invitation link copied");
        } catch {
          b.textContent = "Select and copy the link above";
        }
      };
      team({ api, key, modal, panel }).catch(() => {
        error.textContent = "Reload to refresh pending invitations.";
      });
    } catch (err) {
      showFailure(err, form, error);
    } finally {
      button.disabled = false;
    }
  };
  async function remove(path) {
    try {
      await api(endpoint + "/" + path, "DELETE");
      await team({ api, key, modal, panel });
      toast(
        path.startsWith("invite?") ? "Invitation revoked" : "Member removed",
      );
    } catch (e) {
      toast(e.message);
    }
  }
  for (const el of panel.querySelectorAll("[data-account],[data-invite]")) {
    el.onchange = async () => {
      const email = el.dataset.invite;
      const control = el.hidden ? el.nextElementSibling : el;
      control.disabled = true;
      try {
        await api(
          endpoint + "/" + (email ? "invite" : el.dataset.account),
          "PUT",
          { role: el.value, ...(email ? { email } : {}) },
        );
        for (const option of el.options)
          option.defaultSelected = option.selected;
        toast(email ? "Invitation role updated" : "Role updated");
      } catch (e) {
        el.value = Array.from(el.options).find(
          (option) => option.defaultSelected,
        ).value;
        el.sync?.();
        toast(e.message);
      } finally {
        control.disabled = false;
      }
    };
  }
  panel.querySelectorAll("[data-remove]").forEach(
    (el) =>
      (el.onclick = () => {
        if (confirm("Remove this person from the site?"))
          remove(el.dataset.remove);
      }),
  );
  panel
    .querySelectorAll("[data-revoke]")
    .forEach(
      (el) =>
        (el.onclick = () =>
          remove("invite?email=" + encodeURIComponent(el.dataset.revoke))),
    );
}
