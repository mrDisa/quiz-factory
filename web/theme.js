"use strict";
(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  let saved = "";
  try {
    saved = localStorage.getItem("quizli-theme") || "";
  } catch {}
  const paths = {
    dark: '<path d="M20 14a8 8 0 0 1-10-10 8.5 8.5 0 1 0 10 10Z"/>',
    light:
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  };
  const icon = () =>
    `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[root.dataset.theme === "dark" ? "light" : "dark"]}</svg>`;
  const label = () =>
    root.dataset.theme === "dark"
      ? "Включить светлую тему"
      : "Включить тёмную тему";
  function update() {
    document.querySelectorAll("[data-theme-toggle]").forEach((b) => {
      b.innerHTML = icon();
      b.setAttribute("aria-label", label());
      b.title = label();
    });
    const meta = document.querySelector("meta[name=theme-color]");
    if (meta)
      meta.content = root.dataset.theme === "dark" ? "#0b1426" : "#f5f6fa";
  }
  function apply(theme) {
    root.dataset.theme = theme;
    update();
  }
  apply(
    saved === "light" || saved === "dark"
      ? saved
      : system.matches
        ? "dark"
        : "light",
  );
  window.quizliTheme = {
    button: () =>
      `<button type="button" class="theme-toggle" data-theme-toggle aria-label="${label()}" title="${label()}">${icon()}</button>`,
  };
  document.addEventListener("DOMContentLoaded", () => {
    if (
      !document.querySelector("[data-theme-toggle]") &&
      document.querySelector("body>header")
    )
      document
        .querySelector("body>header")
        .insertAdjacentHTML("beforeend", window.quizliTheme.button());
    update();
  });
  let transition;
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.target.closest("[data-theme-toggle]"))
        transition?.skipTransition();
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (!e.target.closest("[data-theme-toggle]"))
        transition?.skipTransition();
    },
    true,
  );
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-theme-toggle]")) return;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("quizli-theme", next);
      saved = next;
    } catch {}
    const app = document.getElementById("app");
    if (app) app.dataset.motion = "";
    document.getAnimations().forEach((a) => {
      if (a.playState === "running") {
        try {
          a.finish();
        } catch {}
      }
    });
    const change = () => apply(next);
    if (
      document.startViewTransition &&
      !document.querySelector("#edit-form") &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      transition?.skipTransition();
      transition = document.startViewTransition(change);
      transition.finished.catch(() => {});
    } else change();
  });
  system.addEventListener("change", () => {
    if (!saved) apply(system.matches ? "dark" : "light");
  });
})();
