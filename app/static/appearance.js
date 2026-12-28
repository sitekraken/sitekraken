import { fieldError } from "./forms.js";
export function appearance(site, type) {
  const name = type + "_icon",
    value = site[name] || "";
  const color = site[type + "_color"] || "#182641";
  return `<fieldset class="appearance" data-widget="${type}">
    <legend>Button appearance</legend>
    <div class="row"><span class="preview" style="background:${color}"><img alt="" src="${value ? "data:image/png;base64," + value : defaultIcon(type)}"></span>
    <label>Color <input type="color" name="${type}_color" value="${color}"></label>
    <button type="button" class="reset-icon">Reset icon</button></div>
    <label class="icon-drop">
      <input type="file" aria-label="Upload ${type} icon" accept="image/png,image/jpeg,image/webp">
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
      <span><b>Choose an icon</b> or drop it here</span>
      <span class="icon-help">PNG, JPEG or WebP · up to 2 MB</span>
    </label>
    <span class="icon-status" role="status">${value ? "Custom icon selected" : ""}</span>
    <input type="hidden" name="${name}" value="${value}">
    </fieldset>`;
}
function defaultIcon(type) {
  return type === "feedback"
    ? "/message-square-text.svg"
    : "/person-standing.svg";
}
export function bindAppearance(form) {
  for (const box of form.querySelectorAll(".appearance")) {
    const type = box.dataset.widget,
      color = box.querySelector("[type=color]"),
      file = box.querySelector("[type=file]"),
      icon = box.querySelector("[type=hidden]"),
      img = box.querySelector("img"),
      drop = box.querySelector(".icon-drop"),
      status = box.querySelector(".icon-status");
    let revision = 0;
    color.oninput = () => (img.parentElement.style.background = color.value);
    function update(value, message = "") {
      status.textContent = message;
      icon.value = value;
      img.src = value ? "data:image/png;base64," + value : defaultIcon(type);
      file.setCustomValidity("");
      fieldError(file, "");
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
        if (
          count !== 1 ||
          selected.size > 2097152 ||
          !["image/png", "image/jpeg", "image/webp"].includes(selected.type)
        )
          throw Error();
        const bitmap = await createImageBitmap(selected);
        if (current !== revision) {
          bitmap.close();
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 96;
        const ratio = 96 / Math.max(bitmap.width, bitmap.height),
          w = bitmap.width * ratio,
          h = bitmap.height * ratio;
        canvas
          .getContext("2d")
          .drawImage(bitmap, (96 - w) / 2, (96 - h) / 2, w, h);
        bitmap.close();
        update(canvas.toDataURL().split(",")[1], selected.name);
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
