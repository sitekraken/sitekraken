// Only called when the administrator enables the module. Storage is per tab.
export function journeys(prefix, record, canTrack) {
  const key = prefix + "_journey";
  let state = null,
    observer,
    seen,
    section = "",
    depth = 0,
    current = "";
  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (
        /^[0-9a-f]{32}$/.test(saved?.id) &&
        Number.isSafeInteger(saved.seq) &&
        saved.seq >= 0
      )
        return saved;
      return {
        id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join(""),
        seq: 0,
      };
    } catch {
      return null;
    }
  }
  state = load();
  const permitted = () => !!state?.id && canTrack();
  const name = (value) =>
    /^[A-Za-z0-9 _.-]{1,64}$/.test(value || "") ? value : "";
  function emit(kind, target = "", destination = "") {
    if (!permitted()) return;
    state.seq++;
    try {
      sessionStorage.setItem(key, JSON.stringify(state));
    } catch {
      state = null;
      return;
    }
    record({
      kind,
      target,
      destination,
      section,
      depth,
      journey: state.id,
      seq: state.seq,
      path: current,
    });
  }
  function visible() {
    const total = document.documentElement.scrollHeight;
    return Math.min(
      100,
      Math.round((100 * (window.scrollY + innerHeight)) / Math.max(1, total)),
    );
  }
  function scroll() {
    if (!permitted()) return;
    const pct = visible();
    const previous = depth;
    depth = Math.max(depth, pct);
    for (const mark of [25, 50, 75, 100])
      if (previous < mark && pct >= mark) emit("scroll", String(mark));
  }
  function page() {
    if (!permitted()) return;
    current = location.pathname;
    section = "";
    depth = visible();
    seen = new Set();
    emit("page");
    observer?.disconnect();
    observer = new IntersectionObserver(
      (entries) => {
        if (document.hidden) return;
        for (const e of entries) {
          if (!e.isIntersecting || e.target.closest("[data-sk-ignore]"))
            continue;
          const label = name(e.target.dataset.skSection || e.target.id);
          if (!label) continue;
          section = label;
          if (!seen.has(label)) {
            seen.add(label);
            emit("section", label);
          }
        }
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    document
      .querySelectorAll("[data-sk-section],section[id]")
      .forEach((el) => observer.observe(el));
  }
  function click(el, { kind, target, destination }) {
    if (!permitted()) return;
    scroll();
    const parent = el.closest("[data-sk-section],section[id]");
    if (parent) {
      section = name(parent.dataset.skSection || parent.id) || section;
      if (section && !seen.has(section)) {
        seen.add(section);
        emit("section", section);
      }
    }
    emit(kind, target, destination);
  }
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("sitekraken:view", page);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && state) {
      state = load();
      page();
    }
  });
  page();
  return {
    click,
    stop() {
      observer?.disconnect();
      state = null;
      try {
        sessionStorage.removeItem(key);
      } catch {}
    },
    resume() {
      if (!state) {
        state = load();
        page();
      }
    },
  };
}
