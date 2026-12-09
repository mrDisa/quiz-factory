"use strict";
(() => {
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const interactive =
    ".button,.instant-play,.theme-toggle,.app-header nav button,.topic-filters button,.quiz-tabs button,.play-options button";
  let resizeFrame;
  function capture() {
    const nav = document.querySelector(".app-header nav");
    const cursor = nav?.querySelector(".nav-cursor");
    if (!nav || !cursor) return null;
    return {
      box: cursor.getBoundingClientRect().toJSON(),
      nav: nav.getBoundingClientRect().toJSON(),
      focus: nav.contains(document.activeElement)
        ? document.activeElement.closest("button")?.dataset.view
        : null,
      tabs: {
        id: document.querySelector(".quiz-tabs .selected")?.dataset.quiz,
        left: document.querySelector(".quiz-tabs")?.scrollLeft || 0,
      },
    };
  }
  function refresh(previous) {
    const nav = document.querySelector(".app-header nav");
    const active = nav?.querySelector('[aria-current="page"]');
    const cursor = nav?.querySelector(".nav-cursor");
    if (nav && active && cursor) {
      const n = nav.getBoundingClientRect(),
        a = active.getBoundingClientRect();
      const rect = (r) => ({
        transform: `translate(${r.left - n.left - nav.clientLeft}px,${r.top - n.top - nav.clientTop}px)`,
        width: r.width + "px",
        height: r.height + "px",
      });
      const destination = rect(a);
      const from =
        previous && Math.abs(previous.nav.width - n.width) < 4
          ? rect(previous.box)
          : destination;
      cursor.getAnimations().forEach((x) => x.cancel());
      cursor.animate([from, destination], {
        duration: reduced() ? 0 : 420,
        easing: "cubic-bezier(.22,1,.36,1)",
        fill: "forwards",
      });
    }
    if (previous?.focus)
      nav
        ?.querySelector(`[data-view="${previous.focus}"]`)
        ?.focus({ preventScroll: true });
    const tabs = document.querySelector(".quiz-tabs"),
      selected = tabs?.querySelector(".selected");
    if (tabs && selected) {
      if (previous?.tabs?.id === selected.dataset.quiz)
        tabs.scrollLeft = previous.tabs.left;
      const container = tabs.getBoundingClientRect(),
        tab = selected.getBoundingClientRect();
      if (tab.right > container.right)
        tabs.scrollLeft += tab.right - container.right + 8;
      else if (tab.left < container.left)
        tabs.scrollLeft -= container.left - tab.left + 8;
    }
    updateHeader();
  }
  function updateHeader() {
    document
      .querySelector(".app-header")
      ?.classList.toggle("is-scrolled", window.scrollY > 16);
  }
  function pulse(button, x, y) {
    if (reduced() || button.disabled) return;
    const r = button.getBoundingClientRect(),
      dot = document.createElement("span");
    dot.className = "tap-wave";
    dot.setAttribute("aria-hidden", "true");
    button.append(dot);
    const size = Math.max(r.width, r.height) / 12 + 2;
    const px = x - r.left - 12,
      py = y - r.top - 12;
    const animation = dot.animate(
      [
        { transform: `translate(${px}px,${py}px) scale(.2)`, opacity: 0.22 },
        { transform: `translate(${px}px,${py}px) scale(${size})`, opacity: 0 },
      ],
      { duration: 560, easing: "cubic-bezier(.16,.8,.22,1)" },
    );
    animation.onfinish = () => dot.remove();
  }
  document.addEventListener(
    "pointerdown",
    (e) => {
      const b = e.target.closest(interactive);
      if (b) pulse(b, e.clientX, e.clientY);
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    const b = e.target.closest(interactive);
    if (b && !e.repeat && (e.key === "Enter" || e.key === " ")) {
      const r = b.getBoundingClientRect();
      pulse(b, r.left + r.width / 2, r.top + r.height / 2);
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const nav = e.target.closest(".app-header nav");
    if (!nav || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
      return;
    const buttons = [...nav.querySelectorAll("button")],
      i = buttons.indexOf(e.target.closest("button"));
    if (i < 0) return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length;
    buttons[next].focus();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "prompt") return;
    const counter = document.getElementById("prompt-count");
    if (counter) counter.textContent = e.target.value.length + " / 600";
  });
  window.addEventListener("scroll", updateHeader, { passive: true });
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => refresh());
  });
  document.fonts.ready.then(() => refresh());
  window.quizliUI = { capture, refresh };
})();
