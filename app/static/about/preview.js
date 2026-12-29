import { sample, chart, world, bounceRate } from "../charts.js";
const $ = (selector) => document.querySelector(selector);
const header = $(".marketing-header");
const menuButton = $(".mobile-nav-toggle");
const drawer = $(".mobile-nav-drawer");
const drawerLinks = $(".mobile-nav-links");
const mobileNav = matchMedia("(max-width: 760px)");
const mobileItems = header.querySelectorAll("[data-mobile-nav]");
function layoutNav() {
  if (mobileNav.matches) drawerLinks.append(...mobileItems);
  else {
    if (drawer.open) drawer.close();
    menuButton.before(...mobileItems);
  }
  menuButton.hidden = !mobileNav.matches;
}
layoutNav();
mobileNav.addEventListener("change", layoutNav);
menuButton.onclick = () => {
  drawer.showModal();
  menuButton.setAttribute("aria-expanded", "true");
};
$(".mobile-nav-close").onclick = () => drawer.close();
drawer.addEventListener("close", () => {
  menuButton.setAttribute("aria-expanded", "false");
});
drawer.addEventListener("click", (event) => {
  if (
    event.target === drawer &&
    event.clientX < drawer.getBoundingClientRect().left
  )
    drawer.close();
});
const jump = $(".jump");
const anchors = Array.from(jump.querySelectorAll("a"));
const widgetPages = $(".widget-pages");
const widgetStack = widgetPages.parentElement;
const widgetSteps = Array.from(
  widgetPages.querySelectorAll("a"),
  (link, index) => {
    const marker = $(link.hash);
    const card = marker.nextElementSibling;
    for (const element of [marker, card])
      element.style.setProperty("--widget-layer", index);
    return { link, marker, card };
  },
);
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let currentWidget = widgetPages.querySelector("[aria-current]");
let widgetTop = 0;
let headerHeight;
let layoutFrame, highlightFrame;
let lastScroll = Math.max(0, scrollY);
let widgetNavigation = false;

function updateHeader() {
  const y = Math.max(0, scrollY);
  const distance = y - lastScroll;
  if (widgetNavigation || y <= headerHeight) {
    lastScroll = y;
    if (y <= headerHeight) header.removeAttribute("data-hidden");
  } else if (Math.abs(distance) >= 8) {
    header.toggleAttribute(
      "data-hidden",
      distance > 0 && !header.querySelector(":focus-visible"),
    );
    lastScroll = y;
  }
}

header.addEventListener("focusin", ({ target }) => {
  if (target.matches(":focus-visible")) header.removeAttribute("data-hidden");
});
for (const { link } of widgetSteps) {
  link.addEventListener("click", () => {
    widgetNavigation = true;
    requestAnimationFrame(() => {
      lastScroll = Math.max(0, scrollY);
      widgetNavigation = false;
    });
  });
}

function layoutWidgets() {
  layoutFrame = 0;
  delete widgetStack.dataset.stacked;
  headerHeight = header.offsetHeight;
  document.body.style.setProperty(
    "--marketing-header-height",
    headerHeight + "px",
  );
  const jumpStyle = getComputedStyle(jump);
  const navTop =
    !jump.hidden && jumpStyle.position === "sticky"
      ? jump.offsetHeight + parseFloat(jumpStyle.top) + 12
      : 8;
  widgetTop = navTop + widgetPages.offsetHeight + 16;
  const height = Math.max(...widgetSteps.map(({ card }) => card.offsetHeight));
  widgetStack.style.setProperty("--widget-pages-top", navTop + "px");
  widgetStack.style.setProperty("--widget-card-top", widgetTop + "px");
  widgetStack.style.setProperty("--widget-card-height", height + "px");
  const lowestTop = innerHeight - height - (widgetSteps.length - 1) * 8 - 16;
  widgetStack.style.setProperty("--widget-bottom-limit", lowestTop + "px");
  if (motion.matches) widgetStack.dataset.stacked = "true";
  highlightWidget();
}

function scheduleWidgetLayout() {
  if (!layoutFrame) layoutFrame = requestAnimationFrame(layoutWidgets);
}

function highlightWidget() {
  const stacked = widgetStack.dataset.stacked === "true";
  const pinnedTop =
    widgetTop + (header.hasAttribute("data-hidden") ? 0 : headerHeight);
  const step =
    widgetSteps.findLast(
      ({ marker }, index) =>
        marker.getBoundingClientRect().top <=
        (stacked ? pinnedTop + 8 * index + 1 : innerHeight * 0.35),
    ) || widgetSteps[0];
  if (step.link === currentWidget) return;
  currentWidget?.removeAttribute("aria-current");
  currentWidget = step.link;
  currentWidget.setAttribute("aria-current", "location");
}
layoutWidgets();
const widgetLayout = new ResizeObserver(scheduleWidgetLayout);
for (const element of [
  header,
  jump,
  widgetPages,
  ...widgetSteps.flatMap(({ card }) => [...card.children]),
])
  widgetLayout.observe(element);
motion.addEventListener("change", scheduleWidgetLayout);
window.addEventListener("resize", scheduleWidgetLayout);
window.addEventListener("hashchange", highlightWidget);
window.addEventListener(
  "scroll",
  () => {
    if (highlightFrame) return;
    highlightFrame = requestAnimationFrame(() => {
      highlightFrame = 0;
      updateHeader();
      highlightWidget();
    });
  },
  { passive: true },
);
let current;
function highlight() {
  const active =
    anchors.findLast(
      (a) => $(a.hash).getBoundingClientRect().top <= innerHeight * 0.35,
    ) || anchors[0];
  if (active === current) return;
  current?.removeAttribute("aria-current");
  current = active;
  active.setAttribute("aria-current", "location");
  jump.scrollLeft =
    active.offsetLeft - (jump.clientWidth - active.clientWidth) / 2;
}
if (!jump.hidden) {
  highlight();
  window.addEventListener("scroll", highlight, { passive: true });
  window.addEventListener("resize", highlight);
}
// Animate once on entry. Content stays visible without motion or scripting.
if (
  "IntersectionObserver" in window &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches
) {
  const reveal = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("scroll-reveal");
      reveal.unobserve(entry.target);
    }
  });
  for (const block of document.querySelectorAll(
    "main section:not(.hero, .widget-card), .chapter, .providers",
  )) {
    if (block.getBoundingClientRect().top >= innerHeight) reveal.observe(block);
  }
}
let data, days;
function draw() {
  $("#graph").innerHTML = chart(data, days, $("#graph").clientWidth);
}
function show(n) {
  days = n;
  data = sample(n);
  const { views, pages, countries } = data.total[0];
  $("#totals").replaceChildren();
  for (const [title, value] of Object.entries({
    "Page views": views,
    "Bounce rate": bounceRate(data.bounce_days),
    "Distinct pages": pages,
    Countries: countries,
  })) {
    const item = document.createElement("div");
    item.innerHTML = title + "<b>" + value.toLocaleString("en-US") + "</b>";
    $("#totals").append(item);
  }
  for (const button of document.querySelectorAll("[data-days]"))
    button.setAttribute("aria-pressed", Number(button.dataset.days) === n);
  draw();
}
show(30);
for (const button of document.querySelectorAll("[data-days]"))
  button.onclick = () => show(Number(button.dataset.days));
new ResizeObserver(draw).observe($("#graph"));
for (const { n } of data.heat) {
  const cell = document.createElement("i");
  cell.style.opacity = 0.07 + (0.9 * n) / 90;
  $("#heat").append(cell);
}
const counts = new Map(data.country.map(({ label, n }) => [label, n]));
for (const [code, path] of world) {
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", path);
  shape.setAttribute("fill", "#00654e");
  shape.setAttribute(
    "opacity",
    counts.has(code)
      ? 0.34 + 0.66 * Math.sqrt(counts.get(code) / data.country[0].n)
      : 0.14,
  );
  shape.setAttribute("stroke", "#ddf7ed");
  $("#world").append(shape);
}
const ratings = document.querySelectorAll("#rating button");
for (const button of ratings) {
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => {
    for (const item of ratings)
      item.setAttribute("aria-pressed", item === button);
  };
}
for (const button of document.querySelectorAll("[data-mode]")) {
  button.onclick = () =>
    button.setAttribute(
      "aria-pressed",
      $(".reader p").classList.toggle(button.dataset.mode),
    );
}

const topics = {
  path: [
    "Which pages got the most views?",
    "The home page led with 38% of views. Pricing came next at 24%.",
  ],
  ref: [
    "Where did traffic come from?",
    "Direct accounted for 43% of views. Google was the largest named referrer at 32%.",
  ],
  device: [
    "Which device size was most common?",
    "Desktop accounted for 61% of views. Mobile and tablet widths made up the remaining 39%.",
  ],
};
const chat = $(".conversation");
const example = sample(30);
function ask(key) {
  const [question, answer] = topics[key];
  $("#question").textContent = question;
  $("#insight").textContent = answer;
  $("#breakdown").replaceChildren();
  const rows = example[key].slice(0, 3);
  for (const row of rows) {
    const bar = document.createElement("div");
    const count = document.createElement("b");
    count.textContent = row.n.toLocaleString("en-US");
    bar.append(row.label, count);
    bar.style.setProperty("--width", (row.n / rows[0].n) * 100 + "%");
    $("#breakdown").append(bar);
  }
  for (const button of document.querySelectorAll("[data-topic]"))
    button.setAttribute("aria-pressed", button.dataset.topic === key);
}
function play() {
  chat.classList.remove("play");
  void chat.offsetWidth;
  chat.classList.add("play");
}
ask("path");
for (const button of document.querySelectorAll("[data-topic]")) {
  button.onclick = () => {
    ask(button.dataset.topic);
    play();
  };
}
const codingPrompt = $("#prompt-text").textContent.trim().replace(/\s+/g, " ");
for (const link of document.querySelectorAll("[data-prompt-link]")) {
  const url = new URL(link.href);
  url.searchParams.set("q", codingPrompt);
  link.href = url.href;
}
$("#copy-prompt").onclick = async () => {
  try {
    await navigator.clipboard.writeText(codingPrompt);
    $("#copy-status").textContent = "Copied";
  } catch {
    $("#copy-status").textContent =
      "Select the prompt above and copy it manually.";
  }
};
