// Keep the native control as the form value and fallback.
let next = 0;
export function enhance(select) {
  if (select.hidden) return select.sync();
  if (!HTMLElement.prototype.showPopover) return;
  const button = document.createElement("button"),
    list = document.createElement("div");
  button.type = "button";
  button.className = "picker";
  list.className = "options";
  list.id = "menu-" + ++next;
  list.popover = "auto";
  list.setAttribute("role", "listbox");
  button.setAttribute("aria-controls", list.id);
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  select.hidden = true;
  select.after(button, list);
  const label =
    select.getAttribute("aria-label") ||
    select.parentElement.firstChild.textContent;
  let current = 0;
  function sync() {
    const name = select.selectedOptions[0]?.textContent || "";
    button.textContent = name.length > 28 ? name.slice(0, 27) + "…" : name;
    button.title = name;
    button.setAttribute("aria-label", label + " · " + name);
    list.setAttribute("aria-label", label);
  }
  select.sync = sync;
  sync();
  function show() {
    if (list.matches(":popover-open")) return list.hidePopover();
    select.onfocus?.();
    list.replaceChildren();
    Array.from(select.options).forEach((option, index) => {
      const el = document.createElement("div");
      el.textContent = option.textContent;
      el.setAttribute("role", "option");
      el.setAttribute("aria-selected", option.selected);
      el.tabIndex = -1;
      el.onclick = (e) => {
        e.preventDefault();
        list.hidePopover();
        button.focus({ preventScroll: true });
        select.selectedIndex = index;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        sync();
      };
      list.append(el);
    });
    const r = button.getBoundingClientRect(),
      width = Math.min(innerWidth - 24, Math.max(204, r.width));
    const below =
      innerHeight - r.bottom > Math.min(260, 44 * list.children.length);
    Object.assign(list.style, {
      width: width + "px",
      left: Math.max(12, Math.min(innerWidth - width - 12, r.left)) + "px",
      top: below ? r.bottom + 5 + "px" : "auto",
      bottom: below ? "auto" : innerHeight - r.top + 5 + "px",
      maxHeight:
        Math.min(300, (below ? innerHeight - r.bottom : r.top) - 12) + "px",
    });
    // Ignore deferred scroll events that did not move this picker.
    list.anchorMoved = () => {
      const now = button.getBoundingClientRect();
      return Math.abs(now.top - r.top) > 1 || Math.abs(now.left - r.left) > 1;
    };
    list.showPopover();
    button.setAttribute("aria-expanded", "true");
    current = select.selectedIndex;
    list.children[current]?.focus();
  }
  list.ontoggle = () =>
    button.setAttribute("aria-expanded", list.matches(":popover-open"));
  button.onclick = show;
  button.onkeydown = (e) => {
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };
  list.onkeydown = (e) => {
    const count = list.children.length;
    switch (e.key) {
      case "ArrowDown":
        current = (current + 1) % count;
        break;
      case "ArrowUp":
        current = (current + count - 1) % count;
        break;
      case "Home":
        current = 0;
        break;
      case "End":
        current = count - 1;
        break;
      case " ":
      case "Enter":
        e.preventDefault();
        list.children[current].click();
        return;
      case "Tab":
        list.hidePopover();
        button.focus();
        return;
      case "Escape":
        list.hidePopover();
        button.focus();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (list.matches(":popover-open")) list.children[current].focus();
  };
}
for (const event of ["resize", "scroll"])
  window.addEventListener(
    event,
    (e) => {
      const list = document.querySelector(".options:popover-open");
      if (
        list &&
        !list.contains(e.target) &&
        (event === "resize" || list.anchorMoved())
      )
        list.hidePopover();
    },
    true,
  );
