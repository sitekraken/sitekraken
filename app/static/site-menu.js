(() => {
  const key = "sitekraken-marketing-theme";
  const root = document.documentElement;
  root.setAttribute("data-site-menu-ready", "");
  try {
    if (localStorage.getItem(key) === "dark") root.dataset.theme = "dark";
  } catch {}

  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const header = document.querySelector("[data-site-menu]");
      const themeToggle = header.querySelector(".site-theme-toggle");
      const menuButton = header.querySelector(".mobile-nav-toggle");
      const items = header.querySelectorAll("[data-mobile-nav]:not(.site-theme-toggle)");
      const mobile = matchMedia("(max-width: 760px)");
      document.body.insertAdjacentHTML(
        "beforeend",
        `
      <dialog class="mobile-nav-drawer" id="mobile-nav" aria-label="Site navigation">
        <div class="mobile-nav-heading">
          <button type="button" class="mobile-nav-close" aria-label="Close menu">
            ${menuButton.querySelector("svg").outerHTML}
          </button>
        </div>
        <div class="mobile-nav-links"></div>
      </dialog>
    `,
      );
      const drawer = document.getElementById("mobile-nav");
      const heading = drawer.querySelector(".mobile-nav-heading");
      const links = drawer.querySelector(".mobile-nav-links");
      function layout() {
        if (mobile.matches) {
          heading.prepend(themeToggle);
          links.append(...items);
        } else if (themeToggle.parentElement === heading) {
          if (drawer.open) drawer.close();
          menuButton.before(themeToggle, ...items);
        }
      }
      layout();
      mobile.addEventListener("change", layout);
      menuButton.onclick = () => {
        drawer.showModal();
        menuButton.setAttribute("aria-expanded", "true");
      };
      drawer.querySelector(".mobile-nav-close").onclick = () => drawer.close();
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

      function describe() {
        const mode = root.dataset.theme === "dark" ? "light" : "dark";
        const label = "Switch to " + mode + " mode";
        themeToggle.setAttribute("aria-label", label);
        themeToggle.querySelector(".theme-label").textContent = label;
        themeToggle.title = label;
      }
      describe();
      themeToggle.onclick = () => {
        const theme = root.dataset.theme === "dark" ? "light" : "dark";
        root.dataset.theme = theme;
        describe();
        try {
          localStorage.setItem(key, theme);
        } catch {}
      };
    },
    { once: true },
  );
})();
