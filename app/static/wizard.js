import { validate } from "./forms.js";
// Reuse the settings form so the wizard and editor save identical site configs.
export function websiteWizard(form) {
  const fields = form.elements;
  const workspace = form.closest(".workspace");
  workspace.classList.add("wizard");
  document.title = "Add website · SiteKraken";
  const nav = workspace.querySelector("nav");
  nav.setAttribute("aria-label", "Website setup");
  const steps = ["Website", "Privacy", "Modules", "Review"];
  nav.innerHTML = steps
    .map(
      (name, i) =>
        `<button type="button"><span>${i + 1}</span>${name}</button>`,
    )
    .join("");
  const bar = form.querySelector(".savebar");
  bar.insertAdjacentHTML(
    "beforebegin",
    '<article id="review"><h2>Review website</h2><p>You can change these settings later. After creation, copy the tracking script to your website.</p><dl></dl></article>',
  );
  bar
    .querySelector("a")
    .insertAdjacentHTML(
      "afterend",
      '<button type="button" id="back">Back</button><button type="button" id="skip">Skip to review</button>',
    );
  const next = bar.querySelector(".black"),
    back = bar.querySelector("#back"),
    skip = bar.querySelector("#skip");
  const byId = (id) => form.querySelector("#" + id);
  const review = byId("review");
  const articles = Array.from(form.querySelectorAll("article"));
  const origins = fields.origins;
  origins.placeholder = "https://example.org\nhttps://www.example.org";
  byId("general").querySelector("p").textContent =
    "Enter one origin per line, including https:// and any port. Leave blank to block tracking until you add an origin.";
  const name = fields.namedItem("name");
  const modules = ["accessibility", "feedback", "alert"];
  for (const id of modules) {
    const article = byId(id);
    const details = document.createElement("div");
    details.className = "module-fields";
    const toggle = article.querySelector(".toggle");
    while (toggle.nextSibling) details.append(toggle.nextSibling);
    article.append(details);
  }
  let step = 0,
    previous = 0;
  function display() {
    const visible = [
      ["general"],
      ["privacy"],
      [...modules, "connection"],
      ["review"],
    ][step];
    for (const article of articles)
      article.hidden = !visible.includes(article.id);
    byId("banner").hidden =
      step !== 1 || !fields.cookies.checked || !fields.banner.checked;
    fields.banner.closest("label").hidden = !fields.cookies.checked;
    for (const id of modules)
      byId(id).querySelector(".module-fields").hidden = !fields[id].checked;
  }
  function summary() {
    const list = review.querySelector("dl");
    list.replaceChildren();
    const row = (key, value) => {
      const term = document.createElement("dt"),
        desc = document.createElement("dd");
      term.textContent = key;
      desc.textContent = value;
      list.append(term, desc);
    };
    row("Website", name.value);
    row("Allowed origins", origins.value.trim() || "None · tracking blocked");
    row(
      "Cookie recognition",
      !fields.cookies.checked
        ? "Off"
        : fields.banner.checked
          ? "After consent"
          : "Immediately on load",
    );
    for (const key of [
      "clicks",
      "journeys",
      "accessibility",
      "feedback",
      "alert",
      "mcp",
    ]) {
      const control = fields[key];
      row(
        control.closest("label").textContent.trim(),
        control.checked
          ? key === "feedback"
            ? fields.rating_enabled.checked
              ? "On · 1 to " + fields.rating_scale.value
              : "On · Text only"
            : "On"
          : "Off",
      );
    }
  }
  function go(index, initial = false) {
    if (index === 3) previous = step;
    step = index;
    display();
    if (step === 3) summary();
    Array.from(nav.children).forEach((button, i) => {
      button.disabled = i > step;
      if (i === step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    back.hidden = !step;
    skip.hidden = step === 0 || step === 3;
    next.textContent = ["Continue", "Continue", "Review", "Create website"][
      step
    ];
    byId("status").textContent = "";
    if (!initial) {
      const heading = form.querySelector("article:not([hidden]) h2");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      workspace.scrollIntoView({ block: "start" });
    }
  }
  Array.from(nav.children).forEach(
    (button, i) =>
      (button.onclick = () => {
        if (i < step) go(i);
      }),
  );
  back.onclick = () => go(step === 3 ? previous : step - 1);
  skip.onclick = () => {
    if (validate(form)) go(3);
  };
  form.addEventListener("reveal-field", (event) => {
    const section = event.target.closest("article")?.id;
    go(
      section === "general"
        ? 0
        : ["privacy", "banner"].includes(section)
          ? 1
          : 2,
    );
  });
  form.addEventListener("change", (e) => {
    if (e.target.type !== "checkbox") return;
    if (!fields.cookies.checked) fields.banner.checked = false;
    for (const key of modules) {
      if (fields[key].checked) continue;
      for (const input of byId(key).querySelectorAll(
        ".module-fields input[required]",
      )) {
        if (!input.value.trim()) input.value = input.defaultValue;
      }
      const file = byId(key).querySelector("[type=file]");
      if (!file.validity.valid) {
        file.value = "";
        file.setCustomValidity("");
      }
    }
    display();
  });
  form.addEventListener("submit", (event) => {
    if (step === 3) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    go(step + 1);
  });
  go(0, true);
}
