import { reports, anchor } from "../reports.js";
const glossary = document.querySelector("#glossary");
for (const [title, description] of Object.entries(reports)) {
  const heading = document.createElement("h3"),
    text = document.createElement("p");
  heading.id = anchor(title);
  heading.textContent = title;
  text.textContent = description;
  glossary.append(heading, text);
}
document.getElementById(location.hash.slice(1))?.scrollIntoView();

const menu = document.querySelector(".guide aside");
const sections = Array.from(menu.querySelectorAll("a"), (link) => ({
  link,
  heading: document.getElementById(link.hash.slice(1)),
}));
let active;
function highlight(section) {
  if (active === section) return;
  active?.link.removeAttribute("aria-current");
  active?.heading.classList.remove("active-section");
  active = section;
  section.link.setAttribute("aria-current", "location");
  section.heading.classList.add("active-section");
  // Move only the navigation strip, leaving the article scroll position intact.
  const box = menu.getBoundingClientRect();
  const item = section.link.getBoundingClientRect();
  if (item.left < box.left || item.right > box.right)
    menu.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
  if (item.top < box.top || item.bottom > box.bottom)
    menu.scrollTop += item.top - box.top - (box.height - item.height) / 2;
}
function syncSection() {
  const bottom =
    scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const line = Math.min(135, Math.max(90, innerHeight * 0.18));
  const current = sections.findLast(
    ({ heading }) => heading.getBoundingClientRect().top <= line,
  );
  highlight(bottom ? sections.at(-1) : current || sections[0]);
}
for (const section of sections) {
  section.link.addEventListener("click", (event) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
      highlight(section);
  });
}
let pending = false;
function scheduleSync() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    syncSection();
  });
}
window.addEventListener("scroll", scheduleSync, { passive: true });
window.addEventListener("resize", scheduleSync);
window.addEventListener("hashchange", scheduleSync);
window.addEventListener("pageshow", scheduleSync);
syncSection();
