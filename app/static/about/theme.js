(() => {
  const key = "sitekraken-marketing-theme";
  const root = document.documentElement;
  try {
    if (localStorage.getItem(key) === "dark") root.dataset.theme = "dark";
  } catch {}

  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const toggle = document.querySelector(".site-theme-toggle");
      function describe() {
        const mode = root.dataset.theme === "dark" ? "light" : "dark";
        const label = "Switch to " + mode + " mode";
        toggle.setAttribute("aria-label", label);
        toggle.querySelector(".theme-label").textContent = label;
        toggle.title = label;
      }
      describe();
      toggle.hidden = false;
      toggle.addEventListener("click", () => {
        const theme = root.dataset.theme === "dark" ? "light" : "dark";
        root.dataset.theme = theme;
        describe();
        try {
          localStorage.setItem(key, theme);
        } catch {}
      });
    },
    { once: true },
  );
})();
