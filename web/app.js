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
  selectedQuiz = "",
  selectedQuestion = "",
  session = null,
  feedback = false,
  busy = false;
let view = location.hash.slice(1) || "topics";
const levels = ["", "Базовый", "Средний", "Сложный"];
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const x = await r.json();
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
function navigate(v) {
  if (busy) return;
  view = v;
  location.hash = v;
  render();
  window.scrollTo(0, 0);
}
function activePack() {
  return state.packs.find((p) => p.id === selectedPack) || state.packs.at(-1);
}
function activeQuiz(p) {
  return p?.quizzes.find((q) => q.id === selectedQuiz) || p?.quizzes[0];
}
function badge(q) {
  return `<span class="badge ${q.status === "ready" ? "ready" : ""}">${q.status === "ready" ? "Готов к публикации" : "Черновик"}</span>`;
}
function shell(content) {
  return `<aside class="sidebar"><a class="brand" href="#topics"><span class="brand-mark">ф</span>фабрика<span class="brand-dot">®</span></a><div class="sidebar-caption">РЕДАКТОРСКАЯ МАСТЕРСКАЯ</div><nav aria-label="Основная навигация"><button data-view="topics" class="${view === "topics" ? "active" : ""}"><span>◈</span> Обзор тем <small>01</small></button><button data-view="library" class="${["library", "studio"].includes(view) ? "active" : ""}"><span>▤</span> Мои викторины <small>${String(state.packs.length).padStart(2, "0")}</small></button><button data-view="adaptation" class="${view === "adaptation" ? "active" : ""}"><span>↗</span> Адаптация <small>03</small></button></nav><div class="sidebar-bottom"><span class="live-dot"></span> Из интереса — в игру<p>Реальные источники.<br>Проверяемые ответы.</p><span class="version">ПРОТОТИП / V1.0</span></div></aside><main><header class="topbar"><span>РАБОЧЕЕ ПРОСТРАНСТВО <b>/</b> ${esc({ topics: "Обзор тем", library: "Мои викторины", studio: "Редактор", adaptation: "Адаптация" }[view] || "Обзор")}</span><span class="avatar" title="Локальный редактор">Р</span></header>${content}<footer>Фабрика опросников <span>Собрано из открытых знаний · Wikimedia</span></footer></main>`;
}
function topicsView() {
  const t = state.topics.find((t) => t.id === selectedTopic);
  return `<section class="page-head"><div><div class="eyebrow">НАЧНИТЕ С ЛЮБОПЫТСТВА</div><h1>О чём играем<span> сегодня?</span></h1><p>Найдите интересную тему. Изучите источники. Превратите факты в пять игр.</p></div><div class="head-note"><span class="spark">✳</span><span>Одна тема.<br><b>Пять способов узнать больше.</b></span></div></section><section class="source-toolbar"><div><b>Популярное в Wikipedia</b><p>${t?.mode === "snapshot" ? "Сохранённый реальный срез" : "Данные загружены из API"} · ${esc(t?.date || "Нет данных")} · en.wikipedia</p></div><div class="toolbar-actions"><label class="sr-only" for="feed-date">Дата статистики</label><input type="date" id="feed-date" value="${esc(t?.date || "2026-12-06")}"><button class="button secondary" data-act="refresh">↻ Обновить из сети</button><button class="text-button" data-act="snapshot">Демо-срез</button></div></section><div class="topics-layout"><section class="topic-list" aria-label="Темы">${state.topics.map((t, i) => `<button class="topic-card ${t.id === selectedTopic ? "selected" : ""}" data-topic="${esc(t.id)}"><span class="topic-number">${String(i + 1).padStart(2, "0")}</span><div><span class="mini-label">WIKIPEDIA / №${t.rank} ЗА ДЕНЬ</span><h2>${esc(t.title)}</h2><p>${esc(t.description)}</p><div class="topic-meta"><span class="views">↗ ${num(t.views)}</span><span>просмотров / сутки</span></div></div><span class="card-arrow">↗</span></button>`).join("") || '<div class="empty">Тем пока нет. Загрузите срез или обновите данные.</div>'}<div class="info-note"><b>Почему эти темы?</b><p>Рейтинг по числу просмотров за завершённый день. Это интерес читателей Wikipedia, а не общий тренд интернета. В демо — три выбранные темы из рейтинга.</p>${t ? link(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${t.date.replaceAll("-", "/")}`, "Проверить статистику") : ""}</div></section><section class="source-panel" aria-label="Исходные материалы">${t ? `<div class="panel-heading"><span class="eyebrow">ИСХОДНЫЙ МАТЕРИАЛ</span><span class="badge source">Открытый источник</span></div>${media(t.image, t.imageSource)}<h2>${esc(t.title)}</h2><p class="source-extract" lang="en">${esc(t.extract)}</p><div class="source-links">${link(t.url, "Статья Wikipedia")}${link("https://www.wikidata.org/wiki/" + t.id, "Структурированные факты")}</div><div class="recipe"><span>✦</span><div><b>Из фактов — в пять викторин</b><p>Выбор ответа, проверка утверждений и визуальный раунд. Каждый вопрос сохраняет связь с источником.</p></div></div><button class="button primary wide" data-act="generate">Создать 5 викторин <span>→</span></button><p class="fine-print">Будут созданы черновики. Перед публикацией их проверяет редактор.</p>` : '<div class="empty">Выберите тему слева</div>'}</section></div>`;
}
function libraryView() {
  return `<section class="page-head"><div><div class="eyebrow">ВАША КОЛЛЕКЦИЯ</div><h1>От идеи <span>к игре.</span></h1><p>Созданные наборы, редакторские правки и готовность к публикации.</p></div><button class="button primary" data-view="topics">+ Новая тема</button></section>${
    state.packs.length
      ? `<div class="pack-grid">${[...state.packs]
          .reverse()
          .map(
            (p) =>
              `<button class="pack-card" data-pack="${esc(p.id)}"><div class="pack-art"><span>5</span><small>ВИКТОРИН<br>ОДНА ТЕМА</small></div><div class="pack-content"><span class="mini-label">${esc(p.topic.date)} · WIKIPEDIA</span><h2>${esc(p.topic.title)}</h2><p>${p.quizzes.filter((q) => q.status === "ready").length} из 5 готовы к публикации</p><span class="pack-open">Открыть в редакторе ↗</span></div></button>`,
          )
          .join("")}</div>`
      : `<div class="empty large"><span>▤</span><h2>Первая игра ещё впереди</h2><p>Выберите тему — фабрика соберёт пять разных викторин.</p><button class="button primary" data-view="topics">Найти тему →</button></div>`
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
  return `<section class="studio-head"><button class="text-button" data-view="library">← Все наборы</button><div class="page-head compact"><div><div class="eyebrow">РЕДАКТОР / НАБОР ИЗ 5 ИГР</div><h1>${esc(p.topic.title)}</h1><p>${link(p.topic.url, "Исходная статья")} · ${num(p.topic.views)} просмотров за ${esc(p.topic.date)}</p></div><button class="button secondary" data-act="play">▷ Пройти викторину</button></div></section><div class="quiz-tabs" role="tablist" aria-label="Викторины набора">${p.quizzes.map((x, i) => `<button role="tab" aria-selected="${x.id === q.id}" data-quiz="${esc(x.id)}" class="${x.id === q.id ? "selected" : ""}"><small>0${i + 1}</small>${esc(x.title)}<span class="status-dot ${x.status === "ready" ? "green" : ""}"></span></button>`).join("")}</div><div class="editor-toolbar"><div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)} · 4 вопроса за прохождение / ${q.questions.length} в банке</p></div><div class="toolbar-actions">${badge(q)}<button class="button ${q.status === "ready" ? "secondary" : "primary"}" data-act="ready" ${q.status === "ready" ? "disabled" : ""}>✓ Проверено редактором</button></div></div><div class="editor-layout"><section class="question-list" aria-label="Банк вопросов">${q.questions.map((x, i) => `<button data-question="${esc(x.id)}" class="question-card ${x.id === question.id ? "selected" : ""}"><span class="mini-label">${String(i + 1).padStart(2, "0")} / ${x.kind === "image" ? "ИЗОБРАЖЕНИЕ" : x.kind === "boolean" ? "ВЕРЮ · НЕ ВЕРЮ" : "ВЫБОР ОТВЕТА"}</span><h3>${esc(x.prompt)}</h3><div class="question-meta"><span>${levels[x.difficulty]}</span>${x.edited ? "<span>Правка редактора</span>" : "<span>Из источника</span>"}</div></button>`).join("")}<div class="info-note"><b>Адаптивный маршрут</b><p>Игрок увидит 4 вопроса из банка. После каждого ответа меняется целевая сложность следующего вопроса. Содержание фактов остаётся прежним.</p></div></section><section class="edit-panel"><div class="panel-heading"><span class="eyebrow">ВОПРОС / ВЕРСИЯ ${q.version}</span><span class="badge source">${levels[question.difficulty]}</span></div>${question.image ? media(question.image, question.imageSource) : ""}<form id="edit-form"><label for="prompt">Текст вопроса</label><textarea id="prompt" name="prompt" required maxlength="600">${esc(question.prompt)}</textarea><div class="answers-heading"><label>Варианты ответа</label><span>Отметьте правильный</span></div>${question.options.map((o, i) => `<div class="edit-answer"><input type="radio" name="correct" value="${i}" aria-label="Верный вариант ${i + 1}" ${i === question.correct ? "checked" : ""}><input aria-label="Вариант ответа ${i + 1}" name="option" value="${esc(o)}" required maxlength="250"></div>`).join("")}<div class="evidence"><span class="mini-label">ЦЕПОЧКА ИСТОЧНИКОВ</span><p>${esc(p.topic.title)} → ${esc(question.evidence.property)} → <strong>${esc(question.evidence.value)}</strong></p>${link(question.evidence.url, "Открыть конкретный факт")}<details><summary>Происхождение и правки</summary><p>Получено: ${esc(question.evidence.retrieved)}</p><p class="break">ID утверждения: ${esc(question.evidence.claim || "изображение статьи")}</p><p>Редактирование не переписывает исходное доказательство. ${question.edited ? "Этот вопрос изменён редактором — нужно вручную проверить соответствие источнику." : "Пока без редакторских правок."}</p></details></div><div class="form-bottom"><span>Правка вернёт викторину в черновики</span><button class="button primary" type="submit">Сохранить правки</button></div></form></section></div>`;
}
function adaptationView() {
  const a = state.adaptation;
  return `<section class="page-head"><div><div class="eyebrow">УЧИТСЯ НА ОТВЕТАХ</div><h1>Каждый ответ <span>меняет маршрут.</span></h1><p>Никакой скрытой магии: вот данные, параметры и их влияние на следующие вопросы.</p></div><button class="button secondary" data-act="reset">↺ Сбросить адаптацию</button></section><div class="metrics"><div><span class="mini-label">ОЦЕНКА УСПЕШНОСТИ</span><strong>${Math.round(a.ability * 100)}<small>%</small></strong><p>Начальное значение: 60%</p></div><div><span class="mini-label">СЛЕДУЮЩАЯ СЛОЖНОСТЬ</span><strong>${levels[a.ability < 0.45 ? 1 : a.ability >= 0.75 ? 3 : 2]}</strong><p>Выбирается ближайший доступный уровень</p></div><div><span class="mini-label">СИГНАЛЫ</span><strong>${a.count}</strong><p>Сохранённых ответов игроков</p></div></div><section class="adapt-rule"><span class="spark">↗</span><div><h2>Последние ответы важнее</h2><p>Новая оценка = старая × 0,75 + ответ × 0,25. Верный ответ — 1, неверный — 0.</p><div class="rule-steps"><span>Ниже 45% → базовый</span><span>45–74% → средний</span><span>От 75% → сложный</span></div><p>Меняется только выбор следующего вопроса. Факты, ответы и редакторские правки не меняются. Состояние общее для локального прототипа.</p></div></section><section class="events"><h2>Что изменило поведение</h2>${
    a.events.length
      ? `<div class="table-wrap"><table><thead><tr><th>Сигнал</th><th>Оценка до</th><th>После</th><th>Следующая сложность</th></tr></thead><tbody>${[
          ...a.events,
        ]
          .reverse()
          .slice(0, 20)
          .map(
            (e) =>
              `<tr><td><span class="result-dot ${e.correct ? "yes" : "no"}"></span>${e.correct ? "Верный" : "Неверный"} ответ <small>${esc(e.questionId)}</small></td><td>${Math.round(e.before * 100)}%</td><td><b>${Math.round(e.after * 100)}%</b></td><td>${levels[e.target]}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : '<div class="empty"><h3>Пока только начальные настройки</h3><p>Пройдите викторину — здесь появятся ответы и влияние каждого из них.</p><button class="button secondary" data-view="library">К викторинам →</button></div>'
  }</section>`;
}
function player() {
  const s = session,
    q = s.current;
  const last = s.answers.at(-1);
  return `<div class="player-shell"><header class="player-header"><a class="brand dark" href="#studio"><span class="brand-mark">ф</span>фабрика</a><button class="text-button" data-act="exit-play">← Вернуться в редактор</button></header><main class="player-main"><div class="eyebrow">${esc(s.title)} / ВЕРСИЯ ${s.version}</div>${s.finished ? `<section class="result-screen"><div class="result-star">✳</div><h1>Есть что <span>вспомнить!</span></h1><p class="score">${s.score}<span> / ${s.total}</span></p><p>Верных ответов · один балл за каждый правильный</p><div class="result-actions"><button class="button primary" data-act="play">Сыграть ещё раз ↗</button><button class="button secondary" data-view="adaptation">Как изменилась сложность</button></div><div class="result-breakdown">${s.answers.map((x, i) => `<details><summary><span>${x.answer.correct ? "✓" : "×"}</span> ${i + 1}. ${esc(x.question.prompt)}</summary><p>Ваш ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный ответ: <b>${esc(x.question.options[x.question.correct])}</b></p>${link(x.question.evidence.url, "Проверить по источнику")}</details>`).join("")}</div></section>` : feedback && last ? `<section class="feedback-card"><div class="feedback-icon ${last.answer.correct ? "good" : "bad"}">${last.answer.correct ? "✓" : "×"}</div><h1>${last.answer.correct ? "Именно так." : "Теперь знаем."}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url, "Проверить источник")}</div><p class="adapt-hint">Оценка: ${Math.round(s.ability * 100)}% · следующий вопрос: ${levels[q.difficulty].toLowerCase()}</p><button class="button primary wide" data-act="next">Следующий вопрос →</button></section>` : `<div class="play-progress"><span>ВОПРОС ${s.answers.length + 1} / ${s.total}</span><span>${levels[q.difficulty]} · ${q.kind === "image" ? "визуальный раунд" : q.kind === "boolean" ? "верю / не верю" : "один верный ответ"}</span></div><progress max="4" value="${s.answers.length}" aria-label="Прогресс прохождения"></progress><section class="play-question"><h1>${esc(q.prompt)}</h1>${q.image ? media(q.image, q.imageSource, true) : ""}<div class="play-options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}<b>↗</b></button>`).join("")}</div><p class="fine-print">Ответ сохранится сразу. Источник и правильный ответ появятся после выбора.</p></section>`}</main><footer>Любопытство — хорошая привычка.<span>фабрика / PLAY</span></footer></div>`;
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
  layer.innerHTML = `<div><span class="spinner"></span><h2>${esc(label)}</h2><p>Дождитесь завершения — результат сохранится автоматически.</p></div>`;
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
  if (el.dataset.topic) {
    selectedTopic = el.dataset.topic;
    render();
    return;
  }
  if (el.dataset.pack) {
    selectedPack = el.dataset.pack;
    localStorage.setItem("pack", selectedPack);
    selectedQuiz = "";
    navigate("studio");
    return;
  }
  if (el.dataset.quiz) {
    selectedQuiz = el.dataset.quiz;
    selectedQuestion = "";
    render();
    return;
  }
  if (el.dataset.question) {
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
      await sync();
      render();
    });
    return;
  }
  const act = el.dataset.act;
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
      toast(
        "Викторина готова к публикации. Публикация в прототипе не выполняется.",
      );
    });
  if (act === "play")
    await run("Готовим игровой маршрут", async () => {
      const q = activeQuiz(activePack());
      if (!q) throw new Error("Сначала создайте викторины");
      session = await api(`quizzes/${q.id}/start`, "POST", {});
      sessionStorage.setItem("session", session.id);
      feedback = false;
      view = "play";
      location.hash = view;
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
    await sync();
    render();
    toast(
      "Изменения сохранены. Следующее прохождение использует новую версию.",
    );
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
window.addEventListener("hashchange", () => {
  const v = location.hash.slice(1) || "topics";
  if (v !== view) {
    view = v;
    render();
  }
});
(async () => {
  try {
    await sync();
    if (view === "play") {
      const id = sessionStorage.getItem("session");
      if (id) session = await api("sessions/" + id);
      else view = "library";
    }
    render();
  } catch (e) {
    $("#app").innerHTML =
      `<div class="boot-error"><h1>Не удалось открыть мастерскую</h1><p>${esc(e.message)}</p><button id="reload">Повторить</button></div>`;
    $("#reload").onclick = () => location.reload();
  }
})();
