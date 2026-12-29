import { reports as explanations, anchor } from "./reports.js";
function info(title, modal) {
  const button = document.createElement("button");
  button.className = "report-info";
  button.type = "button";
  button.setAttribute("aria-label", "About " + title);
  button.setAttribute("aria-haspopup", "dialog");
  button.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="8"/><path stroke-linecap="round" d="M10 9v5M10 6v.1"/></svg>';
  button.onclick = () =>
    modal(
      title,
      `<p>${explanations[title]}</p><a class="report-learn-more" href="${new URL("./docs/", import.meta.url).href}#${anchor(title)}">Learn more <span aria-hidden="true">→</span></a>`,
    );
  return button;
}
export function addReportInfo(reports, modal) {
  for (const label of reports.querySelectorAll("h2,.metric span")) {
    const title = label.textContent.trim();
    if (Object.hasOwn(explanations, title)) label.append(info(title, modal));
  }
  reports.querySelector(".trend")?.append(info("Traffic over time", modal));
}
export function liveInfo(badge, modal) {
  badge.after(info("Live viewers", modal));
}
