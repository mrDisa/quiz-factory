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
const num = (n) => new Intl.NumberFormat("ru").format(n);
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
  playReturnView = ["topics", "games", "studio", "adaptation"].includes(
    sessionStorage.getItem("playReturn"),
  )
    ? sessionStorage.getItem("playReturn")
    : "games";
let view = location.hash.slice(1) || "topics";
const levels = ["", "Базовый", "Средний", "Сложный"];
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const x = await r.json();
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
      `${x.stage ? ({ sources: "Источники", generation: "Генерация", editing: "Редактирование", save: "Сохранение", answer: "Ответ" }[x.stage] || x.stage) + ": " : ""}${x.error || "Ошибка запроса"}`,
    );
  return x;
}
async function sync() {
  state = await api("state");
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
  return `<div class="media ${play ? "play-media" : ""}"><img src="${esc(url)}" alt="${play ? "Иллюстрация к вопросу" : "Изображение из исходной статьи"}"><div class="media-error" hidden><span>Не удалось загрузить изображение</span><button data-act="retry-image">Повторить загрузку</button></div></div>${source ? `<div class="image-credit">${link(source, "Источник изображения и права")}</div>` : ""}`;
}
async function navigate(v) {
  if (busy || !leaveEditor()) return;
  view = v;
  location.hash = v;
  render();
  window.scrollTo(0, 0);
  if (["library", "adaptation"].includes(v)) {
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
    topics:
      '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    library:
      '<rect x="5" y="4" width="15" height="17" rx="2"/><path d="M9 9h7M9 13h7M9 17h4M2 8v12"/>',
    adaptation: '<path d="M4 20V10M12 20V4M20 20v-7"/>',
  };
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${paths[name]}</svg>`;
}
function brand() {
  return "квизли";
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
  return `<a class="skip-link" href="#main-content">К содержимому</a><header class="app-header"><a class="brand" href="#topics" aria-label="Квизли, на главную">${brand()}</a><nav aria-label="Основная навигация">${[
    ["topics", "Темы"],
    ["library", "Мои викторины"],
    ["adaptation", "Результаты"],
  ]
    .map(
      ([key, title]) =>
        `<button data-view="${key}" ${key === current ? 'aria-current="page"' : ""} class="${key === current ? "active" : ""}">${icon(key)}<span>${title}</span></button>`,
    )
    .join(
      "",
    )}</nav><a class="header-about" href="https://github.com/mrDisa/quiz-factory" target="_blank" rel="noopener noreferrer">О проекте ↗</a></header><main id="main-content" class="app-main" tabindex="-1"><div class="context-bar ${view === "topics" ? "home-context" : ""}"><span>${esc({ topics: "Темы для новой игры", library: "Ваша коллекция", games: "Викторины набора", studio: "Редактор викторины", adaptation: "Результаты игр" }[view] || "Темы")}</span>${view === "studio" ? saveIndicator() : '<span class="context-note">Викторины на интересные темы</span>'}</div>${content}<footer class="app-footer"><a class="brand" href="#topics">${brand()}</a><span>От интересной темы — к готовой игре.</span><a href="https://github.com/mrDisa/quiz-factory#readme" target="_blank" rel="noopener noreferrer">Как это работает ↗</a></footer></main>`;
}
function topicSource(t) {
  if (!t)
    return '<div class="empty"><h2>Выберите тему</h2><p>Здесь появятся материал и действие для создания викторин.</p></div>';
  return `<div class="panel-heading"><span class="eyebrow">Ваша следующая викторина</span><span class="badge source">Wikipedia</span></div>${media(t.image, t.imageSource)}<h2>${esc(t.title)}</h2><p class="topic-description">${esc(t.description)}</p><details class="material-text"><summary>Прочитать материал <span>На английском</span></summary><p class="source-extract" lang="en">${esc(t.extract)}</p></details><div class="source-links">${link(t.url, "Открыть статью")}${link("https://www.wikidata.org/wiki/" + t.id, "Проверить факты")}</div><div class="recipe"><strong>Из этой темы получится пять игр</strong><p>Выбор ответа, «верно или нет» и узнавание по изображению. Вопросы можно изменить перед отправкой.</p></div><button class="button primary wide" data-act="generate">Создать 5 викторин <span aria-hidden="true">↗</span></button><p class="fine-print">Сначала проверка вопросов, затем игра или отправка.</p>`;
}
function topicGroup(t) {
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
function quickGame() {
  for (const p of [...state.packs].reverse()) {
    const q =
      p.quizzes.find(
        (q) => q.status === "ready" && q.title.includes("Визуальная"),
      ) || p.quizzes.find((q) => q.status === "ready");
    if (q) return { p, q };
  }
  return null;
}
function topicsView() {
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
  return `<section class="topic-hero"><div class="hero-copy"><h1>Во что<br><span>сыграем?</span></h1><p>Выберите тему, соберите свою викторину <br>и отправьте друзьям.</p><a class="hero-browse" href="#topic-gallery">Найти свою тему <span aria-hidden="true">↓</span></a></div>${featured ? `<button class="hero-featured" ${game ? `data-play-quiz="${esc(game.q.id)}"` : `data-topic="${esc(featured.id)}"`}><div class="featured-photo"><img src="${esc(featured.image)}" alt=""><span class="featured-format">${game ? "4 вопроса" : "5 викторин"}</span></div><div class="featured-copy"><span class="featured-label">${game ? "Быстрая игра" : "Попробуйте эту тему"}</span><h2>${esc(featured.title)}</h2><span class="featured-action">${game ? "Сыграть сейчас" : "Посмотреть тему"} <span aria-hidden="true">↗</span></span></div></button>` : ""}</section><section class="browse-section" id="topic-gallery"><div class="browse-heading"><div><h2>${query ? "Вот что нашлось" : "Темы для новых викторин"}</h2><p class="browse-explainer">Выберите материал — из него можно собрать пять игр.</p></div><div class="search-wrap"><label class="sr-only" for="topic-search">Найти тему</label><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input id="topic-search" type="search" placeholder="Имя, фильм или событие" value="${esc(topicQuery)}" autocomplete="off"></div></div><div class="topic-filter-row"><div class="topic-filters" role="group" aria-label="Категории тем">${Object.entries(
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
    )}</div><span class="topic-count" role="status">${topics.length} ${plural(topics.length, "тема", "темы", "тем")}</span></div><div class="topics-layout"><section class="topic-list" aria-label="Темы">${topics.map((t, i) => `<button class="topic-card palette-${i % 4} ${t.id === selectedTopic ? "selected" : ""}" data-topic="${esc(t.id)}" aria-pressed="${t.id === selectedTopic}"><div class="topic-card-top"><span class="category-tag">${categoryNames[topicGroup(t)]}</span><span class="topic-views">${num(t.views)} просмотров</span></div><div class="topic-card-body"><div class="topic-card-copy"><h3>${esc(t.title)}</h3><p>${esc(t.description)}</p></div><div class="topic-cover"><img src="${esc(t.image)}" alt="" loading="lazy"><span class="cover-placeholder" aria-hidden="true">?</span></div></div><div class="topic-meta"><span class="topic-select">${t.id === selectedTopic ? "Материал выбран" : "Открыть материал"}</span><span class="card-open" aria-hidden="true">↗</span></div></button>`).join("") || `<div class="empty topic-empty"><h3>Темы не нашлись</h3><p>Попробуйте другое имя или сбросьте фильтры.</p><button class="button secondary" data-act="clear-search">Сбросить поиск</button></div>`}<details class="info-note"><summary>Откуда берутся темы?</summary><p>${t?.mode === "snapshot" ? "Это готовая подборка из рейтинга Wikipedia." : "Это темы из ежедневного рейтинга Wikipedia."} Просмотры показывают интерес к статье за ${esc(t?.date || "выбранный день")}, а не число игроков.</p><div class="feed-controls"><label class="sr-only" for="feed-date">Дата статистики</label><input type="date" id="feed-date" value="${esc(t?.date || "2026-12-06")}"><button class="button secondary" data-act="refresh">Обновить темы</button><button class="text-button" data-act="snapshot">Готовая подборка</button></div>${t ? link("https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/" + t.date.replaceAll("-", "/"), "Статистика Wikimedia") : ""}</details></section><aside class="source-panel desktop-source" aria-label="Исходные материалы">${topicSource(t)}</aside></div></section>${mobileSourceOpen ? `<dialog id="topic-dialog" class="topic-dialog" aria-label="Выбранная тема"><div class="dialog-heading"><span>Материал для викторины</span><button class="icon-button" data-act="close-source" aria-label="Закрыть материал">×</button></div><section class="source-panel">${topicSource(t)}</section></dialog>` : ""}`;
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
              `<button class="pack-card" data-pack="${esc(p.id)}"><div class="pack-cover"><img src="${esc(p.topic.image)}" alt="" loading="lazy"><span class="pack-game-count">5 игр</span><span class="card-open" aria-hidden="true">↗</span></div><div class="pack-content"><div class="topic-card-top"><span>Wikipedia</span><span>${p.quizzes.filter((q) => q.status === "ready").length} из 5 готовы</span></div><h2>${esc(p.topic.title)}</h2><div class="pack-progress" aria-hidden="true"><span data-ready="${p.quizzes.filter((q) => q.status === "ready").length}"></span></div><p class="pack-created">${esc(new Date(p.created).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))}</p><span class="pack-open">Выбрать игру <span aria-hidden="true">↗</span></span></div></button>`,
          )
          .join("")}</div>`
      : `<div class="empty large"><div class="empty-symbol" aria-hidden="true">↗</div><h2>Здесь будут ваши игры</h2><p>Выберите интересную тему — мы подготовим вопросы.<br>Потом их можно проверить, изменить и отправить.</p><button class="button primary" data-view="topics">Выбрать тему ↗</button></div>`
  }`;
}
function gamesView() {
  const p = activePack();
  if (!p) return libraryView();
  selectedPack = p.id;
  return `<section class="games-head"><button class="text-button" data-view="library">← Все наборы</button><div class="page-head"><div><span class="eyebrow">Викторины по теме</span><h1>${esc(p.topic.title)}</h1><p>Нажмите «Играть» или «Попробовать», чтобы пройти квиз. «Редактировать» открывает вопросы и ответы.</p></div></div></section><div class="games-grid">${p.quizzes.map((q, i) => `<article class="game-card palette-${i % 4}"><div class="game-card-heading"><span class="game-format">${q.questions.some((x) => x.kind === "image") ? "Узнать по фото" : q.questions.every((x) => x.kind === "boolean") ? "Верно или нет" : "Выбор ответа"}</span>${badge(q)}</div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)}</p><span class="game-length">4 вопроса за игру</span><div class="game-card-actions"><button class="button primary" data-play-quiz="${esc(q.id)}">${q.status === "ready" ? "Играть" : "Попробовать"} <svg viewBox="0 0 20 20" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6 3.5 16 10 6 16.5Z"/></svg></button><button class="button secondary" data-edit-quiz="${esc(q.id)}">Редактировать</button></div>${q.status === "ready" ? '<span class="game-note">Проверена · можно отправлять друзьям</span>' : '<span class="game-note">Пробная игра. Перед отправкой проверьте вопросы.</span>'}</article>`).join("")}</div>`;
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
  return `<section class="studio-head"><button class="text-button" data-view="games">← К играм набора</button><div class="page-head compact"><div><h1>${esc(p.topic.title)}</h1><p>${link(p.topic.url, "Исходная статья")} · ${num(p.topic.views)} просмотров за ${esc(p.topic.date)}</p></div><button class="button primary" data-act="play">${q.status === "ready" ? "Играть" : "Попробовать игру"}</button></div></section><div class="quiz-tabs" role="tablist" aria-label="Викторины набора">${p.quizzes.map((x, i) => `<button role="tab" aria-selected="${x.id === q.id}" data-quiz="${esc(x.id)}" class="${x.id === q.id ? "selected" : ""}">${esc(x.title)}<span class="status-dot ${x.status === "ready" ? "green" : ""}"></span></button>`).join("")}</div><div class="editor-toolbar"><div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)} · 4 вопроса за игру</p></div><div class="toolbar-actions">${badge(q)}<button class="button ${q.status === "ready" ? "secondary" : "primary"}" data-act="ready" ${q.status === "ready" ? "disabled" : ""}>${q.status === "ready" ? "Проверено" : "Завершить проверку"}</button></div></div><section class="share-strip"><div><strong>${q.status === "ready" ? "Викториной можно поделиться" : "Проверьте вопросы перед отправкой"}</strong><p>${q.status === "ready" ? "Откройте игру по ссылке или скачайте её одним файлом." : "Проверьте ответы и нажмите «Завершить проверку»."}</p></div><div class="toolbar-actions"><button class="button secondary" data-act="share" ${q.status === "ready" ? "" : "disabled"}>Скопировать ссылку</button><button class="button primary" data-act="export" ${q.status === "ready" ? "" : "disabled"}>Скачать игру</button></div></section><div class="editor-mobile-switch" role="group" aria-label="Режим редактора"><button data-act="show-questions" class="${mobileQuestionOpen ? "" : "active"}">Вопросы <span>${q.questions.length}</span></button><button data-act="show-question" class="${mobileQuestionOpen ? "active" : ""}">Редактирование</button></div><div class="editor-layout ${mobileQuestionOpen ? "question-open" : "list-open"}"><section class="question-list" aria-label="Банк вопросов">${q.questions.map((x, i) => `<button data-question="${esc(x.id)}" class="question-card ${x.id === question.id ? "selected" : ""}"><span class="mini-label">${x.kind === "image" ? "По изображению" : x.kind === "boolean" ? "Верно или нет" : "Выбор ответа"}</span><h3>${esc(x.prompt)}</h3><div class="question-meta"><span>${levels[x.difficulty]}</span>${x.edited ? "<span>Правка редактора</span>" : "<span>Из источника</span>"}</div></button>`).join("")}</section><section class="edit-panel"><div class="panel-heading"><span class="eyebrow">Вопрос ${q.questions.findIndex((x) => x.id === question.id) + 1} из ${q.questions.length}</span><span class="badge source">${levels[question.difficulty]}</span></div>${question.image ? media(question.image, question.imageSource) : ""}<form id="edit-form"><label for="prompt">Текст вопроса</label><textarea id="prompt" name="prompt" required maxlength="600">${esc(question.prompt)}</textarea><div class="answers-heading"><label>Варианты ответа</label><span>Отметьте правильный</span></div>${question.options.map((o, i) => `<div class="edit-answer"><input type="radio" name="correct" value="${i}" aria-label="Верный вариант ${i + 1}" ${i === question.correct ? "checked" : ""}><input aria-label="Вариант ответа ${i + 1}" name="option" value="${esc(o)}" required maxlength="250"></div>`).join("")}<div class="evidence"><span class="mini-label">Источник ответа</span><p>${esc(p.topic.title)} → ${esc(question.evidence.property)} → <strong>${esc(question.evidence.value)}</strong></p>${link(question.evidence.url, "Открыть конкретный факт")}<details><summary>Происхождение и правки</summary><p>Получено: ${esc(question.evidence.retrieved)}</p><p class="break">Запись источника: ${esc(question.evidence.claim || "изображение статьи")}</p><p>${question.edited ? "Вопрос изменён. Сверьте ответ с материалом перед отправкой игры." : "Вопрос составлен по этому материалу."}</p></details></div><div class="form-bottom"><span>После правки потребуется повторная проверка</span><button class="button primary" type="submit">Сохранить правки</button></div></form></section></div>`;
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
    results = state.results || [],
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
  const s = session,
    q = s.current;
  const last = s.answers.at(-1);
  return `<div class="player-shell"><header class="player-header">${guestQuiz ? `<span class="brand">${brand()}</span>` : `<a class="brand dark" href="#topics">${brand()}</a>`}${guestQuiz ? '<span class="guest-label">Игра по приглашению</span>' : `<button class="text-button" data-act="exit-play">${{ topics: "← На главную", games: "← К играм", studio: "← В редактор", adaptation: "← К результатам" }[playReturnView]}</button>`}</header><main class="player-main"><div class="eyebrow">${esc(q?.kind === "image" && !feedback ? s.title.split(" · ")[0] : s.title)}</div>${s.finished ? `<section class="result-screen"><div class="result-complete" aria-hidden="true"><svg viewBox="0 0 48 48" width="42" height="42" fill="none"><path d="m12 24 8 8 16-17" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div><h1>${s.score === s.total ? "Все ответы верные!" : s.score >= s.total / 2 ? "Хороший результат!" : "Попробуем ещё раз?"}</h1><p class="score">${s.score}<span> / ${s.total}</span></p><p>Верных ответов · один балл за каждый правильный</p><div class="result-actions"><button class="button primary" data-act="play">Сыграть ещё раз</button>${guestQuiz ? "" : '<button class="button secondary" data-view="adaptation">Посмотреть результаты</button>'}</div><div class="result-breakdown">${s.answers.map((x, i) => `<details><summary><span>${x.answer.correct ? "✓" : "×"}</span> ${i + 1}. ${esc(x.question.prompt)}</summary><p>Ваш ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный ответ: <b>${esc(x.question.options[x.question.correct])}</b></p>${link(x.question.evidence.url, "Проверить по источнику")}</details>`).join("")}</div></section>` : feedback && last ? `<section class="feedback-card"><div class="feedback-icon ${last.answer.correct ? "good" : "bad"}">${last.answer.correct ? "✓" : "×"}</div><h1>${last.answer.correct ? "Верно!" : "Не совсем"}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url, "Проверить источник")}</div><p class="adapt-hint">Дальше — ${levels[q.difficulty].toLowerCase()} вопрос.</p><button class="button primary wide" data-act="next">Следующий вопрос →</button></section>` : `<div class="play-progress"><span>ВОПРОС ${s.answers.length + 1} / ${s.total}</span><span>${levels[q.difficulty]} · ${q.kind === "image" ? "визуальный раунд" : q.kind === "boolean" ? "верю / не верю" : "один верный ответ"}</span></div><progress max="4" value="${s.answers.length}" aria-label="Прогресс прохождения"></progress><section class="play-question"><h1>${esc(q.prompt)}</h1>${q.image ? media(q.image, q.imageSource, true) : ""}<div class="play-options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}<b>↗</b></button>`).join("")}</div><p class="fine-print">Выберите один ответ. После выбора покажем объяснение.</p></section>`}</main><footer>Квизли<span></span></footer></div>`;
}
let previousFrame = null;
function render() {
  const playing = session && view === "play";
  const content = playing
    ? player()
    : shell(
        (
          {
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
  else if (playing && prev.step !== frame.step) motion = "play";
  else if (view === "studio" && prev.quiz !== frame.quiz) motion = "quiz";
  else if (
    view === "studio" &&
    (prev.question !== frame.question || prev.mobile !== frame.mobile)
  )
    motion = "question";
  else if (view === "topics" && prev.category !== frame.category)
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
  const layer = document.createElement("div");
  layer.className = "loading-overlay";
  layer.setAttribute("role", "status");
  layer.innerHTML = `<div><span class="spinner"></span><h2>${esc(label)}</h2><p>Это может занять немного времени. Можно дождаться результата или повторить при ошибке.</p></div>`;
  document.body.append(layer);
  try {
    await fn();
  } catch (e) {
    operationError(label, fn, e.message);
  } finally {
    busy = false;
    layer.remove();
  }
}
$("#app").addEventListener("click", async (e) => {
  const sectionLink = e.target.closest(
    'a[href="#topic-gallery"],a[href="#main-content"]',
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
  const home = e.target.closest('a[href="#topics"]');
  if (home) {
    e.preventDefault();
    navigate("topics");
    return;
  }
  const el = e.target.closest("button");
  if (!el || busy) return;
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
    selectedQuiz = el.dataset.editQuiz;
    selectedQuestion = "";
    mobileQuestionOpen = false;
    localStorage.setItem("quiz", selectedQuiz);
    navigate("studio");
    return;
  }
  if (el.dataset.playQuiz) {
    if (!leaveEditor()) return;
    playReturnView = view === "games" ? "games" : "topics";
    sessionStorage.setItem("playReturn", playReturnView);
    await run("Открываем быструю игру", async () => {
      selectedQuiz = el.dataset.playQuiz;
      const pack = state.packs.find((p) =>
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
    await run("Проверяем и сохраняем ответ", async () => {
      session = await api(`sessions/${session.id}/answer`, "POST", {
        questionId: session.current.id,
        choice: Number(el.dataset.answer),
      });
      feedback = !session.finished;
      if (!guestQuiz) await sync();
      render();
      window.scrollTo(0, 0);
    });
    return;
  }
  const act = el.dataset.act;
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
    try {
      await navigator.clipboard.writeText(
        location.origin + "/#quiz/" + selectedQuiz,
      );
      toast("Ссылка скопирована. По ней открывается только игра.");
    } catch {
      toast("Не удалось скопировать ссылку. Попробуйте скачать игру.", true);
    }
    return;
  }
  if (act === "export") {
    await run("Готовим файл игры", async () => {
      const r = await fetch(`/api/quizzes/${selectedQuiz}/export`);
      if (!r.ok) {
        const x = await r.json();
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
      toast("Игра скачана. Откройте HTML-файл в браузере.");
    });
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
    sessionStorage.removeItem("session");
    navigate(playReturnView);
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
      const q = guestQuiz ? { id: guestQuiz } : activeQuiz(activePack());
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
window.addEventListener("hashchange", () => {
  const v = location.hash.slice(1) || "topics";
  if (v !== view) {
    if (dirty) {
      history.replaceState(null, "", "#" + view);
      showLeaveDialog();
      return;
    }
    view = v;
    render();
  }
});
(async () => {
  try {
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
