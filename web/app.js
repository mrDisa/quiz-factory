"use strict";
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function titleForUI(title) {
  if (title === "Визуальная память") return "По фотографии";
  return title.replace(/^(?:Визуальная память|По фотографии)\s*·\s*/, "");
}
const num = (n) => new Intl.NumberFormat("ru").format(n);
let catalogPacks = [],
  catalogTopic = "",
  catalogSource = "",
  catalogQuery = "",
  catalogCategory = "all",
  motionOrigin = null;
let state,
  selectedTopic = "",
  selectedPack = localStorage.getItem("pack") || "",
  selectedQuiz = localStorage.getItem("quiz") || "",
  selectedQuestion = localStorage.getItem("question") || "",
  session = null,
  feedback = false,
  busy = false,
  dirty = false,
  guestQuiz = "",
  topicQuery = "",
  topicCategory = "all",
  mobileSourceOpen = false,
  mobileQuestionOpen = false,
  playReturnView = [
    "catalog",
    "topics",
    "games",
    "studio",
    "adaptation",
  ].includes(sessionStorage.getItem("playReturn"))
    ? sessionStorage.getItem("playReturn")
    : "games";
let view = location.hash.slice(1) || "catalog";
if (view.startsWith("catalog/")) {
  catalogTopic = view.slice(8);
  view = "catalog";
}
const levels = ["", "Базовый", "Средний", "Сложный"];
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const x = JSON.parse(await r.text(), (key, value) =>
    key === "title" && typeof value === "string" ? titleForUI(value) : value,
  );
  if (
    !r.ok &&
    /источник недоступен|TLS|deadline|connection|lookup|context canceled/i.test(
      x.error || "",
    )
  )
    throw new Error(
      "Источник сейчас не отвечает. Попробуйте ещё раз или выберите готовую подборку. Ваши викторины сохранены.",
    );
  if (!r.ok && x.stage === "save")
    throw new Error(
      "Не удалось сохранить изменения. Текст остался в форме — попробуйте ещё раз.",
    );
  if (!r.ok)
    throw new Error(
      `${x.stage ? ({ sources: "Источники", generation: "Генерация", editing: "Редактирование", save: "Сохранение", answer: "Ответ", creation: "Создание", media: "Изображение", duel: "Дуэль" }[x.stage] || x.stage) + ": " : ""}${x.error || "Ошибка запроса"}`,
    );
  return x;
}
async function sync() {
  state = await api("state");
  if (!catalogPacks.length) catalogPacks = await api("catalog");
  if (!state.topics.some((t) => t.id === selectedTopic))
    selectedTopic = state.topics[0]?.id || "";
}
function toast(message, error = false) {
  const t = $("#toast");
  t.textContent = message;
  t.className = error ? "show error" : "show";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.className = ""), 5500);
}
function link(url, label) {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;
}
function media(url, source, play = false) {
  return `<div class="media ${play ? "play-media" : ""}"><img src="${esc(url)}" alt="${play ? "Иллюстрация к вопросу" : "Изображение из исходной статьи"}"><div class="media-error" hidden><span>Не удалось загрузить изображение</span><button data-act="retry-image">Повторить загрузку</button></div></div>${source ? `<div class="image-credit">${link(source, "Источник изображения")}</div>` : ""}`;
}
async function navigate(v, options = {}) {
  if (busy || !leaveEditor()) return;
  if (v === "catalog" && !options.keepCatalog) catalogTopic = "";
  view = v;
  location.hash =
    v === "catalog" && catalogTopic ? "catalog/" + catalogTopic : v;
  render();
  window.scrollTo(0, 0);
  if (["catalog", "library", "adaptation"].includes(v)) {
    try {
      const before = JSON.stringify(state);
      await sync();
      if (view === v && !dirty && JSON.stringify(state) !== before) render();
    } catch (e) {
      toast(e.message, true);
    }
  }
}
function activePack() {
  return state.packs.find((p) => p.id === selectedPack) || state.packs.at(-1);
}
function activeQuiz(p) {
  return p?.quizzes.find((q) => q.id === selectedQuiz) || p?.quizzes[0];
}
function badge(q) {
  return `<span class="badge ${q.status === "ready" ? "ready" : ""}">${q.status === "ready" ? "Готова к игре" : "Черновик"}</span>`;
}
function icon(name) {
  const paths = {
    catalog:
      '<rect x="3" y="3" width="18" height="18" rx="8"/><path class="glyph-play" d="m10 8 6 4-6 4Z"/>',
    topics:
      '<rect x="4" y="4" width="16" height="16" rx="5"/><path class="glyph-plus" d="M8 12h8m-4-4v8"/>',
    library:
      '<path class="glyph-back" d="m7 4 12 2 1 14"/><rect x="3" y="7" width="14" height="14" rx="4"/><path d="M7 12h6m-6 4h4"/>',
    adaptation:
      '<path d="M4 19h16"/><path class="glyph-chart" d="m5 14 4-5 5 3 5-7"/><circle cx="19" cy="5" r="1"/>',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${paths[name]}</svg>`;
}
function brand() {
  return `<span class="wordmark" aria-hidden="true">${[..."квизли"].map((c) => `<span>${c}</span>`).join("")}</span><span class="sr-only">квизли</span>`;
}
function saveIndicator() {
  return `<span class="save-indicator ${dirty ? "unsaved" : ""}" role="status">${dirty ? "Есть несохранённые правки" : "Все изменения сохранены"}</span>`;
}
function leaveEditor() {
  if (!dirty) return true;
  showLeaveDialog();
  return false;
}
function showLeaveDialog() {
  if (document.getElementById("leave-dialog")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "leave-dialog";
  dialog.innerHTML =
    '<h2>Вы не сохранили вопрос</h2><p>Вернитесь к сохранению или отмените правки перед переходом.</p><div class="dialog-actions"><button class="button secondary" id="discard-edit">Отменить правки</button><button class="button primary" id="keep-edit">Вернуться к вопросу</button></div>';
  document.body.append(dialog);
  dialog.querySelector("#discard-edit").onclick = () => {
    dirty = false;
    dialog.close();
    dialog.remove();
    render();
    toast("Несохранённые правки отменены");
  };
  dialog.querySelector("#keep-edit").onclick = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.addEventListener("cancel", () => dialog.remove());
  dialog.showModal();
}
function shell(content) {
  const current = ["library", "games", "studio"].includes(view)
    ? "library"
    : view;
  return `<a class="skip-link" href="#main-content">К содержимому</a><header class="app-header"><a class="brand" href="#catalog" aria-label="Квизли, на главную">${brand()}</a><nav aria-label="Основная навигация"><span class="nav-cursor" aria-hidden="true"></span>${[
    ["catalog", "Играть"],
    ["topics", "Создать"],
    ["library", "Мои викторины"],
    ["adaptation", "Результаты"],
  ]
    .map(
      ([key, title]) =>
        `<button data-view="${key}" ${key === current ? 'aria-current="page"' : ""} class="${key === current ? "active" : ""}">${icon(key)}<span>${title}</span></button>`,
    )
    .join(
      "",
    )}</nav><div class="header-actions"><a class="header-about" href="https://github.com/mrDisa/quiz-factory" target="_blank" rel="noopener noreferrer">О проекте ↗</a>${window.quizliTheme.button()}</div></header><main id="main-content" class="app-main" tabindex="-1"><div class="context-bar ${["catalog", "topics"].includes(view) ? "home-context" : ""}"><span>${esc({ catalog: "Готовые викторины", topics: "Темы для новой игры", library: "Ваша коллекция", games: "Викторины набора", studio: "Редактор викторины", adaptation: "Результаты игр" }[view] || "Темы")}</span>${view === "studio" ? saveIndicator() : '<span class="context-note">Викторины на интересные темы</span>'}</div>${content}<footer class="app-footer"><a class="brand" href="#catalog">${brand()}</a><span>Соло или один на один.</span><a href="https://github.com/mrDisa/quiz-factory#readme" target="_blank" rel="noopener noreferrer">Как это работает ↗</a></footer></main>`;
}
function topicSource(t) {
  if (!t)
    return '<div class="empty"><h2>Выберите тему</h2><p>Здесь появятся материал и действие для создания викторин.</p></div>';
  return `<div class="panel-heading"><span class="eyebrow">Ваша следующая викторина</span><span class="badge source">Wikipedia</span></div>${media(t.image, t.imageSource)}<h2>${esc(t.title)}</h2><p class="topic-description">${esc(t.description)}</p><details class="material-text"><summary>Прочитать материал <span>${t.url.includes("ru.wikipedia.org") ? "На русском" : "На английском"}</span></summary><p class="source-extract" lang="${t.url.includes("ru.wikipedia.org") ? "ru" : "en"}">${esc(t.extract)}</p></details><div class="source-links">${link(t.url, "Открыть статью")}${link("https://www.wikidata.org/wiki/" + t.id, "Проверить факты")}</div><div class="recipe"><strong>Из этой темы получится пять игр</strong><p>Выбор ответа, «верно или нет» и узнавание по изображению. Вопросы можно изменить перед отправкой.</p></div><button class="button primary wide" data-act="generate">Создать 5 викторин <span aria-hidden="true">↗</span></button><p class="fine-print">Сначала проверка вопросов, затем игра или отправка.</p>`;
}
function topicGroup(t) {
  if (["people", "film", "other"].includes(t.category)) return t.category;
  const d = (t.description || "").toLowerCase();
  if (
    /actress|actor|photographer|officer|born |\(\d{4}/.test(d) &&
    !/film by|indian film/.test(d)
  )
    return "people";
  if (/film|movie|series/.test(d)) return "film";
  return "other";
}
const categoryNames = {
  all: "Все темы",
  people: "Люди",
  film: "Кино",
  other: "События и другое",
};
function plural(n, one, few, many) {
  const t = n % 100,
    u = n % 10;
  return t >= 11 && t <= 14
    ? many
    : u === 1
      ? one
      : u >= 2 && u <= 4
        ? few
        : many;
}
function allPacks() {
  return [...catalogPacks, ...state.packs];
}
function quizSignature(id) {
  for (const p of allPacks()) {
    const q = p.quizzes.find((q) => q.id === id);
    if (q) return p.topic.id + ":" + q.title;
  }
  return id;
}
function quickGame() {
  const packs = allPacks(),
    candidates = [];
  for (const n of [3, 0, 2, 1, 4])
    for (const p of packs) {
      const q = p.quizzes[n];
      if (
        q?.status === "ready" &&
        !candidates.some((x) => quizSignature(x.q.id) === quizSignature(q.id))
      )
        candidates.push({ p, q });
    }
  const results = (state.results || []).filter(
      (r) => r.mode !== "review" && r.mode !== "duel",
    ),
    played = new Set(results.map((r) => quizSignature(r.quizId))),
    last = results[0] ? quizSignature(results[0].quizId) : "";
  const fresh = candidates.filter((x) => !played.has(quizSignature(x.q.id)));
  if (fresh.length) return fresh[0];
  const other = candidates.filter((x) => quizSignature(x.q.id) !== last);
  other.sort(
    (a, b) =>
      results.findIndex(
        (r) => quizSignature(r.quizId) === quizSignature(b.q.id),
      ) -
      results.findIndex(
        (r) => quizSignature(r.quizId) === quizSignature(a.q.id),
      ),
  );
  return other[0] || candidates[0] || null;
}
function quickHero() {
  return catalogMasthead();
}
function catalogTopics() {
  const topics = new Map(
    catalogPacks.map((p) => [p.topic.id, { ...p, own: null }]),
  );
  for (const p of [...state.packs].reverse()) {
    const existing = topics.get(p.topic.id);
    if (!existing) topics.set(p.topic.id, { ...p, catalog: false, own: p });
    else if (!existing.own) existing.own = p;
  }
  return [...topics.values()];
}
function quizURL(id) {
  return location.origin + "/#quiz/" + encodeURIComponent(id);
}
function catalogQuizCard(q, played) {
  const ready = q.status === "ready";
  return `<article class="catalog-card catalog-round" data-open-quiz="${esc(q.id)}"><div class="catalog-card-top"><span class="catalog-round-format">${q.title === "По фотографии" ? "Узнать по фотографии" : q.title.includes("Верю") ? "Верно или нет" : q.title.includes("микс") ? "Смешанный раунд" : "Выбор ответа"}</span><span class="catalog-completion">${played.has(quizSignature(q.id)) ? "✓ Пройдено" : ready ? "4 вопроса" : "Черновик"}</span></div><h3><button class="quiz-title-button" data-open-quiz="${esc(q.id)}" aria-haspopup="dialog">${esc(q.title)}</button></h3><p>${esc(q.subtitle)}</p><div class="quiz-card-actions"><button class="button primary" data-play-quiz="${esc(q.id)}">${ready ? (played.has(quizSignature(q.id)) ? "Сыграть ещё" : "Играть") : "Попробовать"} <span aria-hidden="true">↗</span></button><button class="button secondary" data-share-quiz="${esc(q.id)}">Поделиться</button></div>${ready ? `<a class="quiz-permalink" href="${esc(quizURL(q.id))}" target="_blank" rel="noopener noreferrer">Открыть ссылку ↗</a>` : '<span class="quiz-permalink">Отправка — после проверки вопросов</span>'}</article>`;
}
function catalogView() {
  const played = new Set(
    (state.results || [])
      .filter((r) => r.mode !== "review" && r.mode !== "duel")
      .map((r) => quizSignature(r.quizId)),
  );
  const done = (p) =>
    p.quizzes.filter((q) => played.has(quizSignature(q.id))).length;
  const all = catalogTopics(),
    group = all.find((p) => p.topic.id === catalogTopic);
  if (group) {
    const person = catalogSource === "mine" && group.own ? group.own : group;
    return `<section class="person-detail"><button class="text-button" data-catalog-topic="all">← Все темы</button><div class="person-heading"><div class="person-heading-photo"><img src="${esc(person.topic.image)}" alt="${esc(person.topic.title)}"></div><div><span class="eyebrow">Выберите викторину по теме</span><h1>${esc(person.topic.title)}</h1><p>${esc(person.topic.description)}</p><div class="person-progress"><span>${done(person)} из ${person.quizzes.length} пройдено</span><progress max="${person.quizzes.length}" value="${done(person)}" aria-label="Пройдено викторин"></progress></div></div></div></section>${group.catalog && group.own ? `<div class="topic-filters catalog-source-tabs" role="group" aria-label="Набор викторин"><button data-catalog-source="ready" aria-pressed="${catalogSource !== "mine"}" class="${catalogSource !== "mine" ? "active" : ""}">Подборка Квизли</button><button data-catalog-source="mine" aria-pressed="${catalogSource === "mine"}" class="${catalogSource === "mine" ? "active" : ""}">Мой последний набор</button></div>` : ""}<section class="person-games"><div class="collection-heading"><h2>Викторины по теме</h2><span>${group.catalog && catalogSource !== "mine" ? "Готовая подборка · " : ""}4 вопроса в каждом квизе</span></div><div class="catalog-grid">${person.quizzes.map((q) => catalogQuizCard(q, played)).join("")}</div></section>`;
  }
  const query = catalogQuery.trim().toLocaleLowerCase("ru"),
    topics = all.filter(
      (p) =>
        (catalogCategory === "all" ||
          topicGroup(p.topic) === catalogCategory) &&
        (p.topic.title + " " + p.topic.description)
          .toLocaleLowerCase("ru")
          .includes(query),
    );
  return `${quickHero()}<section id="ready-games" class="ready-games"><div class="browse-heading"><div><h2>Выбери тему.</h2><p class="browse-explainer">Соло сейчас. Вызов другу — после раунда.</p></div><div class="search-wrap"><label class="sr-only" for="catalog-search">Найти тему для игры</label><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input id="catalog-search" type="search" placeholder="Имя, фильм или событие" value="${esc(catalogQuery)}" autocomplete="off"></div></div><div class="topic-filter-row"><div class="topic-filters" role="group" aria-label="Категории игр">${Object.entries(
    categoryNames,
  )
    .filter(([k]) => k === "all" || all.some((p) => topicGroup(p.topic) === k))
    .map(
      ([k, label]) =>
        `<button data-catalog-category="${k}" aria-pressed="${catalogCategory === k}" class="${catalogCategory === k ? "active" : ""}">${label}</button>`,
    )
    .join(
      "",
    )}</div><span class="topic-count" role="status">${topics.length} ${plural(topics.length, "тема", "темы", "тем")}</span></div><div class="people-grid">${topics.map((p, i) => topicPoster(p, done(p), i)).join("") || '<div class="empty topic-empty"><h3>Темы не нашлись</h3><p>Попробуйте другое имя или сбросьте фильтры.</p><button class="button secondary" data-act="clear-catalog">Сбросить поиск</button></div>'}</div><p class="catalog-source-note">Готовые игры — по материалам Wikimedia. Черновики из мастерской можно пробовать; перед отправкой их нужно проверить.</p></section><section class="practice-banner"><div class="practice-symbol" aria-hidden="true">↺</div><div><span class="eyebrow">Работа над ошибками</span><h2>${state.mistakes ? `${state.mistakes} ${plural(state.mistakes, "вопрос", "вопроса", "вопросов")} ${plural(state.mistakes, "ждёт", "ждут", "ждут")} реванша` : "Ошибиться — тоже способ узнать"}</h2><p>${state.mistakes ? "Повторите неверные ответы в отдельном раунде. Сложность обычных игр не изменится." : "Здесь появятся вопросы, в которых вы ошиблись. Можно вернуться к ним и закрепить ответ."}</p></div><button class="button ${state.mistakes ? "primary" : "secondary"}" data-act="practice" ${state.mistakes ? "" : "disabled"}>${state.mistakes ? "Разобрать ошибки" : "Пока без ошибок"}</button></section>`;
}
function showQuizDialog(id) {
  if (!leaveEditor()) return;
  document.getElementById("quiz-dialog")?.close();
  const pack = allPacks().find((p) => p.quizzes.some((q) => q.id === id)),
    q = pack?.quizzes.find((q) => q.id === id);
  if (!q) {
    toast("Викторина не найдена", true);
    return;
  }
  const ready = q.status === "ready",
    local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
      location.hostname,
    ),
    opener = document.activeElement;
  const dialog = document.createElement("dialog");
  dialog.id = "quiz-dialog";
  dialog.className = "quiz-dialog";
  dialog.setAttribute("aria-labelledby", "quiz-dialog-title");
  dialog.innerHTML = `<div class="dialog-heading"><span>${esc(pack.topic.title)}</span><button class="icon-button" data-act="close-quiz" aria-label="Закрыть викторину">×</button></div><div class="quiz-dialog-body"><span class="eyebrow">4 вопроса · ${ready ? "Готова к игре" : "Пробная игра"}</span><h2 id="quiz-dialog-title">${esc(q.title)}</h2><p>${esc(q.subtitle)}</p><button class="button primary wide" data-play-quiz="${esc(q.id)}">${ready ? "Играть" : "Попробовать игру"} →</button><section class="share-link-section"><label for="share-quiz-url">Ссылка на эту викторину</label><div class="share-url-row"><input id="share-quiz-url" readonly value="${esc(quizURL(q.id))}" aria-describedby="share-quiz-note"><button class="button secondary" data-copy-quiz="${esc(q.id)}" ${ready ? "" : "disabled"}>Копировать</button></div><p id="share-quiz-note" class="share-note">${!ready ? "Перед отправкой проверьте вопросы и нажмите «Завершить проверку» в редакторе." : local ? "Сервер запущен локально. Для друзей можно скачать HTML-игру; ссылка заработает на других устройствах после размещения сервера онлайн." : "По ссылке открывается только игра. Редактор и правильные ответы до выбора скрыты."}</p><p id="quiz-copy-status" role="status" aria-live="polite"></p><div class="share-dialog-actions">${ready ? `<a class="button secondary" href="${esc(quizURL(q.id))}" target="_blank" rel="noopener noreferrer">Открыть ссылку ↗</a><button class="button secondary" data-download-quiz="${esc(q.id)}">Скачать HTML</button>` : `<button class="button secondary" data-edit-quiz="${esc(q.id)}">Перейти к проверке</button>`}</div></section></div>`;
  $("#app").append(dialog);
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  dialog.showModal();
}
async function downloadQuiz(id) {
  const r = await fetch(`/api/quizzes/${encodeURIComponent(id)}/export`);
  if (!r.ok) {
    const x = JSON.parse(await r.text(), (key, value) =>
      key === "title" && typeof value === "string" ? titleForUI(value) : value,
    );
    throw new Error(x.error);
  }
  const blob = await r.blob(),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "quizli-game.html";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Игра скачана. Её можно открыть без сервера или отправить файлом.");
}
function topicsView() {
  if (creationMode !== "selection") return ownCreatorView();
  const query = topicQuery.trim().toLocaleLowerCase("ru");
  const topics = state.topics.filter(
    (t) =>
      (topicCategory === "all" || topicGroup(t) === topicCategory) &&
      (t.title + " " + t.description).toLocaleLowerCase("ru").includes(query),
  );
  if (topics.length && !topics.some((t) => t.id === selectedTopic))
    selectedTopic = topics[0].id;
  const t = topics.find((t) => t.id === selectedTopic);
  const game = quickGame(),
    featured =
      game?.p.topic || state.topics.find((t) => t.id === "Q189226") || t;
  return `${creatorHeading()}<section class="browse-section" id="topic-gallery"><div class="browse-heading"><div><h2>${query ? "Вот что нашлось" : "Темы для новых викторин"}</h2><p class="browse-explainer">Выберите материал — из него можно собрать пять игр.</p></div><div class="search-wrap"><label class="sr-only" for="topic-search">Найти тему</label><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input id="topic-search" type="search" placeholder="Имя, фильм или событие" value="${esc(topicQuery)}" autocomplete="off"></div></div><div class="topic-filter-row"><div class="topic-filters" role="group" aria-label="Категории тем">${Object.entries(
    categoryNames,
  )
    .filter(
      ([k]) => k === "all" || state.topics.some((t) => topicGroup(t) === k),
    )
    .map(
      ([k, label]) =>
        `<button data-category="${k}" aria-pressed="${k === topicCategory}" class="${k === topicCategory ? "active" : ""}">${label}</button>`,
    )
    .join(
      "",
    )}</div><span class="topic-count" role="status">${topics.length} ${plural(topics.length, "тема", "темы", "тем")}</span></div><div class="topics-layout"><section class="topic-list" aria-label="Темы">${topics.map((t, i) => `<button class="topic-card palette-${i % 4} ${t.id === selectedTopic ? "selected" : ""}" data-topic="${esc(t.id)}" aria-pressed="${t.id === selectedTopic}"><div class="topic-card-top"><span class="category-tag">${categoryNames[topicGroup(t)]}</span><span class="topic-views">${esc(topicPopularity(t))}</span></div><div class="topic-card-body"><div class="topic-card-copy"><h3>${esc(t.title)}</h3><p>${esc(t.description)}</p></div><div class="topic-cover"><img src="${esc(t.image)}" alt="" loading="lazy"><span class="cover-placeholder" aria-hidden="true">?</span></div></div><div class="topic-meta"><span class="topic-select">${t.id === selectedTopic ? "Материал выбран" : "Открыть материал"}</span><span class="card-open" aria-hidden="true">↗</span></div></button>`).join("") || `<div class="empty topic-empty"><h3>Темы не нашлись</h3><p>Попробуйте другое имя или сбросьте фильтры.</p><button class="button secondary" data-act="clear-search">Сбросить поиск</button></div>`}<details class="info-note"><summary>Откуда берутся темы?</summary><p>Материалы включают рейтинг Wikipedia, добавленные вами статьи и дополнительную тему «Аполлон-11». Просмотры, когда доступны, показывают интерес к статье за указанный день, а не число игроков.</p><div class="feed-controls"><label class="sr-only" for="feed-date">Дата статистики</label><input type="date" id="feed-date" value="${esc(t?.date || "2026-12-06")}"><button class="button secondary" data-act="refresh">Обновить темы</button><button class="text-button" data-act="snapshot">Готовая подборка</button></div>${t ? link("https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/" + t.date.replaceAll("-", "/"), "Статистика Wikimedia") : ""}</details></section><aside class="source-panel desktop-source" aria-label="Исходные материалы">${topicSource(t)}</aside></div></section>${mobileSourceOpen ? `<dialog id="topic-dialog" class="topic-dialog" aria-label="Выбранная тема"><div class="dialog-heading"><span>Материал для викторины</span><button class="icon-button" data-act="close-source" aria-label="Закрыть материал">×</button></div><section class="source-panel">${topicSource(t)}</section></dialog>` : ""}`;
}
function libraryView() {
  return `<section class="page-head library-head"><div><h1>Мои <span>викторины</span></h1><p>Выберите набор, затем викторину: её можно пройти или отредактировать.</p></div><button class="button primary" data-view="topics">Новая викторина <span aria-hidden="true">↗</span></button></section>${
    state.packs.length
      ? `<div class="collection-heading"><h2>Все наборы</h2><span>${state.packs.length} ${plural(state.packs.length, "набор", "набора", "наборов")}</span></div><div class="pack-grid">${[
          ...state.packs,
        ]
          .reverse()
          .map(
            (p) =>
              `<button class="pack-card" data-pack="${esc(p.id)}"><div class="pack-cover">${p.topic.image ? `<img src="${esc(p.topic.image)}" alt="" loading="lazy">` : '<span class="pack-cover-placeholder">Своя тема</span>'}<span class="pack-game-count">5 игр</span><span class="card-open" aria-hidden="true">↗</span></div><div class="pack-content"><div class="topic-card-top"><span>${p.topic.mode === "custom" ? "Свой материал" : "Wikipedia"}</span><span>${p.quizzes.filter((q) => q.status === "ready").length} из 5 готовы</span></div><h2>${esc(p.topic.title)}</h2><div class="pack-progress" aria-hidden="true"><span data-ready="${p.quizzes.filter((q) => q.status === "ready").length}"></span></div><p class="pack-created">${esc(new Date(p.created).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))}</p><span class="pack-open">Выбрать игру <span aria-hidden="true">↗</span></span></div></button>`,
          )
          .join("")}</div>`
      : `<div class="empty large"><div class="empty-symbol" aria-hidden="true">↗</div><h2>Здесь будут ваши игры</h2><p>Выберите интересную тему — мы подготовим вопросы.<br>Потом их можно проверить, изменить и отправить.</p><button class="button primary" data-view="topics">Выбрать тему ↗</button></div>`
  }`;
}
function gamesView() {
  const p = activePack();
  if (!p) return libraryView();
  selectedPack = p.id;
  return `<section class="games-head"><button class="text-button" data-view="library">← Все наборы</button><div class="page-head"><div><span class="eyebrow">Викторины по теме</span><h1>${esc(p.topic.title)}</h1><p>Нажмите «Играть» или «Попробовать», чтобы пройти квиз. «Редактировать» открывает вопросы и ответы.</p></div></div></section><div class="games-grid">${p.quizzes.map((q, i) => `<article class="game-card palette-${i % 4}" data-open-quiz="${esc(q.id)}"><div class="game-card-heading"><span class="game-format">${q.questions.some((x) => x.kind === "image") ? "Узнать по фото" : q.questions.every((x) => x.kind === "boolean") ? "Верно или нет" : "Выбор ответа"}</span>${badge(q)}</div><h2><button class="quiz-title-button" data-open-quiz="${esc(q.id)}" aria-haspopup="dialog">${esc(q.title)}</button></h2><p>${esc(q.subtitle)}</p><span class="game-length">4 вопроса за игру</span><div class="game-card-actions"><button class="button primary" data-play-quiz="${esc(q.id)}">${q.status === "ready" ? "Играть" : "Попробовать"} <svg viewBox="0 0 20 20" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6 3.5 16 10 6 16.5Z"/></svg></button><button class="button secondary" data-edit-quiz="${esc(q.id)}">Редактировать</button><button class="button secondary" data-share-quiz="${esc(q.id)}">Поделиться</button></div>${q.status === "ready" ? '<span class="game-note">Проверена · можно отправлять друзьям</span>' : '<span class="game-note">Пробная игра. Перед отправкой проверьте вопросы.</span>'}</article>`).join("")}</div>`;
}
function studioView() {
  const p = activePack(),
    q = activeQuiz(p);
  if (!p || !q) return libraryView();
  selectedPack = p.id;
  selectedQuiz = q.id;
  const question =
    q.questions.find((x) => x.id === selectedQuestion) || q.questions[0];
  selectedQuestion = question.id;
  localStorage.setItem("quiz", q.id);
  localStorage.setItem("question", question.id);
  return `<section class="studio-head"><button class="text-button" data-view="games">← К играм набора</button><div class="page-head compact"><div><h1>${esc(p.topic.title)}</h1><p>${link(p.topic.url, "Исходный материал")} · ${esc(topicPopularity(p.topic))}${p.topic.rank > 0 || p.topic.viewsKnown ? " за " + esc(p.topic.date) : ""}</p></div><button class="button primary" data-act="play">${q.status === "ready" ? "Играть" : "Попробовать игру"}</button></div></section><div class="quiz-tabs" role="tablist" aria-label="Викторины набора">${p.quizzes.map((x, i) => `<button role="tab" aria-selected="${x.id === q.id}" data-quiz="${esc(x.id)}" class="${x.id === q.id ? "selected" : ""}">${esc(x.title)}<span class="status-dot ${x.status === "ready" ? "green" : ""}"></span></button>`).join("")}</div><div class="editor-toolbar"><div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)} · 4 вопроса за игру</p></div><div class="toolbar-actions">${badge(q)}<button class="button ${q.status === "ready" ? "secondary" : "primary"}" data-act="ready" ${q.status === "ready" ? "disabled" : ""}>${q.status === "ready" ? "Проверено" : "Завершить проверку"}</button></div></div><section class="share-strip"><div><strong>${q.status === "ready" ? "Викториной можно поделиться" : "Проверьте вопросы перед отправкой"}</strong><p>${q.status === "ready" ? "Откройте игру по ссылке или скачайте её одним файлом." : "Проверьте ответы и нажмите «Завершить проверку»."}</p></div><div class="toolbar-actions"><button class="button secondary" data-act="share" ${q.status === "ready" ? "" : "disabled"}>Скопировать ссылку</button><button class="button primary" data-act="export" ${q.status === "ready" ? "" : "disabled"}>Скачать игру</button></div></section><div class="editor-mobile-switch" role="group" aria-label="Режим редактора"><button data-act="show-questions" class="${mobileQuestionOpen ? "" : "active"}">Вопросы <span>${q.questions.length}</span></button><button data-act="show-question" class="${mobileQuestionOpen ? "active" : ""}">Редактирование</button></div><div class="editor-layout ${mobileQuestionOpen ? "question-open" : "list-open"}"><section class="question-list" aria-label="Банк вопросов">${q.questions.map((x, i) => `<button data-question="${esc(x.id)}" class="question-card ${x.id === question.id ? "selected" : ""}"><span class="mini-label">${x.kind === "image" ? "По изображению" : x.kind === "boolean" ? "Верно или нет" : "Выбор ответа"}</span><h3>${esc(x.prompt)}</h3><div class="question-meta"><span>${levels[x.difficulty]}</span>${x.edited ? "<span>Правка редактора</span>" : p.topic.mode === "custom" ? "<span>Вопрос автора</span>" : "<span>Из источника</span>"}</div></button>`).join("")}</section><section class="edit-panel"><div class="panel-heading"><span class="eyebrow">Вопрос ${q.questions.findIndex((x) => x.id === question.id) + 1} из ${q.questions.length}</span><span class="badge source">${levels[question.difficulty]}</span></div>${question.image ? media(question.image, question.imageSource) : ""}<form id="edit-form"><div class="field-caption"><label for="prompt">Текст вопроса</label><output id="prompt-count" for="prompt" aria-label="Число символов">${question.prompt.length} / 600</output></div><textarea id="prompt" name="prompt" required maxlength="600">${esc(question.prompt)}</textarea><div class="answers-heading"><label>Варианты ответа</label><span>Отметьте правильный</span></div>${question.options.map((o, i) => `<div class="edit-answer"><label class="correct-toggle"><input type="radio" name="correct" value="${i}" aria-label="Верный вариант ${i + 1}" ${i === question.correct ? "checked" : ""}></label><input aria-label="Вариант ответа ${i + 1}" name="option" value="${esc(o)}" required maxlength="250"></div>`).join("")}<div class="evidence"><span class="mini-label">Источник ответа</span><p>${esc(p.topic.title)} → ${esc(question.evidence.property)} → <strong>${esc(question.evidence.value)}</strong></p>${link(question.evidence.url, "Открыть конкретный факт")}<details><summary>Происхождение и правки</summary><p>Получено: ${esc(question.evidence.retrieved)}</p><p class="break">Запись источника: ${esc(question.evidence.claim || "изображение статьи")}</p><p>${question.edited ? "Вопрос изменён. Сверьте ответ с материалом перед отправкой игры." : p.topic.mode === "custom" ? "Вопрос добавлен автором. Сверьте ответ с первоисточником." : "Вопрос составлен по этому материалу."}</p></details></div><div class="form-bottom"><span>После правки потребуется повторная проверка</span><button class="button primary" type="submit">Сохранить правки</button></div></form></section></div>`;
}
function questionLabel(event) {
  for (const p of state.packs) {
    const q = p.quizzes.find((q) => q.id === event.quizId);
    const x = q?.questions.find((x) => x.id === event.questionId);
    if (x) return x.prompt;
  }
  return "Вопрос из викторины";
}
function adaptationView() {
  const a = state.adaptation,
    results = (state.results || []).filter(
      (r) => r.mode !== "review" && r.mode !== "duel",
    ),
    correct = results.reduce((n, r) => n + r.score, 0),
    total = results.reduce((n, r) => n + r.total, 0),
    difficulty = levels[a.ability < 0.45 ? 1 : a.ability >= 0.75 ? 3 : 2];
  return `<section class="page-head results-head"><div><h1>Мои <span>результаты</span></h1><p>Завершённые викторины и то, как ответы влияют на следующие вопросы.</p></div></section><div class="metrics"><div><span class="mini-label">Завершено игр</span><strong>${results.length}</strong><p>${results.length ? "Можно посмотреть разбор каждой игры" : "Сыграйте первую викторину"}</p></div><div><span class="mini-label">Правильных ответов</span><strong>${total ? Math.round((correct / total) * 100) + "%" : "—"}</strong><p>${total ? correct + " из " + total + " ответов" : "Появятся после прохождения"}</p></div><div><span class="mini-label">Следующие вопросы</span><strong>${a.count ? difficulty : "Средний"}</strong><p>${a.count ? "Уровень подобран по ответам" : "Начнём со среднего уровня"}</p></div></div><section class="results-section"><h2>Последние игры</h2>${
    results.length
      ? `<div class="result-history">${results
          .slice(0, 12)
          .map(
            (r) =>
              `<button class="result-row" data-result="${esc(r.id)}"><div><h3>${esc(r.title)}</h3><p>${r.score === r.total ? "Все ответы верные" : r.score >= r.total / 2 ? "Хороший результат" : "Можно попробовать ещё раз"}</p></div><strong>${r.score}<span> / ${r.total}</span></strong></button>`,
          )
          .join("")}</div>`
      : '<div class="empty"><h3>Пока нет завершённых игр</h3><p>Выберите викторину и ответьте на четыре вопроса.</p><button class="button secondary" data-view="library">Выбрать викторину</button></div>'
  }</section><details class="adapt-details"><summary><div><h2>Как подбирается сложность</h2><p>Посмотреть, что изменилось после ответов</p></div><span>↓</span></summary><div class="adapt-content"><p>Верный ответ повышает оценку успешности, ошибка снижает её. Следующий вопрос выбирается ближе к этой оценке. Вопросы и правильные ответы остаются прежними.</p><div class="rule-steps"><span>Ниже 45% · базовый</span><span>45–74% · средний</span><span>От 75% · сложный</span></div><p>Начальная оценка — 60%. Текущая — ${Math.round(a.ability * 100)}%. Расчёт: прежняя оценка × 0,75 + результат × 0,25 (верно — 1, ошибка — 0). Подбор общий для игр в этой мастерской.</p>${
    a.events.length
      ? `<div class="table-wrap"><table><thead><tr><th>Ответ</th><th>Было</th><th>Стало</th><th>Следующий уровень</th></tr></thead><tbody>${[
          ...a.events,
        ]
          .reverse()
          .slice(0, 12)
          .map(
            (e) =>
              `<tr><td><span class="result-dot ${e.correct ? "yes" : "no"}"></span>${e.correct ? "Верно" : "Ошибка"}<small>${esc(questionLabel(e))}</small></td><td>${Math.round(e.before * 100)}%</td><td>${Math.round(e.after * 100)}%</td><td>${levels[e.target]}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : '<p class="empty">Здесь появятся изменения после первого ответа.</p>'
  }<button class="button secondary" data-act="reset">Начать подбор заново</button><p class="fine-print">Результаты и ваши викторины сохранятся.</p></div></details>`;
}
function player() {
  if (session.mode === "duel") return duelPlayer();
  const s = session,
    q = s.current,
    last = s.answers.at(-1),
    review = s.mode === "review",
    errors = s.answers.filter((x) => !x.answer.correct).length;
  const back =
    {
      catalog: "← В каталог",
      topics: "← К темам",
      games: "← К играм",
      studio: "← В редактор",
      adaptation: "← К результатам",
    }[playReturnView] || "← Назад";
  let body = "";
  if (s.finished) {
    const headline = review
      ? s.score === s.total
        ? "С ошибками разобрались"
        : "Попробуем закрепить?"
      : s.score === s.total
        ? "Чистая победа!"
        : s.score >= s.total / 2
          ? "Неплохой раунд!"
          : "Есть что узнать";
    body = `<section class="result-screen"><div class="result-complete" aria-hidden="true"><svg viewBox="0 0 48 48" width="42" height="42" fill="none"><path d="m12 24 8 8 16-17" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div><h1>${headline}</h1><p class="score">${s.score}<span> / ${s.total}</span></p><p>${review ? "Правильных ответов при повторении · основная сложность не менялась" : "Верных ответов · один балл за правильный ответ"}</p>${!review ? challengeComposer(s) : ""}<div class="result-actions">${errors ? `<button class="button primary" data-act="review">Разобрать ${errors} ${plural(errors, "ошибку", "ошибки", "ошибок")} ↺</button>` : !guestQuiz ? '<button class="button primary" data-view="catalog">Следующий квиз →</button>' : ""}${!review ? '<button class="button secondary" data-act="play">Сыграть ещё раз</button>' : ""}${guestQuiz && review ? '<button class="button secondary" data-act="play">К исходной викторине</button>' : ""}${!guestQuiz ? '<button class="text-button" data-view="adaptation">Мои результаты</button>' : ""}</div><div class="result-breakdown">${s.answers.map((x, i) => `<details><summary><span>${x.answer.correct ? "✓" : "×"}</span> ${i + 1}. ${esc(x.question.subject ? x.question.subject + " · " : "")}${esc(x.question.prompt)}</summary><p>Ваш ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный ответ: <b>${esc(x.question.options[x.question.correct])}</b></p><p>${esc(x.question.evidence.property)}: ${esc(x.question.evidence.value)}</p>${link(x.question.evidence.url, "Проверить по источнику")}</details>`).join("")}</div></section>`;
  } else if (feedback && last) {
    body = `<section class="feedback-card"><div class="feedback-icon ${last.answer.correct ? "good" : "bad"}">${last.answer.correct ? "✓" : "×"}</div><h1>${last.answer.correct ? "Именно так!" : "Теперь знаете"}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><span class="mini-label">Почему это верный ответ</span><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url, "Проверить источник")}</div><p class="adapt-hint">${review ? "Закрепляем факты из предыдущих ошибок." : "Дальше — " + levels[q.difficulty].toLowerCase() + " вопрос."}</p><button class="button primary wide" data-act="next">Следующий вопрос →</button></section>`;
  } else {
    body = `<div class="play-progress"><span>${review ? "ПОВТОРЕНИЕ" : "ВОПРОС"} ${s.answers.length + 1} / ${s.total}</span><span>${review ? "Без влияния на сложность" : levels[q.difficulty] + " · " + (q.kind === "image" ? "узнать по фото" : q.kind === "boolean" ? "верно или нет" : "один верный ответ")}</span></div><div class="round-track" aria-hidden="true">${Array.from({ length: s.total }, (_, i) => `<span class="${i < s.answers.length ? (s.answers[i].answer.correct ? "done" : "missed") : i === s.answers.length ? "current" : ""}"></span>`).join("")}</div><progress class="sr-only" max="${s.total}" value="${s.answers.length}" aria-label="Прогресс прохождения"></progress><section class="play-question">${q.subject && q.kind !== "image" ? `<span class="question-subject">${esc(q.subject)}</span>` : ""}<h1>${esc(q.prompt)}</h1>${q.image ? media(q.image, q.imageSource, true) : ""}<div class="play-options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}<b>↗</b></button>`).join("")}</div><p class="fine-print">${review ? "Вспомните факт. После выбора можно ещё раз проверить источник." : "Выберите один ответ. Объяснение появится после выбора."}</p></section>`;
  }
  return `<div class="player-shell"><header class="player-header">${guestQuiz ? `<span class="brand">${brand()}</span>` : `<a class="brand dark" href="#catalog">${brand()}</a>`}<div class="player-header-actions">${window.quizliTheme.button()}${guestQuiz ? '<span class="guest-label">Игра по приглашению</span>' : `<button class="text-button" data-act="exit-play">${back}</button>`}</div></header><main class="player-main ${review ? "practice-player" : ""}"><div class="eyebrow">${esc(review ? "Работа над ошибками" : q?.kind === "image" && !feedback ? "По фотографии" : s.title)}</div>${body}</main><footer>Квизли · из любопытства</footer></div>`;
}
let previousFrame = null;
function render() {
  const navigationFrame = window.quizliUI.capture();
  const playing = session && view === "play";
  const content =
    view === "duel"
      ? duelLanding()
      : playing
        ? player()
        : shell(
            (
              {
                catalog: catalogView,
                topics: topicsView,
                library: libraryView,
                games: gamesView,
                studio: studioView,
                adaptation: adaptationView,
              }[view] || topicsView
            )(),
          );
  const frame = {
    view,
    pack: selectedPack,
    quiz: selectedQuiz,
    question: selectedQuestion,
    category: topicCategory,
    query: topicQuery,
    catalogTopic,
    catalogCategory,
    catalogSource,
    topic: selectedTopic,
    step: session
      ? session.id + ":" + session.answers.length + ":" + feedback
      : "",
    mobile: mobileQuestionOpen,
  };
  const prev = previousFrame;
  let motion = "";
  if (!prev || prev.view !== frame.view || prev.pack !== frame.pack)
    motion = "page";
  else if (view === "catalog" && prev.catalogTopic !== frame.catalogTopic)
    motion = "page";
  else if (
    view === "catalog" &&
    (prev.catalogCategory !== frame.catalogCategory ||
      prev.catalogSource !== frame.catalogSource)
  )
    motion = "filter";
  else if (playing && prev.step !== frame.step) motion = "play";
  else if (view === "studio" && prev.quiz !== frame.quiz) motion = "quiz";
  else if (
    view === "studio" &&
    (prev.question !== frame.question || prev.mobile !== frame.mobile)
  )
    motion = "question";
  else if (
    (view === "topics" && prev.category !== frame.category) ||
    (view === "catalog" && prev.catalogTopic !== frame.catalogTopic)
  )
    motion = "filter";
  else if (
    view === "topics" &&
    prev.topic !== frame.topic &&
    prev.query === frame.query
  )
    motion = "source";
  const app = $("#app");
  app.dataset.motion = motion;
  app.innerHTML = content;
  window.quizliUI.refresh(navigationFrame);
  if (
    motionOrigin &&
    playing &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    app.dataset.motion = "launch";
    const target = app.querySelector(".player-main"),
      from = motionOrigin;
    const to = target.getBoundingClientRect();
    const dx = Math.max(
      -180,
      Math.min(180, from.x + from.width / 2 - to.x - to.width / 2),
    );
    target.animate(
      [
        {
          transform: `perspective(1000px) translate(${dx}px,45px) rotateY(-9deg) rotateZ(-2deg) scale(.86)`,
          opacity: 0.15,
        },
        {
          transform:
            "perspective(1000px) translate(0,0) rotateY(0) rotateZ(0) scale(1)",
          opacity: 1,
        },
      ],
      { duration: 470, easing: "cubic-bezier(.16,.8,.22,1)" },
    );
  }
  motionOrigin = null;
  previousFrame = frame;
  const sourceDialog = document.getElementById("topic-dialog");
  if (sourceDialog) {
    sourceDialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeTopicSource();
    });
    sourceDialog.showModal();
  }
}
function closeTopicSource() {
  mobileSourceOpen = false;
  document.getElementById("topic-dialog")?.close();
  render();
  [...document.querySelectorAll("[data-topic]")]
    .find((el) => el.dataset.topic === selectedTopic)
    ?.focus({ preventScroll: true });
}
function clearOperationError() {
  document.getElementById("operation-error")?.remove();
}
function operationError(label, fn, message) {
  clearOperationError();
  const box = document.createElement("section");
  box.id = "operation-error";
  box.setAttribute("role", "alert");
  box.innerHTML = `<b>Не завершено: ${esc(label)}</b><p>${esc(message)}</p><div><button class="button secondary" id="retry-operation">Повторить</button><button class="text-button" id="dismiss-operation">Закрыть</button></div>`;
  document.body.append(box);
  box.querySelector("#retry-operation").onclick = () => run(label, fn);
  box.querySelector("#dismiss-operation").onclick = clearOperationError;
}
async function run(label, fn) {
  if (busy) return;
  clearOperationError();
  busy = true;
  $("#app").setAttribute("aria-busy", "true");
  const layer = document.createElement("div");
  layer.className = "loading-overlay";
  layer.setAttribute("role", "status");
  layer.innerHTML = `<div><span class="spinner"></span><h2>${esc(label)}</h2><p>Это может занять немного времени. Можно дождаться результата или повторить при ошибке.</p></div>`;
  const showLoading = setTimeout(() => document.body.append(layer), 400);
  try {
    await fn();
  } catch (e) {
    operationError(label, fn, e.message);
  } finally {
    clearTimeout(showLoading);
    busy = false;
    $("#app").removeAttribute("aria-busy");
    layer.remove();
  }
}
$("#app").addEventListener("click", async (e) => {
  const sectionLink = e.target.closest(
    'a[href="#topic-gallery"],a[href="#ready-games"],a[href="#main-content"]',
  );
  if (sectionLink) {
    e.preventDefault();
    const target = document.getElementById(
      sectionLink.getAttribute("href").slice(1),
    );
    target?.scrollIntoView({ block: "start" });
    if (target?.id === "main-content") target.focus({ preventScroll: true });
    return;
  }
  const home = e.target.closest('a[href="#catalog"]');
  if (home) {
    e.preventDefault();
    navigate("catalog");
    return;
  }
  const el = e.target.closest("button");
  if (busy) return;
  if (!el) {
    if (!e.target.closest("a,input,textarea,summary,details")) {
      const card = e.target.closest("article[data-open-quiz]");
      if (card) showQuizDialog(card.dataset.openQuiz);
    }
    return;
  }
  if (await handleCreationAction(el)) return;
  if (await handleDuelAction(el)) return;
  if (el.dataset.openQuiz || el.dataset.shareQuiz) {
    showQuizDialog(el.dataset.openQuiz || el.dataset.shareQuiz);
    return;
  }
  if (el.dataset.copyQuiz) {
    const status = document.getElementById("quiz-copy-status");
    try {
      await navigator.clipboard.writeText(quizURL(el.dataset.copyQuiz));
      el.textContent = "Скопировано";
      if (status) status.textContent = "Ссылка скопирована.";
    } catch {
      const input = document.getElementById("share-quiz-url");
      input?.focus();
      input?.select();
      if (status)
        status.textContent =
          "Не удалось скопировать автоматически. Скопируйте выделенную ссылку.";
    }
    return;
  }
  if (el.dataset.downloadQuiz) {
    const id = el.dataset.downloadQuiz;
    document.getElementById("quiz-dialog")?.close();
    await run("Готовим файл игры", () => downloadQuiz(id));
    return;
  }
  if (el.dataset.catalogCategory) {
    catalogCategory = el.dataset.catalogCategory;
    render();
    document
      .querySelector(`[data-catalog-category="${catalogCategory}"]`)
      ?.focus({ preventScroll: true });
    return;
  }
  if (el.dataset.catalogSource) {
    catalogSource = el.dataset.catalogSource;
    render();
    return;
  }
  if (el.dataset.view) {
    navigate(el.dataset.view);
    return;
  }
  if (el.dataset.result) {
    playReturnView = "adaptation";
    sessionStorage.setItem("playReturn", playReturnView);
    await run("Открываем результат", async () => {
      session = await api("sessions/" + el.dataset.result);
      guestQuiz = "";
      selectedQuiz = session.quizId;
      const p = state.packs.find((p) =>
        p.quizzes.some((q) => q.id === selectedQuiz),
      );
      if (p) selectedPack = p.id;
      view = "play";
      location.hash = view;
      render();
    });
    return;
  }
  if (el.dataset.category) {
    topicCategory = el.dataset.category;
    render();
    document
      .querySelector(`[data-category="${topicCategory}"]`)
      ?.focus({ preventScroll: true });
    return;
  }
  if (el.dataset.editQuiz) {
    if (!leaveEditor()) return;
    document.getElementById("quiz-dialog")?.close();
    selectedQuiz = el.dataset.editQuiz;
    const owner = state.packs.find((p) =>
      p.quizzes.some((q) => q.id === selectedQuiz),
    );
    if (owner) {
      selectedPack = owner.id;
      localStorage.setItem("pack", selectedPack);
    }
    selectedQuestion = "";
    mobileQuestionOpen = false;
    localStorage.setItem("quiz", selectedQuiz);
    navigate("studio");
    return;
  }
  if (el.dataset.catalogTopic) {
    catalogTopic =
      el.dataset.catalogTopic === "all" ? "" : el.dataset.catalogTopic;
    catalogSource = "";
    location.hash = catalogTopic ? "catalog/" + catalogTopic : "catalog";
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (el.dataset.playQuiz) {
    if (!leaveEditor()) return;
    playReturnView = view === "games" ? "games" : "catalog";
    motionOrigin = (el.closest("article") || el)
      .getBoundingClientRect()
      .toJSON();
    sessionStorage.setItem("playReturn", playReturnView);
    document.getElementById("quiz-dialog")?.close();
    await run("Открываем быструю игру", async () => {
      selectedQuiz = el.dataset.playQuiz;
      const pack = allPacks().find((p) =>
        p.quizzes.some((q) => q.id === selectedQuiz),
      );
      if (!pack) throw new Error("Не удалось найти викторину");
      selectedPack = pack.id;
      localStorage.setItem("pack", selectedPack);
      localStorage.setItem("quiz", selectedQuiz);
      guestQuiz = "";
      session = await api(`quizzes/${selectedQuiz}/start`, "POST", {});
      sessionStorage.setItem("session", session.id);
      feedback = false;
      view = "play";
      location.hash = view;
      render();
      window.scrollTo(0, 0);
    });
    return;
  }
  if (el.dataset.topic) {
    if (el.classList.contains("hero-featured")) {
      topicQuery = "";
      topicCategory = "all";
    }
    selectedTopic = el.dataset.topic;
    mobileSourceOpen = matchMedia("(max-width:1099px)").matches;
    render();
    return;
  }
  if (el.dataset.pack) {
    if (!leaveEditor()) return;
    selectedPack = el.dataset.pack;
    localStorage.setItem("pack", selectedPack);
    selectedQuiz = "";
    navigate("games");
    return;
  }
  if (el.dataset.quiz) {
    if (!leaveEditor()) return;
    selectedQuiz = el.dataset.quiz;
    selectedQuestion = "";
    mobileQuestionOpen = false;
    render();
    return;
  }
  if (el.dataset.question) {
    if (!leaveEditor()) return;
    selectedQuestion = el.dataset.question;
    mobileQuestionOpen = true;
    render();
    if (matchMedia("(max-width:699px)").matches)
      document.querySelector(".edit-panel")?.scrollIntoView({ block: "start" });
    return;
  }
  if (el.dataset.answer !== undefined) {
    el.classList.add("answer-pending");
    el.setAttribute("aria-busy", "true");
    await run("Проверяем и сохраняем ответ", async () => {
      session = await api(`sessions/${session.id}/answer`, "POST", {
        questionId: session.current.id,
        choice: Number(el.dataset.answer),
      });
      feedback = !session.finished;
      if (!guestQuiz && session.mode !== "duel") await sync();
      render();
      window.scrollTo(0, 0);
    });
    el.classList.remove("answer-pending");
    el.removeAttribute("aria-busy");
    return;
  }
  const act = el.dataset.act;
  if (act === "close-quiz") {
    document.getElementById("quiz-dialog")?.close();
    return;
  }
  if (act === "clear-catalog") {
    catalogQuery = "";
    catalogCategory = "all";
    render();
    document.getElementById("catalog-search")?.focus();
    return;
  }
  if (act === "practice" || act === "review") {
    if (!leaveEditor()) return;
    const path =
      act === "review" ? `sessions/${session.id}/review` : "practice/start";
    playReturnView = guestQuiz ? "studio" : "catalog";
    sessionStorage.setItem("playReturn", playReturnView);
    motionOrigin = (el.closest("section") || el)
      .getBoundingClientRect()
      .toJSON();
    await run("Собираем вопросы для повторения", async () => {
      session = await api(path, "POST", {});
      sessionStorage.setItem("session", session.id);
      feedback = false;
      view = "play";
      if (!guestQuiz) location.hash = view;
      render();
      window.scrollTo(0, 0);
    });
    return;
  }
  if (act === "close-source") {
    closeTopicSource();
    return;
  }
  if (act === "clear-search") {
    topicQuery = "";
    topicCategory = "all";
    render();
    document.getElementById("topic-search")?.focus();
    return;
  }
  if (act === "show-questions") {
    if (!mobileQuestionOpen || !leaveEditor()) return;
    mobileQuestionOpen = false;
    render();
    return;
  }
  if (act === "show-question") {
    if (mobileQuestionOpen) return;
    mobileQuestionOpen = true;
    render();
    return;
  }

  if (["play", "ready", "share", "export"].includes(act) && !leaveEditor())
    return;
  if (act === "share") {
    showQuizDialog(selectedQuiz);
    return;
  }
  if (act === "export") {
    await run("Готовим файл игры", () => downloadQuiz(selectedQuiz));
    return;
  }

  if (act === "retry-image") {
    const m = el.closest(".media"),
      img = m.querySelector("img");
    m.querySelector(".media-error").hidden = true;
    img.hidden = false;
    const u = img.getAttribute("src");
    img.removeAttribute("src");
    img.setAttribute("src", u);
    return;
  }
  if (act === "next") {
    feedback = false;
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (act === "exit-play") {
    session = null;
    navigate(playReturnView, { keepCatalog: true });
    return;
  }
  if (act === "refresh") {
    await run("Загружаем рейтинг и материалы Wikimedia", async () => {
      const date = $("#feed-date").value;
      await api("topics/refresh", "POST", { date });
      await sync();
      render();
      toast("Темы обновлены из реальных источников");
    });
  }
  if (act === "snapshot")
    await run("Открываем сохранённые источники", async () => {
      await api("topics/snapshot", "POST", {});
      await sync();
      render();
    });
  if (act === "generate") {
    mobileSourceOpen = false;
    document.getElementById("topic-dialog")?.close();
  }
  if (act === "generate")
    await run("Собираем пять викторин из проверяемых фактов", async () => {
      const p = await api("generate", "POST", { topicId: selectedTopic });
      selectedPack = p.id;
      localStorage.setItem("pack", p.id);
      selectedQuiz = "";
      mobileQuestionOpen = false;
      await sync();
      mobileSourceOpen = false;
      view = "games";
      location.hash = view;
      render();
      window.scrollTo(0, 0);
      toast("Созданы 5 викторин. Выберите пробную игру или откройте редактор.");
    });
  if (act === "ready")
    await run("Сохраняем результат проверки", async () => {
      await api(`quizzes/${selectedQuiz}/ready`, "POST", {});
      await sync();
      render();
      toast("Викторина проверена. Теперь можно поделиться игрой.");
    });
  if (act === "play")
    await run("Готовим игровой маршрут", async () => {
      if (view !== "play") {
        playReturnView = "studio";
        sessionStorage.setItem("playReturn", playReturnView);
      }
      const q = guestQuiz
        ? { id: guestQuiz }
        : view === "play" && session?.mode !== "review"
          ? { id: session.quizId }
          : activeQuiz(activePack());
      if (!q) throw new Error("Сначала создайте викторины");
      session = await api(`quizzes/${q.id}/start`, "POST", {});
      sessionStorage.setItem("session", session.id);
      feedback = false;
      view = "play";
      if (!guestQuiz) location.hash = view;
      render();
      window.scrollTo(0, 0);
    });
  if (act === "reset")
    await run("Сбрасываем параметры адаптации", async () => {
      await api("adaptation/reset", "POST", {});
      await sync();
      render();
      toast("Оценка снова 60%. Правки и результаты игр сохранены.");
    });
});
$("#app").addEventListener("submit", async (e) => {
  if (e.target.id === "edit-form") e.preventDefault();
  if (await submitCreation(e)) return;
  if (e.target.id !== "edit-form") return;
  e.preventDefault();
  const form = e.target;
  const data = new FormData(form),
    q = activeQuiz(activePack());
  await run("Сохраняем редакторские правки", async () => {
    await api(`quizzes/${q.id}/questions/${selectedQuestion}`, "PUT", {
      prompt: data.get("prompt"),
      options: data.getAll("option"),
      correct: Number(data.get("correct")),
      version: q.version,
    });
    dirty = false;
    await sync();
    render();
    toast("Изменения сохранены. Они появятся в следующей игре.");
  });
});
$("#app").addEventListener(
  "error",
  (e) => {
    if (e.target.tagName === "IMG") {
      e.target.hidden = true;
      const media = e.target.closest(".media");
      if (media) media.querySelector(".media-error").hidden = false;
      else e.target.parentElement.classList.add("missing");
    }
  },
  true,
);
$("#app").addEventListener(
  "load",
  (e) => {
    if (e.target.tagName === "IMG" && e.target.closest(".play-media"))
      document
        .querySelectorAll("[data-answer]")
        .forEach((b) => (b.disabled = false));
  },
  true,
);
$("#app").addEventListener("input", (e) => {
  if (handleCreationInput(e)) return;
  if (e.target.id === "catalog-search") {
    const pos = e.target.selectionStart;
    catalogQuery = e.target.value;
    render();
    const input = document.getElementById("catalog-search");
    input?.focus();
    if (input && pos !== null) input.setSelectionRange(pos, pos);
    return;
  }
  if (e.target.id === "topic-search") {
    const pos = e.target.selectionStart;
    topicQuery = e.target.value;
    render();
    const input = document.getElementById("topic-search");
    input?.focus();
    if (input && pos !== null) input.setSelectionRange(pos, pos);
    return;
  }
  if (e.target.closest("#edit-form")) {
    dirty = true;
    const el = document.querySelector(".save-indicator");
    if (el) {
      el.textContent = "Есть несохранённые правки";
      el.classList.add("unsaved");
    }
  }
});
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("hashchange", async () => {
  if (location.hash.startsWith("#duel/")) {
    await loadDuel(location.hash.slice(6));
    return;
  }
  const raw = location.hash.slice(1) || "catalog",
    v = raw.startsWith("catalog/") ? "catalog" : raw;
  const nextTopic =
    v === "catalog"
      ? raw.startsWith("catalog/")
        ? raw.slice(8)
        : ""
      : catalogTopic;
  if (v !== view || nextTopic !== catalogTopic) {
    if (dirty) {
      history.replaceState(null, "", "#" + view);
      showLeaveDialog();
      return;
    }
    if (v === "play" && !session) {
      const id = sessionStorage.getItem("session"),
        targetHash = location.hash;
      if (id) {
        try {
          const restored = await api("sessions/" + id);
          if (location.hash !== targetHash) return;
          session = restored;
          feedback = false;
        } catch {
          view = "catalog";
          catalogTopic = "";
          history.replaceState(null, "", "#catalog");
          render();
          return;
        }
      } else {
        view = "catalog";
        catalogTopic = "";
        history.replaceState(null, "", "#catalog");
        render();
        return;
      }
    }
    if (!state) await sync();
    if (v === "catalog") catalogTopic = nextTopic;
    view = v;
    render();
    window.scrollTo(0, 0);
  }
});
(async () => {
  try {
    if (view.startsWith("duel/")) {
      await loadDuel(view.slice(5));
      return;
    }
    if (view.startsWith("quiz/")) {
      guestQuiz = view.slice(5);
      await api("quizzes/" + encodeURIComponent(guestQuiz) + "/preview");
      session = await api(
        "quizzes/" + encodeURIComponent(guestQuiz) + "/start",
        "POST",
        {},
      );
      view = "play";
      render();
      return;
    }
    await sync();
    if (view === "play") {
      const id = sessionStorage.getItem("session");
      if (id) session = await api("sessions/" + id);
      else view = "library";
    }
    render();
  } catch (e) {
    $("#app").innerHTML =
      `<div class="boot-error"><h1>Не удалось открыть Квизли</h1><p>${esc(e.message)}</p><button id="reload">Повторить</button></div>`;
    $("#reload").onclick = () => location.reload();
  }
})();
$("#app").addEventListener("keydown", (e) => {
  const tab = e.target.closest('[role="tab"]');
  if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
    return;
  e.preventDefault();
  if (dirty) {
    showLeaveDialog();
    return;
  }
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
  let i = tabs.indexOf(tab);
  i =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? tabs.length - 1
        : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  tabs[i].focus();
  tabs[i].click();
});
