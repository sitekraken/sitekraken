import { followLink, routeEvent } from "./routes.js";

// Keep the selected link visible inside the mobile strip without moving the page.
export function settingsNav(form) {
  const workspace = form.closest(".workspace");
  const menu = workspace.querySelector("nav");
  const sections = Array.from(menu.querySelectorAll("a"), (link) => ({
    link,
    article: document.getElementById(link.hash.slice(1)),
  }));
  const controller = new AbortController();
  const { signal } = controller;
  let active, frame, selected, previousHash;
  function activate(section) {
    if (active === section) return;
    active?.link.removeAttribute("aria-current");
    active?.article.classList.remove("active-section");
    active = section;
    section.link.setAttribute("aria-current", "location");
    section.article.classList.add("active-section");
    const bounds = menu.getBoundingClientRect(),
      item = section.link.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right)
      menu.scrollLeft +=
        item.left - bounds.left - (bounds.width - item.width) / 2;
    if (item.top < bounds.top || item.bottom > bounds.bottom)
      menu.scrollTop +=
        item.top - bounds.top - (bounds.height - item.height) / 2;
  }
  function sync() {
    frame = 0;
    const bottom =
      scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const line = Math.min(135, Math.max(90, innerHeight * 0.18));
    const current = sections.findLast(
      (s) => s.article.getBoundingClientRect().top <= line,
    );
    // Several short sections may share the same final scroll position.
    if (bottom && selected && selected.article.getBoundingClientRect().top >= 0)
      return activate(selected);
    selected = null;
    activate(bottom ? sections.at(-1) : current || sections[0]);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }
  function navigate(section) {
    selected = section;
    activate(section);
    section.article.scrollIntoView({ block: "start" });
  }
  function fromHash() {
    if (location.pathname !== "/admin") return;
    const hash = location.hash;
    const section = sections.find((s) => s.link.hash === hash);
    if (section) navigate(section);
    else {
      if (previousHash && !hash) window.scrollTo(0, 0);
      schedule();
    }
    previousHash = hash;
  }
  for (const section of sections)
    section.link.addEventListener("click", followLink, { signal });
  window.addEventListener(routeEvent, fromHash, { signal });
  window.addEventListener("popstate", fromHash, { signal });
  window.addEventListener("scroll", schedule, { signal, passive: true });
  window.addEventListener("resize", schedule, { signal });
  window.addEventListener("hashchange", fromHash, { signal });
  const observer = new ResizeObserver(schedule);
  observer.observe(workspace);
  fromHash();
  return () => {
    controller.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
