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
  guestQuiz = "";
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
      await sync();
      if (view === v && !dirty) render();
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
  return '<span class="brand-mark">к</span>квизли';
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
  const current = ["library", "studio"].includes(view) ? "library" : view;
  return `<aside class="sidebar"><a class="brand" href="#topics">${brand()}</a><nav aria-label="Основная навигация">${[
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
    )}</nav><div class="sidebar-bottom"><p>Викторины на темы,<br>которые вам интересны.</p><a href="https://github.com/mrDisa/quiz-factory" target="_blank" rel="noopener noreferrer">О проекте ↗</a></div></aside><main><header class="topbar"><span>${esc({ topics: "Темы для викторин", library: "Мои викторины", studio: "Редактор викторины", adaptation: "Результаты игр" }[view] || "Темы")}</span>${saveIndicator()}</header>${content}<footer><span>Квизли</span><a href="https://github.com/mrDisa/quiz-factory#readme" target="_blank" rel="noopener noreferrer">Как это работает ↗</a></footer></main>`;
}
function topicsView() {
  const t = state.topics.find((t) => t.id === selectedTopic);
  return `<section class="page-head"><div><h1>Выберите тему викторины</h1><p>Выберите материал — получите пять игр с вопросами, которые можно проверить и отредактировать.</p></div></section><section class="source-toolbar"><div><b>Популярное в Wikipedia</b><p>${t?.mode === "snapshot" ? "Подборка для знакомства" : "Обновлённая подборка"} · ${esc(t?.date || "Нет данных")}</p></div><div class="toolbar-actions"><label class="sr-only" for="feed-date">Дата статистики</label><input type="date" id="feed-date" value="${esc(t?.date || "2026-12-06")}"><button class="button secondary" data-act="refresh">Обновить темы</button><button class="text-button" data-act="snapshot">Готовая подборка</button></div></section><div class="topics-layout"><section class="topic-list" aria-label="Темы">${state.topics.map((t, i) => `<button class="topic-card ${t.id === selectedTopic ? "selected" : ""}" data-topic="${esc(t.id)}"><div><span class="mini-label">Место ${t.rank} по просмотрам</span><h2>${esc(t.title)}</h2><p>${esc(t.description)}</p><div class="topic-meta"><span class="views">${num(t.views)}</span><span>просмотров / сутки</span></div></div><span class="card-arrow">↗</span></button>`).join("") || '<div class="empty">Тем пока нет. Загрузите срез или обновите данные.</div>'}<div class="info-note"><b>Почему эти темы?</b><p>Темы выбраны по числу просмотров статей за указанный день. Источник — ежедневная статистика Wikipedia.</p>${t ? link(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${t.date.replaceAll("-", "/")}`, "Проверить статистику") : ""}</div></section><section class="source-panel" aria-label="Исходные материалы">${t ? `<div class="panel-heading"><span class="eyebrow">О теме</span><span class="badge source">Wikipedia</span></div>${media(t.image, t.imageSource)}<h2>${esc(t.title)}</h2><details class="material-text"><summary>Прочитать материал <span>На английском</span></summary><p class="source-extract" lang="en">${esc(t.extract)}</p></details><div class="source-links">${link(t.url, "Статья Wikipedia")}${link("https://www.wikidata.org/wiki/" + t.id, "Структурированные факты")}</div><div class="recipe"><div><b>Что получится</b><p>Пять коротких игр: вопросы с вариантами, «верно или нет» и узнавание по изображению.</p></div></div><button class="button primary wide" data-act="generate">Создать 5 викторин <span>→</span></button><p class="fine-print">Сначала проверьте вопросы. Затем можно пройти игру или поделиться ею.</p>` : '<div class="empty">Выберите тему слева</div>'}</section></div>`;
}
function libraryView() {
  return `<section class="page-head"><div><h1>Мои викторины</h1><p>Здесь остаются созданные игры и все ваши правки.</p></div><button class="button primary" data-view="topics">Создать викторины</button></section>${
    state.packs.length
      ? `<div class="pack-grid">${[...state.packs]
          .reverse()
          .map(
            (p) =>
              `<button class="pack-card" data-pack="${esc(p.id)}"><div class="pack-art"><span>5</span><small>ВИКТОРИН<br>ОДНА ТЕМА</small></div><div class="pack-content"><span class="mini-label">${esc(p.topic.date)} · WIKIPEDIA</span><h2>${esc(p.topic.title)}</h2><p>${p.quizzes.filter((q) => q.status === "ready").length} из 5 готовы к игре</p><p class="pack-created">Создано ${esc(new Date(p.created).toLocaleString("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</p><span class="pack-open">Открыть набор →</span></div></button>`,
          )
          .join("")}</div>`
      : `<div class="empty large"><span>▤</span><h2>Здесь появятся ваши викторины</h2><p>Начните с интересной темы. Мы подготовим вопросы, а вы сможете их изменить.</p><button class="button primary" data-view="topics">Найти тему →</button></div>`
  }`;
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
  return `<section class="studio-head"><button class="text-button" data-view="library">← Все наборы</button><div class="page-head compact"><div><h1>${esc(p.topic.title)}</h1><p>${link(p.topic.url, "Исходная статья")} · ${num(p.topic.views)} просмотров за ${esc(p.topic.date)}</p></div><button class="button secondary" data-act="play">Предпросмотр игры</button></div></section><div class="quiz-tabs" role="tablist" aria-label="Викторины набора">${p.quizzes.map((x, i) => `<button role="tab" aria-selected="${x.id === q.id}" data-quiz="${esc(x.id)}" class="${x.id === q.id ? "selected" : ""}">${esc(x.title)}<span class="status-dot ${x.status === "ready" ? "green" : ""}"></span></button>`).join("")}</div><div class="editor-toolbar"><div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)} · 4 вопроса за игру</p></div><div class="toolbar-actions">${badge(q)}<button class="button ${q.status === "ready" ? "secondary" : "primary"}" data-act="ready" ${q.status === "ready" ? "disabled" : ""}>${q.status === "ready" ? "Проверено" : "Завершить проверку"}</button></div></div><section class="share-strip"><div><strong>${q.status === "ready" ? "Викториной можно поделиться" : "Проверьте вопросы перед отправкой"}</strong><p>${q.status === "ready" ? "Откройте игру по ссылке или скачайте её одним файлом." : "Проверьте ответы и нажмите «Завершить проверку»."}</p></div><div class="toolbar-actions"><button class="button secondary" data-act="share" ${q.status === "ready" ? "" : "disabled"}>Скопировать ссылку</button><button class="button primary" data-act="export" ${q.status === "ready" ? "" : "disabled"}>Скачать игру</button></div></section><div class="editor-layout"><section class="question-list" aria-label="Банк вопросов">${q.questions.map((x, i) => `<button data-question="${esc(x.id)}" class="question-card ${x.id === question.id ? "selected" : ""}"><span class="mini-label">${x.kind === "image" ? "По изображению" : x.kind === "boolean" ? "Верно или нет" : "Выбор ответа"}</span><h3>${esc(x.prompt)}</h3><div class="question-meta"><span>${levels[x.difficulty]}</span>${x.edited ? "<span>Правка редактора</span>" : "<span>Из источника</span>"}</div></button>`).join("")}</section><section class="edit-panel"><div class="panel-heading"><span class="eyebrow">Редактирование вопроса</span><span class="badge source">${levels[question.difficulty]}</span></div>${question.image ? media(question.image, question.imageSource) : ""}<form id="edit-form"><label for="prompt">Текст вопроса</label><textarea id="prompt" name="prompt" required maxlength="600">${esc(question.prompt)}</textarea><div class="answers-heading"><label>Варианты ответа</label><span>Отметьте правильный</span></div>${question.options.map((o, i) => `<div class="edit-answer"><input type="radio" name="correct" value="${i}" aria-label="Верный вариант ${i + 1}" ${i === question.correct ? "checked" : ""}><input aria-label="Вариант ответа ${i + 1}" name="option" value="${esc(o)}" required maxlength="250"></div>`).join("")}<div class="evidence"><span class="mini-label">Источник ответа</span><p>${esc(p.topic.title)} → ${esc(question.evidence.property)} → <strong>${esc(question.evidence.value)}</strong></p>${link(question.evidence.url, "Открыть конкретный факт")}<details><summary>Происхождение и правки</summary><p>Получено: ${esc(question.evidence.retrieved)}</p><p class="break">Запись источника: ${esc(question.evidence.claim || "изображение статьи")}</p><p>${question.edited ? "Вопрос изменён. Сверьте ответ с материалом перед отправкой игры." : "Вопрос составлен по этому материалу."}</p></details></div><div class="form-bottom"><span>После правки вопрос нужно проверить ещё раз</span><button class="button primary" type="submit">Сохранить правки</button></div></form></section></div>`;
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
  return `<section class="page-head"><div><h1>Результаты игр</h1><p>Завершённые викторины и то, как ответы влияют на следующие вопросы.</p></div></section><div class="metrics"><div><span class="mini-label">Завершено игр</span><strong>${results.length}</strong><p>${results.length ? "Можно посмотреть разбор каждой игры" : "Сыграйте первую викторину"}</p></div><div><span class="mini-label">Правильных ответов</span><strong>${total ? Math.round((correct / total) * 100) + "%" : "—"}</strong><p>${total ? correct + " из " + total + " ответов" : "Появятся после прохождения"}</p></div><div><span class="mini-label">Следующие вопросы</span><strong>${a.count ? difficulty : "Средний"}</strong><p>${a.count ? "Уровень подобран по ответам" : "Начнём со среднего уровня"}</p></div></div><section class="results-section"><h2>Последние игры</h2>${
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
  return `<div class="player-shell"><header class="player-header"><a class="brand dark" href="${guestQuiz ? "#quiz/" + guestQuiz : "#studio"}">${brand()}</a>${guestQuiz ? '<span class="guest-label">Игра по приглашению</span>' : '<button class="text-button" data-act="exit-play">← К викторине</button>'}</header><main class="player-main"><div class="eyebrow">${esc(q?.kind === "image" && !feedback ? s.title.split(" · ")[0] : s.title)}</div>${s.finished ? `<section class="result-screen"><div class="result-star">✳</div><h1>${s.score === s.total ? "Все ответы верные!" : s.score >= s.total / 2 ? "Хороший результат!" : "Попробуем ещё раз?"}</h1><p class="score">${s.score}<span> / ${s.total}</span></p><p>Верных ответов · один балл за каждый правильный</p><div class="result-actions"><button class="button primary" data-act="play">Сыграть ещё раз</button>${guestQuiz ? "" : '<button class="button secondary" data-view="adaptation">Посмотреть результаты</button>'}</div><div class="result-breakdown">${s.answers.map((x, i) => `<details><summary><span>${x.answer.correct ? "✓" : "×"}</span> ${i + 1}. ${esc(x.question.prompt)}</summary><p>Ваш ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный ответ: <b>${esc(x.question.options[x.question.correct])}</b></p>${link(x.question.evidence.url, "Проверить по источнику")}</details>`).join("")}</div></section>` : feedback && last ? `<section class="feedback-card"><div class="feedback-icon ${last.answer.correct ? "good" : "bad"}">${last.answer.correct ? "✓" : "×"}</div><h1>${last.answer.correct ? "Верно!" : "Не совсем"}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url, "Проверить источник")}</div><p class="adapt-hint">Дальше — ${levels[q.difficulty].toLowerCase()} вопрос.</p><button class="button primary wide" data-act="next">Следующий вопрос →</button></section>` : `<div class="play-progress"><span>ВОПРОС ${s.answers.length + 1} / ${s.total}</span><span>${levels[q.difficulty]} · ${q.kind === "image" ? "визуальный раунд" : q.kind === "boolean" ? "верю / не верю" : "один верный ответ"}</span></div><progress max="4" value="${s.answers.length}" aria-label="Прогресс прохождения"></progress><section class="play-question"><h1>${esc(q.prompt)}</h1>${q.image ? media(q.image, q.imageSource, true) : ""}<div class="play-options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}<b>↗</b></button>`).join("")}</div><p class="fine-print">Выберите один ответ. После выбора покажем объяснение.</p></section>`}</main><footer>Квизли<span></span></footer></div>`;
}
function render() {
  if (session && view === "play") {
    $("#app").innerHTML = player();
    return;
  }
  const content = (
    {
      topics: topicsView,
      library: libraryView,
      studio: studioView,
      adaptation: adaptationView,
    }[view] || topicsView
  )();
  $("#app").innerHTML = shell(content);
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
  const el = e.target.closest("button");
  if (!el || busy) return;
  if (el.dataset.view) {
    navigate(el.dataset.view);
    return;
  }
  if (el.dataset.result) {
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
  if (el.dataset.topic) {
    selectedTopic = el.dataset.topic;
    render();
    if (matchMedia("(max-width: 800px)").matches)
      document
        .querySelector(".source-panel")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (el.dataset.pack) {
    if (!leaveEditor()) return;
    selectedPack = el.dataset.pack;
    localStorage.setItem("pack", selectedPack);
    selectedQuiz = "";
    navigate("studio");
    return;
  }
  if (el.dataset.quiz) {
    if (!leaveEditor()) return;
    selectedQuiz = el.dataset.quiz;
    selectedQuestion = "";
    render();
    return;
  }
  if (el.dataset.question) {
    if (!leaveEditor()) return;
    selectedQuestion = el.dataset.question;
    render();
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
    });
    return;
  }
  const act = el.dataset.act;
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
    return;
  }
  if (act === "exit-play") {
    session = null;
    sessionStorage.removeItem("session");
    navigate("studio");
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
  if (act === "generate")
    await run("Собираем пять викторин из проверяемых фактов", async () => {
      const p = await api("generate", "POST", { topicId: selectedTopic });
      selectedPack = p.id;
      localStorage.setItem("pack", p.id);
      selectedQuiz = "";
      await sync();
      view = "studio";
      location.hash = view;
      render();
      window.scrollTo(0, 0);
      toast("Созданы 5 черновиков. Можно проверить вопросы и пройти игру.");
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
      e.target.closest(".media").querySelector(".media-error").hidden = false;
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
