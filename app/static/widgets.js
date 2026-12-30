import { present } from "./modal.js";
import { alertColors, bannerCopy } from "./banner.js";
const css = `
:host{all:initial;position:relative;z-index:2147483646;font:15px/1.45 system-ui,sans-serif;color:#151a24}
:host([data-sk-top-alert]){display:block;width:100%;grid-column:1/-1}
*{box-sizing:border-box}
button,textarea{font:inherit;color:inherit;border:1px solid #d7dde5;background:white;border-radius:12px;padding:11px;cursor:pointer}
button{display:flex;align-items:center;justify-content:center;gap:8px;font-weight:550}
button:hover{box-shadow:inset 0 0 0 2px currentColor}
:focus-visible{outline:3px solid #2469f0;outline-offset:3px}
svg,img{width:23px;height:23px;flex:none}
nav,section,.tab,.guide{position:fixed}
.tools-launcher{min-width:44px;min-height:44px;border-radius:24px;background:var(--accent);color:var(--ink);border:0;padding:8px 12px;max-width:calc(100vw - 36px);overflow-wrap:anywhere;box-shadow:0 4px 16px #12192729}
.tools-launcher .default-toolbox{filter:var(--toolbox-filter,none)}
.tools-launcher[hidden],.tools-panel[hidden]{display:none}
.tools-panel{position:absolute;bottom:calc(100% + 8px);inset-inline-start:0;display:grid;gap:4px;width:max-content;max-width:calc(100vw - 36px);padding:6px;border:1px solid #d7dde5;border-radius:14px;background:white;box-shadow:0 6px 32px #12192729}
nav[data-side=right] .tools-panel{inset-inline-start:auto;inset-inline-end:0}
.tools-panel button{justify-content:flex-start;text-align:start;white-space:normal;overflow-wrap:anywhere;min-height:44px;border:0;padding:8px 12px;border-radius:8px;box-shadow:none}
.tools-panel button:hover{background:#f0f3f9;box-shadow:none}
nav{bottom:18px;display:flex;gap:10px;align-items:center}
.trigger,.primary,header{background:var(--accent);color:var(--ink);border:0}
.trigger,section,dialog{box-shadow:0 6px 32px #12192729}
.site-alert{position:fixed;inset-inline:0;z-index:2;background:var(--accent);color:var(--ink);box-shadow:0 3px 16px #12192729;max-height:25dvh;overflow:auto;overscroll-behavior:contain}
.site-alert[data-side=top]{position:relative;width:100%;padding-top:env(safe-area-inset-top);box-shadow:0 0 0 100vmax var(--accent);clip-path:inset(0 -100vmax)}
.site-alert[data-side=bottom]{bottom:var(--cookie-banner-height,0px);padding-bottom:env(safe-area-inset-bottom)}
.site-alert-content{display:flex;align-items:flex-start;justify-content:flex-start;gap:10px;padding:12px max(4vw,16px);white-space:pre-line;text-align:left}
.site-alert img{object-fit:contain}
.cookie-settings{order:1;min-width:44px;min-height:44px;background:var(--accent);color:var(--ink);border-radius:24px;box-shadow:0 4px 16px #12192729;font-size:13px;padding:8px 14px}
.cookie-settings[hidden]{display:none}
.cookie-settings img{width:20px;height:20px}
.cookie-settings.icon-only{padding:0;width:44px}
.tools-panel .cookie-settings{background:white;color:#151a24;width:auto;padding:8px 12px}
.themed-icon{filter:var(--widget-icon-filter,none)}
.access{border-radius:50%;height:58px;width:58px;border:2px solid white}
.access :is(svg,img){width:34px;height:34px}
.tab{top:50%;transform:translateY(-50%);writing-mode:vertical-rl;max-height:65vh;padding:18px 11px;letter-spacing:.35px}
.tab span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.right{right:0;border-radius:12px 0 0 12px}
.left{left:0;border-radius:0 12px 12px 0}
.left span{transform:rotate(180deg)}
section,dialog{background:white;color:#161b26;width:min(430px,94vw);border-radius:21px;border:0;padding:0;font:inherit;max-height:92dvh;overflow:auto;overscroll-behavior:contain}
section{width:100%;bottom:0;inset-inline:0;border-radius:0;border-top:1px solid #ddd;padding:20px max(4vw,16px) calc(20px + env(safe-area-inset-bottom));max-height:68dvh;z-index:2}
section:not([hidden]){display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}
section>div:first-child{flex:1 1 450px}
section p{margin:5px 0;white-space:pre-line}
section label{display:block;margin-top:8px}
section input{accent-color:#111}
section .row{flex:none;max-width:100%;margin:0;flex-wrap:wrap}
section button{min-width:100px;max-width:100%;overflow-wrap:anywhere}
dialog{--widget-surface:#fff;background:var(--accent);isolation:isolate}
dialog[open]{display:flex;flex-direction:column;overflow:hidden}
dialog :is(main,form){min-height:0;overflow:auto;overscroll-behavior:contain;background:var(--widget-surface);scrollbar-color:#a2acba transparent;scrollbar-width:thin}
nav,section,.site-alert{scrollbar-color:#a2acba transparent;scrollbar-width:thin}
@supports not (scrollbar-width:thin){
  dialog :is(main,form)::-webkit-scrollbar,section::-webkit-scrollbar,.site-alert::-webkit-scrollbar{width:8px;height:8px}
  dialog :is(main,form)::-webkit-scrollbar-thumb,section::-webkit-scrollbar-thumb,.site-alert::-webkit-scrollbar-thumb{border:2px solid transparent;border-radius:999px;background:#a2acba;background-clip:padding-box}
}
@media(forced-colors:active){dialog :is(main,form),nav,section,.site-alert{scrollbar-color:auto}}
dialog :is(header,footer){flex:none}
dialog header h2{max-height:25dvh;overflow:auto}
@media(max-width:540px){section:not([hidden]){gap:8px}section .row{width:100%}section button{flex:1}}
dialog::backdrop{background:#0c14205c;backdrop-filter:blur(3px)}
@media(min-width:481px){dialog.drawer[data-side=left]{margin:auto auto auto 14px}}
dialog.drawer{--widget-surface:#f4f6fa;margin:auto 14px auto auto}
header,footer,.row{display:flex;gap:10px;align-items:center}
header{padding:10px 14px 10px 20px}
footer{padding:12px 20px;background:var(--widget-surface);border-top:1px solid #dce2ec}
h2,h3,p{margin:0;overflow-wrap:anywhere}
h2{font-size:20px;letter-spacing:-.5px;line-height:1.3;flex:1}
h3{font-size:15px;margin:18px 0 10px}
h3:first-child{margin-top:0}
.close{flex:none;margin-left:auto;background:transparent;border:0;border-radius:10px;width:44px;height:44px;padding:0}
.close:hover{background:color-mix(in srgb,currentColor 12%,transparent);box-shadow:none}
.close:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
main{padding:18px 20px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.tile{flex-direction:column;position:relative;font-size:13px;line-height:1.25;min-height:92px;padding:10px 4px}
.tile[aria-pressed=true],.rating:is([aria-pressed=true],[data-filled=true]){background:var(--accent);color:var(--ink);border-color:transparent}
.tile[aria-pressed=true]:after{content:'✓';position:absolute;top:4px;right:7px}
small{font-size:12px;color:#586174;margin-left:auto;overflow-wrap:anywhere}
.widget-brand,.widget-brand a{display:inline-flex;align-items:center;gap:5px}
.widget-brand a{color:inherit;text-underline-offset:3px}
.widget-brand img{width:16px;height:16px}
textarea{width:100%;height:125px;resize:vertical;cursor:text;margin:8px 0;font-size:16px}
.rating-range{display:grid;grid-template-columns:1fr 1fr;gap:12px;color:#515a6a;font-size:13px;margin:-4px 0 18px;overflow-wrap:anywhere}
.rating-range span:last-child{text-align:right}
.row.ratings{display:grid;grid-template-columns:repeat(var(--columns),minmax(24px,1fr));gap:3px;overflow-x:auto}
.rating{padding:10px 2px;min-width:0;min-height:44px}
.rating:focus-visible{outline-offset:-3px}
.rating svg{width:16px;height:16px}
.rating[data-filled=true] svg{fill:currentColor}
form .row,section .row{margin:12px 0}
dialog .feedback-form{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.feedback-form footer{flex-direction:column;align-items:stretch}
.feedback-form footer button{width:100%}
.feedback-form footer button[hidden]{display:none}
.feedback-form .widget-brand{margin-inline:auto;text-align:center}
[role=alert]{color:#a21822}
.guide{left:0;right:0;height:4px;background:#ffb900;pointer-events:none;top:50%;box-shadow:0 0 1px #222}
@media(max-width:480px){dialog.drawer{margin:auto}header{padding-inline:14px 10px}footer,main{padding:14px}.grid{gap:6px}.tile{font-size:12px}.row{gap:5px}}
`;
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
function button(parent, label, click, cls) {
  const b = add(parent, "button", label, cls);
  b.type = "button";
  b.onclick = click;
  return b;
}
function icon(el, name) {
  el.insertAdjacentHTML("afterbegin", icons[name]);
}
function addBrand(footer, name = "SiteKraken", href) {
  const brand = name?.trim();
  if (!brand) return;
  const builtIn = brand === "SiteKraken";
  const container = add(footer, "small", "", "widget-brand");
  const url = href ?? (builtIn ? "https://sitekraken.com" : "");
  let content = container;
  if (url) {
    try {
      const destination = new URL(url);
      if (
        ["http:", "https:"].includes(destination.protocol) &&
        !destination.username &&
        !destination.password
      ) {
        content = add(container, "a");
        content.href = destination.href;
        content.target = "_blank";
        content.rel = "noopener noreferrer";
      }
    } catch {}
  }
  if (builtIn) {
    const image = add(content, "img");
    image.src = new URL("./logos/kraken-roundel.svg", import.meta.url).href;
    image.alt = "";
    image.referrerPolicy = "no-referrer";
  }
  content.append(document.createTextNode(brand));
}
function theme(el, color) {
  const light = color
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  el.style.setProperty("--accent", color);
  el.style.setProperty(
    "--ink",
    light[0] * 0.2126 + light[1] * 0.7152 + light[2] * 0.0722 > 0.179
      ? "#101010"
      : "white",
  );
}
export function mount({
  usage,
  config,
  url,
  id,
  read,
  set,
  visitor,
  updateTracking,
  privateMode,
  post,
}) {
  const host = add(document.body, "div");
  host.dataset.skControls = "";
  const root = host.attachShadow({ mode: "open" });
  add(root, "style", css);
  const nav = add(root, "nav");
  const side = config.accessibility_side === "right" ? "right" : "left";
  nav.style[side] = "18px";
  const grouped = config.global_widget_button;
  nav.dataset.side = side;
  const toolsPanel = grouped ? add(nav, "div", "", "tools-panel") : null;
  const launcher = grouped
    ? button(nav, "", toggleTools, "tools-launcher")
    : null;
  if (launcher) {
    const label = config.global_widget_label?.trim();
    launcher.setAttribute("aria-label", label || "Website tools");
    theme(launcher, config.global_widget_color || "#182641");
    if (launcher.style.getPropertyValue("--ink") === "white")
      launcher.style.setProperty("--toolbox-filter", "invert(1)");
    const image = add(launcher, "img");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    function showToolbox() {
      image.onerror = () => {
        image.remove();
        if (!label) add(launcher, "span", "Website tools");
      };
      image.className = "default-toolbox";
      image.src = new URL("/toolbox.svg", url);
    }
    if (config.global_widget_icon) {
      image.onerror = showToolbox;
      image.src = new URL("/icons/" + id + "/global_widget.png", url);
    } else {
      showToolbox();
    }
    if (label) add(launcher, "span", label);
    nav.append(toolsPanel);
    launcher.hidden = true;
    toolsPanel.hidden = true;
    toolsPanel.id = "sk-website-tools";
    launcher.setAttribute("aria-controls", toolsPanel.id);
    launcher.setAttribute("aria-expanded", "false");
    nav.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || toolsPanel.hidden) return;
      setToolsOpen(false);
      launcher.focus({ preventScroll: true });
    });
  }
  function toggleTools() {
    setToolsOpen(toolsPanel.hidden);
  }
  function setToolsOpen(open) {
    if (!launcher) return;
    toolsPanel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
  }
  function syncLauncher() {
    if (!launcher) return;
    launcher.hidden = !toolsPanel.querySelector("button:not([hidden])");
    if (launcher.hidden) setToolsOpen(false);
  }
  function trigger(type, label, cls, symbol) {
    const b = button(
      toolsPanel || (type === "feedback" ? root : nav),
      "",
      null,
      grouped ? "" : "trigger " + cls,
    );
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-haspopup", "dialog");
    if (!grouped) theme(b, config[type + "_color"]);
    const draw = (el) => {
      if (!config[type + "_icon"]) return icon(el, symbol);
      const img = add(el, "img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => {
        img.remove();
        icon(el, symbol);
      };
      img.src = new URL("/icons/" + id + "/" + type + ".png", url);
    };
    draw(b);
    if (grouped || type === "feedback") add(b, "span", label);
    const dialog = add(root, "dialog");
    theme(dialog, config[type + "_color"]);
    const head = add(dialog, "header");
    draw(head);
    const title = add(head, "h2", label);
    title.id = type + "-title";
    dialog.setAttribute("aria-labelledby", title.id);
    const close = button(head, "", () => dialog.close(), "close");
    close.setAttribute("aria-label", "Close");
    icon(close, "x");
    dialog.onclick = (e) => {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          dialog.close();
      }
    };
    const metric = type === "feedback" ? "feedback_widget" : "accessibility";
    b.onclick = () => {
      const body = dialog.querySelector("main");
      if (body) body.scrollTop = 0;
      setToolsOpen(false);
      present(dialog);
      usage(metric, "Opened");
    };
    dialog.addEventListener("close", () => usage(metric, "Closed"));
    dialog.onclose = () => (launcher || b).focus({ preventScroll: true });
    return { dialog, title };
  }
  function addWidgetIcon(parent, key, defaultFile, invert) {
    const image = add(parent, "img");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    function showDefault() {
      image.onerror = () => image.remove();
      image.className = "themed-icon";
      if (invert) image.style.setProperty("--widget-icon-filter", "invert(1)");
      image.src = new URL(defaultFile, url);
    }
    if (config[key + "_icon"]) {
      image.onerror = showDefault;
      image.src = new URL("/icons/" + id + "/" + key + ".png", url);
    } else {
      showDefault();
    }
  }

  const alert =
    config.alert && config.alert_text
      ? add(root, "aside", "", "site-alert")
      : null;
  if (alert) {
    alert.dataset.side = config.alert_side === "bottom" ? "bottom" : "top";
    if (alert.dataset.side === "top") {
      host.dataset.skTopAlert = "";
      document.body.prepend(host);
    }
    alert.setAttribute("aria-label", "Announcement");
    const type = {
      info: { key: "alert_info", icon: "/alert-info.svg" },
      warning: {
        key: "alert_warning",
        icon: "/alert-warning.svg",
      },
    }[config.alert_type] || {
      key: "alert",
      icon: "/alert-icon.svg",
    };
    theme(alert, config[type.key + "_color"] || alertColors[type.key]);
    const content = add(alert, "div", "", "site-alert-content");
    addWidgetIcon(
      content,
      type.key,
      type.icon,
      alert.style.getPropertyValue("--ink") === "white",
    );
    add(content, "p", config.alert_text);
  }
  let cookiePanel;
  const requiresConsent = config.banner && !privateMode;
  if (requiresConsent) {
    const panel = add(root, "section");
    cookiePanel = panel;
    const text = add(panel, "div");
    const copy = bannerCopy(config);
    const heading = add(text, "h2", copy.banner_title);
    heading.id = "sk-cookie-title";
    heading.tabIndex = -1;
    panel.id = "sk-cookie-banner";
    panel.setAttribute("aria-labelledby", heading.id);
    add(text, "p", copy.banner_message);
    const row = add(panel, "div", "", "row");
    const preferencesLabel = config.banner_preferences_label?.trim();
    const preferences = button(
      toolsPanel || nav,
      "",
      openPreferences,
      preferencesLabel ? "cookie-settings" : "cookie-settings icon-only",
    );
    preferences.setAttribute("aria-controls", panel.id);
    preferences.setAttribute(
      "aria-label",
      preferencesLabel || "Cookie settings",
    );
    if (!grouped)
      theme(preferences, config.banner_preferences_color || "#ffffff");
    addWidgetIcon(
      preferences,
      "banner_preferences",
      "/cookie-icon.svg",
      !grouped && preferences.style.getPropertyValue("--ink") === "white",
    );
    if (preferencesLabel) add(preferences, "span", preferencesLabel);
    let openedFromButton = false;
    function openPreferences(event) {
      openedFromButton = event?.currentTarget === preferences;
      panel.hidden = false;
      preferences.hidden = true;
      setToolsOpen(false);
      syncLauncher();
      heading.focus({ preventScroll: true });
    }
    function choose(allow) {
      try {
        set("choice", allow ? "yes" : "no");
        if (allow) visitor();
        else set("id", "");
      } catch {}
      panel.hidden = true;
      preferences.hidden = false;
      syncLauncher();
      if (openedFromButton)
        (launcher || preferences).focus({ preventScroll: true });
      openedFromButton = false;
      updateTracking();
      if (allow) usage("consent", "Allowed");
    }
    button(row, copy.banner_decline, () => choose(false));
    button(row, copy.banner_allow, () => choose(true));
    window.addEventListener("sitekraken:consent", openPreferences);
    panel.hidden = hasSavedChoice();
    preferences.hidden = !panel.hidden;
    function hasSavedChoice() {
      try {
        const choice = read("choice");
        return choice === "yes" || choice === "no";
      } catch {
        return false;
      }
    }
  }
  const bottomAlert = alert?.dataset.side === "bottom" ? alert : null;
  if (cookiePanel || bottomAlert) {
    const observer = new ResizeObserver(() => {
      const cookieHeight = cookiePanel?.offsetHeight ?? 0;
      bottomAlert?.style.setProperty(
        "--cookie-banner-height",
        cookieHeight + "px",
      );
      const occupied = cookieHeight + (bottomAlert?.offsetHeight ?? 0);
      nav.style.bottom = occupied
        ? occupied + 16 + "px"
        : "calc(16px + env(safe-area-inset-bottom))";
    });
    if (cookiePanel) observer.observe(cookiePanel);
    if (bottomAlert) observer.observe(bottomAlert);
  }
  if (config.accessibility) {
    const { dialog } = trigger(
      "accessibility",
      "Accessibility",
      "access",
      "person-standing",
    );
    dialog.dataset.side = side;
    accessibility(root, dialog, config, usage);
  }
  if (config.feedback) {
    const { dialog, title } = trigger(
      "feedback",
      config.label,
      "tab " + config.side,
      "message-square-text",
    );
    title.textContent = config.prompt;
    feedback(dialog, config, post, (label) => usage("feedback_widget", label));
  }
  syncLauncher();
}
function feedback(dialog, config, post, track) {
  const {
    brand,
    brand_url: brandUrl,
    rating_min: minimum = 1,
    rating_scale: scale = 5,
    rating_style: style = "numbers",
  } = config;
  const stars = style === "stars";
  const enabled = config.rating_enabled !== false;
  const form = add(dialog, "form", "", "feedback-form");
  const main = add(form, "main");
  const fields = add(main, "div");
  let rating = 0;
  const choices = [];
  function selectRating(value) {
    rating = value;
    choices.forEach((choice, index) => {
      const score = minimum + index;
      choice.setAttribute("aria-pressed", value === score);
      if (stars) choice.dataset.filled = value >= score;
    });
  }
  if (enabled) {
    const low = config.rating_low?.trim() || "Very poor";
    const high = config.rating_high?.trim() || "Excellent";
    add(fields, "p", "Rate your experience (optional)");
    const row = add(fields, "div", "", "row ratings");
    row.style.setProperty("--columns", scale - minimum + 1);
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `Rate from ${minimum}, ${low}, to ${scale}, ${high}`);
    for (let n = minimum; n <= scale; n++) {
      const b = button(
        row,
        stars ? "" : String(n),
        () => {
          track("Rating clicked");
          selectRating(rating === n ? 0 : n);
        },
        "rating",
      );
      b.setAttribute("aria-label", n + " out of " + scale);
      b.setAttribute("aria-pressed", "false");
      if (stars) {
        icon(b, "star");
        b.title = b.getAttribute("aria-label");
      }
      choices.push(b);
    }
    const range = add(fields, "div", "", "rating-range");
    add(range, "span", `${minimum} · ${low}`);
    add(range, "span", `${scale} · ${high}`);
  }
  const label = add(fields, "label", "Your feedback");
  const input = add(label, "textarea");
  form.noValidate = true;
  input.maxLength = 1000;
  input.required = true;
  input.placeholder = "What worked well? What could be better?";
  const notice = add(fields, "p");
  notice.setAttribute("role", "alert");
  notice.id = "feedback-notice";
  input.setAttribute("aria-describedby", notice.id);
  input.oninput = () => {
    input.removeAttribute("aria-invalid");
    notice.textContent = "";
  };
  const done = add(main, "div");
  done.hidden = true;
  add(done, "h2", "Thank you for your feedback!");
  const footer = add(form, "footer");
  const submit = add(footer, "button", "Send feedback", "primary");
  submit.onclick = () => track("Send clicked");
  const finish = button(footer, "Done", () => {
    track("Done clicked");
    dialog.close();
  });
  finish.hidden = true;
  addBrand(footer, brand, brandUrl);
  function showDone(submitted) {
    done.hidden = finish.hidden = !submitted;
    fields.hidden = submit.hidden = submitted;
    main.scrollTop = 0;
    if (submitted) finish.focus({ preventScroll: true });
  }
  function showNotice(message) {
    notice.textContent = message;
    if (dialog.open) {
      const bottom = notice.getBoundingClientRect().bottom;
      main.scrollTop += Math.max(
        0,
        bottom - main.getBoundingClientRect().bottom + 8,
      );
    }
  }
  dialog.addEventListener("close", () => showDone(false));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    if (!input.value.trim()) {
      input.setAttribute("aria-invalid", "true");
      showNotice("Enter a message before sending feedback.");
      input.focus({ preventScroll: true });
      return;
    }
    submit.disabled = true;
    notice.textContent = "";
    try {
      const res = await post({
        kind: "feedback",
        message: input.value.trim(),
        ...(enabled ? { rating, rating_min: minimum, rating_scale: scale } : {}),
      });
      if (res.status === 409) {
        showNotice(
          "The rating scale changed. Reload the page before submitting.",
        );
        return;
      }
      if (res.status === 429) {
        showNotice(
          "Too many messages. Try again in " +
            (res.headers.get("Retry-After") || 60) +
            " seconds.",
        );
        return;
      }
      if (!res.ok) throw Error();
      form.reset();
      track("Submitted");
      selectRating(0);
      if (dialog.open) showDone(true);
    } catch {
      showNotice("Could not send feedback. Please try again.");
    } finally {
      submit.disabled = false;
    }
  };
}
function accessibility(root, dialog, config, usage) {
  dialog.className = "drawer";
  const main = add(dialog, "main");
  const footer = add(dialog, "footer");
  const style = add(document.head, "style");
  const guide = add(root, "div", "", "guide");
  guide.hidden = true;
  const follow = (e) => (guide.style.top = e.clientY + 16 + "px");
  const options = [
    [
      "Reading & text",
      [
        ["Larger text", "baseline", "html{font-size:135%!important}"],
        [
          "Easy reading",
          "book-open",
          "body *{font-family:Arial,sans-serif!important}",
        ],
        [
          "Line height",
          "align-vertical-space-between",
          "body *{line-height:1.9!important}",
        ],
        [
          "Letter spacing",
          "letter-spacing",
          "body *{letter-spacing:.12em!important}",
        ],
        [
          "Word spacing",
          "align-horizontal-space-between",
          "body *{word-spacing:.35em!important}",
        ],
        [
          "Align left",
          "align-left",
          "body :is(p,article,li,h1,h2,h3,h4,h5,h6){text-align:left!important}",
        ],
      ],
    ],
    [
      "Color & display",
      [
        [
          "Dark contrast",
          "moon",
          "body,body *{background-color:#101010!important;color:#fff!important;border-color:white!important}body a{color:#ffde65!important}",
          "contrast",
        ],
        [
          "Light contrast",
          "sun",
          "body,body *{background-color:#fff!important;color:#000!important;border-color:black!important}body a{color:#0029be!important}",
          "contrast",
        ],
        [
          "Grayscale",
          "contrast",
          "body > :not([data-sk-controls]){filter:grayscale(1)!important}",
        ],
        [
          "Hide images",
          "image-off",
          "body :is(img,picture,svg,canvas){visibility:hidden!important}body *{background-image:none!important}",
        ],
        [
          "Reduce motion",
          "pause",
          "html,body,body *,body *::before,body *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}",
        ],
        ["Reading guide", "scan-eye", ""],
      ],
    ],
    [
      "Navigation",
      [
        [
          "Highlight links",
          "underline",
          "body a{outline:2px solid currentColor!important;text-decoration:underline!important}",
        ],
        [
          "Show headings",
          "heading",
          "body :is(h1,h2,h3,h4,h5,h6){outline:3px solid #f59800!important}",
        ],
        [
          "Focus outline",
          "focus",
          "body :focus{outline:4px solid #2660ee!important;outline-offset:3px!important;box-shadow:0 0 0 8px white!important}",
        ],
      ],
    ],
  ];

  const tiles = [];
  function apply() {
    style.textContent = tiles
      .filter((t) => t.on)
      .map((t) => t.css)
      .join("\n");
    for (const t of tiles) t.b.setAttribute("aria-pressed", t.on);
    guide.hidden = !tiles.find((t) => t.label === "Reading guide").on;
    document[guide.hidden ? "removeEventListener" : "addEventListener"](
      "pointermove",
      follow,
    );
  }
  for (const [heading, items] of options) {
    add(main, "h3", heading);
    const grid = add(main, "div", "", "grid");
    for (const [label, symbol, css, group] of items) {
      const t = { label, css, group, on: false };
      t.b = button(
        grid,
        label,
        () => {
          if (group)
            for (const other of tiles)
              if (other !== t && other.group === group) other.on = false;
          t.on = !t.on;
          usage(t.on ? "enabled" : "disabled", label);
          apply();
        },
        "tile",
      );
      icon(t.b, symbol);
      tiles.push(t);
    }
  }
  icon(
    button(footer, "Reset all", () => {
      usage("accessibility", "Reset all");
      for (const t of tiles) t.on = false;
      apply();
    }),
    "rotate-ccw",
  );
  dialog.addEventListener("close", () => {
    for (const t of tiles) if (t.on) usage("retained", t.label);
  });
  addBrand(footer, config.accessibility_brand, config.accessibility_brand_url);
  apply();
}
// Lucide icons, see lucide-license.txt
const icons = {
  star: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9-6.2-3.3-6.2 3.3 1.2-6.9-5-4.9 6.9-1L12 2Z"/></svg>',
  baseline:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16" /> <path d="m6 16 6-12 6 12" /> <path d="M8 12h8" /> </svg>',
  "book-open":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v16" /> <path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" /> </svg>',
  "align-vertical-space-between":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="6" x="5" y="15" rx="2" /> <rect width="10" height="6" x="7" y="3" rx="2" /> <path d="M2 21h20" /> <path d="M2 3h20" /> </svg>',
  "letter-spacing":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14H9" /> <path d="M21 3v18" /> <path d="M3 3v18" /> <path d="m8 16 3.453-7.648a.6.6 0 0 1 1.094.001L16 16" /> </svg>',
  "align-horizontal-space-between":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="6" height="14" x="3" y="5" rx="2" /> <rect width="6" height="10" x="15" y="7" rx="2" /> <path d="M3 2v20" /> <path d="M21 2v20" /> </svg>',
  "align-left":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H3" /> <path d="M15 12H3" /> <path d="M17 19H3" /> </svg>',
  moon: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /> </svg>',
  sun: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4" /> <path d="M12 2v2" /> <path d="M12 20v2" /> <path d="m4.93 4.93 1.41 1.41" /> <path d="m17.66 17.66 1.41 1.41" /> <path d="M2 12h2" /> <path d="M20 12h2" /> <path d="m6.34 17.66-1.41 1.41" /> <path d="m19.07 4.93-1.41 1.41" /> </svg>',
  contrast:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /> <path d="M12 18a6 6 0 0 0 0-12z" /> </svg>',
  "image-off":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="2" x2="22" y1="2" y2="22" /> <path d="M10.41 10.41a2 2 0 1 1-2.83-2.83" /> <line x1="13.5" x2="6" y1="13.5" y2="21" /> <line x1="18" x2="21" y1="12" y2="15" /> <path d="M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59" /> <path d="M21 15V5a2 2 0 0 0-2-2H9" /> </svg>',
  pause:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="3" width="5" height="18" rx="1" /> <rect x="5" y="3" width="5" height="18" rx="1" /> </svg>',
  "scan-eye":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2" /> <path d="M17 3h2a2 2 0 0 1 2 2v2" /> <path d="M21 17v2a2 2 0 0 1-2 2h-2" /> <path d="M7 21H5a2 2 0 0 1-2-2v-2" /> <circle cx="12" cy="12" r="1" /> <path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0" /> </svg>',
  underline:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v6a6 6 0 0 0 12 0V4" /> <line x1="4" x2="20" y1="20" y2="20" /> </svg>',
  heading:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4" /> <path d="M6 12h12" /> <path d="M6 20V4" /> </svg>',
  focus:
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /> <path d="M3 7V5a2 2 0 0 1 2-2h2" /> <path d="M17 3h2a2 2 0 0 1 2 2v2" /> <path d="M21 17v2a2 2 0 0 1-2 2h-2" /> <path d="M7 21H5a2 2 0 0 1-2-2v-2" /> </svg>',
  "rotate-ccw":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /> <path d="M3 3v5h5" /> </svg>',
  x: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18" /> <path d="m6 6 12 12" /> </svg>',
  "person-standing":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v6" /> <path d="m16 21-.59-1.27A32.6 32.6 0 0 0 12 14a32.6 32.6 0 0 0-3.41 5.73L8 21" /> <path d="M5 6s3.5 2 7 2 7-2 7-2" /> <circle cx="12" cy="4" r="1" fill="currentColor" /> </svg>',
  "message-square-text":
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" /> <path d="M7 11h10" /> <path d="M7 15h6" /> <path d="M7 7h8" /> </svg>',
};
