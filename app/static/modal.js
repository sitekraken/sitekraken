// Lock only the document. The modal body keeps its own scroll container.
export function present(dialog) {
  if (dialog.open) return;
  const { scrollX: left, scrollY: top } = window;
  const root = document.documentElement;
  const style = document.createElement("style");
  const reserve =
    window.innerWidth > root.clientWidth &&
    getComputedStyle(root).scrollbarGutter === "auto";
  style.textContent = `html:root{overflow:hidden!important;${reserve ? "scrollbar-gutter:stable!important;" : ""}}`;
  const restore = () => {
    if (window.scrollX !== left || window.scrollY !== top)
      window.scrollTo({ left, top, behavior: "instant" });
  };
  // Release the lock before the next input event. Native close fires later.
  const observer = new MutationObserver(() => {
    if (!dialog.open) unlock();
  });
  const unlock = () => {
    observer.disconnect();
    style.remove();
    restore();
  };
  document.head.append(style);
  try {
    dialog.showModal();
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    restore();
  } catch (error) {
    unlock();
    throw error;
  }
}
