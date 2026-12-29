import { fieldError } from "./forms.js";
import { alertColors } from "./banner.js";
export async function imagePNG(file, crop = false) {
  if (
    file.size > 2097152 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const scale =
      96 / (crop ? Math.min : Math.max)(bitmap.width, bitmap.height);
    const width = bitmap.width * scale;
    const height = bitmap.height * scale;
    canvas
      .getContext("2d")
      .drawImage(bitmap, (96 - width) / 2, (96 - height) / 2, width, height);
    return canvas.toDataURL().split(",")[1];
  } finally {
    bitmap.close();
  }
}

export function appearance(site, type) {
  const name = type + "_icon",
    value = site[name] || "";
  const iconLabel =
    {
      global_widget: "Website tools",
      banner_preferences: "Cookie settings",
      alert: "alert banner",
      alert_info: "info banner",
      alert_warning: "warning banner",
    }[type] || type;
  const fallback = {
    banner_preferences: "#ffffff",
    ...alertColors,
  };
  const color = site[type + "_color"] || fallback[type] || "#182641";
  return `<fieldset class="appearance" data-widget="${type}">
    <legend>${type.startsWith("alert") ? "Banner appearance" : "Button appearance"}</legend>
    <div class="row"><span class="preview" style="background:${color}"><img alt="" src="${value ? "data:image/png;base64," + value : defaultIcon(type)}"></span>
    <label>Color <input type="color" name="${type}_color" value="${color}"></label>
    <button type="button" class="reset-icon">Reset icon</button></div>
    <label class="icon-drop">
      <input type="file" aria-label="Upload ${iconLabel} icon" accept="image/png,image/jpeg,image/webp">
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
      <span><b>Choose an icon</b> or drop it here</span>
      <span class="icon-help">PNG, JPEG or WebP · up to 2 MB</span>
    </label>
    <span class="icon-status" role="status">${value ? "Custom icon selected" : ""}</span>
    <input type="hidden" name="${name}" value="${value}">
    </fieldset>`;
}
function defaultIcon(type) {
  if (type === "global_widget") return "/toolbox.svg";
  if (type === "alert") return "/alert-icon.svg";
  if (type === "alert_info") return "/alert-info.svg";
  if (type === "alert_warning") return "/alert-warning.svg";
  if (type === "banner_preferences") return "/cookie-icon.svg";
  return type === "feedback"
    ? "/message-square-text.svg"
    : "/person-standing.svg";
}
export function bindAppearance(form) {
  const alertType = form.elements.namedItem("alert_type");
  if (alertType) {
    const sync = () =>
      form.querySelectorAll("[data-alert-style]").forEach((section) => {
        section.hidden = section.dataset.alertStyle !== alertType.value;
      });
    alertType.addEventListener("change", sync);
    sync();
  }
  for (const box of form.querySelectorAll(".appearance")) {
    const type = box.dataset.widget,
      color = box.querySelector("[type=color]"),
      file = box.querySelector("[type=file]"),
      icon = box.querySelector("[type=hidden]"),
      img = box.querySelector("img"),
      drop = box.querySelector(".icon-drop"),
      status = box.querySelector(".icon-status");
    let revision = 0;
    function previewColor() {
      const channels = color.value
        .slice(1)
        .match(/../g)
        .map((hex) => {
          const value = parseInt(hex, 16) / 255;
          return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
        });
      img.parentElement.style.background = color.value;
      img.parentElement.dataset.light =
        channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 >
        0.179;
    }
    color.oninput = previewColor;
    previewColor();
    function update(value, message = "") {
      status.textContent = message;
      icon.value = value;
      img.src = value ? "data:image/png;base64," + value : defaultIcon(type);
      file.setCustomValidity("");
      fieldError(file, "");
      icon.dispatchEvent(new Event("input", { bubbles: true }));
    }
    box.querySelector("button").onclick = () => {
      revision++;
      file.value = "";
      update("");
    };
    file.onchange = () => upload(file.files);
    drop.ondragover = (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      drop.classList.add("dragging");
    };
    drop.ondragleave = (event) => {
      if (!drop.contains(event.relatedTarget))
        drop.classList.remove("dragging");
    };
    drop.ondrop = (event) => {
      event.preventDefault();
      drop.classList.remove("dragging");
      upload(event.dataTransfer.files);
    };
    async function upload(files) {
      const selected = files[0],
        count = files.length;
      file.value = "";
      if (!selected) return;
      const current = ++revision;
      status.textContent = "Processing image…";
      file.setCustomValidity("Processing image…");
      try {
        if (count !== 1) throw Error();
        const value = await imagePNG(selected);
        if (current === revision) update(value, selected.name);
      } catch {
        if (current === revision) {
          status.textContent = "";
          file.setCustomValidity(
            count !== 1
              ? "Drop one icon at a time."
              : "Choose a valid PNG, JPEG or WebP up to 2 MB.",
          );
          fieldError(file, file.validationMessage);
        }
      }
    }
  }
}
