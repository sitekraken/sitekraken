import { toast } from "./forms.js";
import { esc } from "./charts.js";

export async function team({ api, key, modal }) {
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
        `<div class="member"><span>${esc(p.email)}</span><small>${p.role}</small><button type="button" data-revoke="${esc(p.email)}">Revoke</button></div>`,
    )
    .join("");
  modal(
    "Site members",
    `<p>Admins manage settings and members. Viewers can read reports and feedback.</p>
 <form><label>Email address<input name="email" type="email" required></label>
 <label>Access<select name="role">${options("viewer")}</select></label>
 <button class="black">Create invitation</button></form>
 <h3>Members</h3>${rows}${invites ? "<h3>Pending invitations</h3>" + invites : ""}`,
    async (f) => {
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
    },
  );
  async function change(path, method, data) {
    try {
      await api(endpoint + "/" + path, method, data);
      await team({ api, key, modal });
      toast(
        method === "PUT"
          ? "Role updated"
          : path.startsWith("invite?")
            ? "Invitation revoked"
            : "Member removed",
      );
    } catch (e) {
      document.querySelector("#error").textContent = e.message;
    }
  }
  document
    .querySelectorAll("[data-account]")
    .forEach(
      (el) =>
        (el.onchange = () =>
          change(el.dataset.account, "PUT", { role: el.value })),
    );
  document.querySelectorAll("[data-remove]").forEach(
    (el) =>
      (el.onclick = () => {
        if (confirm("Remove this person from the site?"))
          change(el.dataset.remove, "DELETE");
      }),
  );
  document
    .querySelectorAll("[data-revoke]")
    .forEach(
      (el) =>
        (el.onclick = () =>
          change(
            "invite?email=" + encodeURIComponent(el.dataset.revoke),
            "DELETE",
          )),
    );
}
