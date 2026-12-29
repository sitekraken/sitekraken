import { useSyncExternalStore } from "react";

export const routeEvent = "sk-route";

function subscribe(update) {
  window.addEventListener(routeEvent, update);
  window.addEventListener("popstate", update);
  window.addEventListener("hashchange", update);
  return () => {
    window.removeEventListener(routeEvent, update);
    window.removeEventListener("popstate", update);
    window.removeEventListener("hashchange", update);
  };
}

export function useLocation() {
  return new URL(useSyncExternalStore(subscribe, () => location.href));
}

export function navigate(href, { replace = false } = {}) {
  const url = new URL(href, location.href);
  if (url.href !== location.href) {
    if (replace) history.replaceState(history.state, "", url);
    else history.pushState(null, "", url);
  }
  window.dispatchEvent(new Event(routeEvent));
}

// Keep normal browser behavior for opening links in another tab or window.
export function followLink(event, open = navigate) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
      event.ctrlKey || event.altKey || event.shiftKey) return false;
  event.preventDefault();
  open(event.currentTarget.href);
  return true;
}

export const dashboardUrl = (site) => site ? "/?site=" + encodeURIComponent(site) : "/";
export const adminUrl = (site) => "/admin?site=" + encodeURIComponent(site);
