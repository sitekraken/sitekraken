import { esc } from "./charts.js";
import { bannerCopy } from "./banner.js";
export function editor(s) {
  return `<label>Heading<input name="banner_title" maxlength="100" value="${esc(s.banner_title || "")}"></label>
 <label>Message<textarea rows="4" name="banner_message" maxlength="800">${esc(s.banner_message || "")}</textarea></label>
 <div class="caption-fields"><label>Decline button<input name="banner_decline" maxlength="32" value="${esc(s.banner_decline || "")}"></label>
 <label>Allow button<input name="banner_allow" maxlength="32" value="${esc(s.banner_allow || "")}"></label></div>
 <div class="row caption-heading"><h3>Preview</h3><button id="defaultBanner" type="button">Reset text</button></div>
 <div class="banner-preview"><b></b><p></p><div class="row"><span></span><span></span></div></div>
 <p>Empty fields use the default wording. This banner appears when cookies and “Ask before setting cookies” are both enabled. Saved visitor choices remain in effect.</p>`;
}
export function bindBanner(form) {
  const preview = form.querySelector(".banner-preview");
  const fields = form.elements;
  const targets = {
    banner_title: "b",
    banner_message: "p",
    banner_decline: "span:first-child",
    banner_allow: "span:last-child",
  };
  function draw() {
    const defaults = bannerCopy({ clicks: fields.clicks.checked });
    for (const [key, selector] of Object.entries(targets)) {
      fields[key].placeholder = defaults[key];
      preview.querySelector(selector).textContent =
        fields[key].value.trim() || defaults[key];
    }
  }
  form.querySelector("#defaultBanner").onclick = () => {
    for (const key of Object.keys(targets)) fields[key].value = "";
    form.dispatchEvent(new Event("input"));
  };
  form.addEventListener("input", draw);
  draw();
}
