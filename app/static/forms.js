const required = {
  name: "Enter a website name.",
  email: "Enter an email address.",
  password: "Enter your password.",
  prompt: "Enter a question for the feedback form.",
  label: "Enter a label for the feedback button.",
};
const emailHelp = "Enter a valid email address, such as alex@example.org.";
let serial = 0;
const errors = new WeakMap();

export function fieldError(field, message) {
  let hint = errors.get(field);
  if (!hint && !message) return;
  if (!hint) {
    hint = document.createElement("span");
    hint.id = "field-error-" + ++serial;
    hint.className = "field-error";
    hint.setAttribute("role", "alert");
    (field.closest("label") || field).after(hint);
    errors.set(field, hint);
  }
  hint.textContent = message;
  hint.hidden = !message;
  if (message) {
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", hint.id);
  } else {
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
  }
}

function origins(field) {
  const entries = field.value.trim().split(/\s+/).filter(Boolean);
  if (entries.length > 50) return "Use at most 50 allowed origins.";
  const normalized = new Set();
  for (const [index, value] of entries.entries()) {
    const prefix = "Origin " + (index + 1) + " — ";
    if (!/^https?:\/\//i.test(value))
      return prefix + "include http:// or https:// before the host.";
    if (value.includes("*"))
      return prefix + "list each host separately without wildcards.";
    if (!/^https?:\/\/[^/?#@*\\\s]+\/?$/i.test(value))
      return (
        prefix +
        "use just the scheme, host and optional port, such as https://example.org."
      );
    try {
      const url = new URL(value);
      if (url.origin.length > 255)
        return prefix + "use 255 characters or fewer.";
      normalized.add(url.origin);
    } catch {
      return (
        prefix +
        "check the hostname and port, for example http://localhost:5500."
      );
    }
  }
  field.value = [...normalized].join("\n");
  return "";
}

function issue(field) {
  if (field.validity.customError) return field.validationMessage;
  if (field.name === "origins") return origins(field);
  if (field.type === "text" && field.required) field.value = field.value.trim();
  if (field.validity.valueMissing)
    return required[field.name] || "Complete this field.";
  if (
    field.type === "email" &&
    (field.validity.typeMismatch ||
      !field.value.split("@").at(-1).includes("."))
  )
    return emailHelp;
  if (field.name === "password" && Array.from(field.value).length < 12)
    return "Use at least 12 characters for your password.";
  return field.validity.valid ? "" : "Check this value and try again.";
}

export function validate(form) {
  let first;
  for (const field of form.elements) {
    if (
      !field.willValidate ||
      field.closest("[hidden]") ||
      field.tagName === "BUTTON"
    )
      continue;
    const message = issue(field);
    fieldError(field, message);
    if (message) first ??= field;
  }
  first?.focus();
  return !first;
}

export function bindValidation(form, status, inputRoot = form) {
  form.noValidate = true;
  inputRoot.addEventListener("input", (e) => {
    if (e.target !== form && e.target.form !== form) return;
    fieldError(e.target, "");
    status.textContent = "";
  });
  form.addEventListener(
    "submit",
    (e) => {
      status.textContent = "";
      if (!validate(form)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
}

export function showFailure(error, form, status) {
  const field = form.elements.namedItem(error.field || "");
  if (field && field.type !== "hidden" && !field.hidden) {
    field.dispatchEvent(new Event("reveal-field", { bubbles: true }));
    if (!field.closest("[hidden]")) {
      fieldError(field, error.message);
      field.focus();
      return;
    }
  }
  status.textContent = error.message;
}

let timeout;
export function toast(message) {
  const host = document.querySelector("dialog[open]") || document.body;
  let note = document.querySelector(".toast");
  if (!note) {
    note = document.createElement("div");
    note.className = "toast";
    note.setAttribute("role", "status");
  }
  host.append(note);
  note.textContent = message;
  clearTimeout(timeout);
  timeout = setTimeout(() => note.remove(), 3200);
}
