import { fieldError } from "./forms.js";
export function appearance(site, type) {
  const name = type + "_icon",
    value = site[name] || "";
  const color = site[type + "_color"] || "#182641";
  return `<fieldset class="appearance" data-widget="${type}">
    <legend>Button appearance</legend>
    <div class="row"><span class="preview" style="background:${color}"><img alt="" src="${value ? "data:image/png;base64," + value : defaultIcon(type)}"></span>
    <label>Color <input type="color" name="${type}_color" value="${color}"></label>
    <button type="button">Reset icon</button></div>
    <label>Custom icon<input type="file" accept="image/png,image/jpeg,image/webp"></label>
    <input type="hidden" name="${name}" value="${value}">
    <small>PNG, JPEG or WebP · up to 2 MB</small></fieldset>`;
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
      img = box.querySelector("img");
    color.oninput = () => (img.parentElement.style.background = color.value);
    function update(value) {
      icon.value = value;
      img.src = value ? "data:image/png;base64," + value : defaultIcon(type);
      file.setCustomValidity("");
      fieldError(file, "");
    }
    box.querySelector("button").onclick = () => {
      file.value = "";
      update("");
    };
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.setCustomValidity("Processing image…");
      try {
        if (
          selected.size > 2097152 ||
          !["image/png", "image/jpeg", "image/webp"].includes(selected.type)
        )
          throw Error();
        const bitmap = await createImageBitmap(selected);
        if (selected !== file.files[0]) {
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
        update(canvas.toDataURL().split(",")[1]);
      } catch {
        if (selected === file.files[0]) {
          file.setCustomValidity(
            "Choose a valid PNG, JPEG or WebP under 2 MB.",
          );
          fieldError(file, file.validationMessage);
        }
      }
    };
  }
}
