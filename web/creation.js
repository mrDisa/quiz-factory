"use strict";
let creationMode = "article";
let articlePreview = null;
const newOwnQuestion = () => ({ prompt: "", answer: "", wrong: ["", "", ""] });
let ownDraft = {
  title: "",
  category: "film",
  source: "",
  image: "",
  imageName: "",
  questions: Array.from({ length: 4 }, newOwnQuestion),
};
let articleDraft = { url: "", category: "film" };
try {
  const saved = JSON.parse(sessionStorage.getItem("quizli-own-draft"));
  if (
    saved &&
    Array.isArray(saved.questions) &&
    saved.questions.length >= 4 &&
    saved.questions.length <= 12
  )
    ownDraft = saved;
} catch {}
function saveOwnDraft() {
  try {
    sessionStorage.setItem("quizli-own-draft", JSON.stringify(ownDraft));
  } catch {}
}
function topicPopularity(t) {
  return t.mode === "custom"
    ? "Свой материал"
    : t.rank > 0 || t.viewsKnown
      ? num(t.views) + " просмотров"
      : "Вне рейтинга";
}
function creatorHeading() {
  return `<section class="page-head creator-head"><div><span class="eyebrow">Мастерская</span><h1>Новая<br><span>викторина.</span></h1><p>Фильм, человек или событие. Добавь материал или подготовь свои вопросы.</p></div><button class="button secondary" data-view="catalog">Перейти к играм ↗</button></section><div class="creator-modes" role="group" aria-label="Способ создания">${[
    ["article", "Статья Wikipedia", "Загрузить свою тему"],
    ["own", "Свои вопросы", "Ввести или импортировать"],
    ["selection", "Подборка", "Выбрать готовый материал"],
  ]
    .map(
      ([key, title, description]) =>
        `<button data-create-mode="${key}" aria-pressed="${creationMode === key}" class="${creationMode === key ? "active" : ""}"><strong>${title}</strong><span>${description}</span><b aria-hidden="true">${creationMode === key ? "✓" : "↗"}</b></button>`,
    )
    .join("")}</div>`;
}
function categorySelect(name, value) {
  return `<select id="${name}" name="${name}" data-custom-field="${name === "article-category" ? "articleCategory" : "category"}" required>${[
    ["film", "Фильм или сериал"],
    ["people", "Человек"],
    ["other", "Событие или другая тема"],
  ]
    .map(
      ([v, label]) =>
        `<option value="${v}" ${v === value ? "selected" : ""}>${label}</option>`,
    )
    .join("")}</select>`;
}
function ownCreatorView() {
  const header = creatorHeading();
  if (creationMode === "article" && articlePreview)
    return `${header}<section class="imported-preview"><button class="text-button" data-act="change-article">← Загрузить другую статью</button><div class="imported-preview-grid"><div class="creator-guide"><span class="arena-label">Твой источник</span><h2>${esc(articlePreview.title)}</h2><p>${esc(topicPopularity(articlePreview))}${articlePreview.viewsKnown ? " за " + esc(articlePreview.date) : ""}. Эта тема доступна для создания независимо от рейтинга.</p><p>Проверь материал справа. После создания каждый вопрос можно изменить.</p></div><aside class="source-panel">${topicSource(articlePreview)}</aside></div></section>`;
  if (creationMode === "article")
    return `${header}<section class="creator-workspace"><div class="creator-guide"><span class="arena-label">Из источника — в игру</span><h2>О чём сыграем?</h2><p>Ссылка на статью загрузит текст и изображение. Затем можно проверить материал и создать пять форматов игры.</p><div class="creator-tip"><strong>Подходит любая тема с достаточными данными</strong><p>Фильм, биография, космическая миссия. Если фактов не хватит, можно добавить свои вопросы.</p></div></div><form id="article-create-form" class="creator-form"><label for="article-url">Ссылка на статью Wikipedia</label><input id="article-url" type="url" name="url" data-custom-field="articleURL" placeholder="https://ru.wikipedia.org/wiki/…" value="${esc(articleDraft.url)}" required><p class="field-help">Поддерживаются русская и английская Wikipedia.</p><label for="article-category">Категория</label>${categorySelect("article-category", articleDraft.category)}<div class="article-examples"><span>Попробовать:</span><button type="button" data-article-example="apollo">Аполлон-11</button><button type="button" data-article-example="amanda">Amanda Seyfried</button></div><button class="button primary wide" type="submit">Загрузить материал ↗</button><p class="field-help">Сначала покажем источник. Генерация начнётся после твоего выбора.</p></form></section>`;
  return `${header}<section class="own-create"><div class="own-create-intro"><div><h2>Собери свою викторину</h2><p>Минимум четыре вопроса. Из них получатся пять вариантов игры; факты и ответы останутся твоими.</p></div><div class="import-actions"><label class="button secondary file-button">Импортировать вопросы<input type="file" id="own-import" accept=".json,.txt,.tsv"></label><button class="text-button" data-act="own-template">Скачать пример ↓</button></div></div><form id="own-create-form"><div class="own-topic-fields"><label>Название темы<input name="title" data-custom-field="title" value="${esc(ownDraft.title)}" minlength="2" maxlength="100" placeholder="Например, фильм «Начало»" required></label><label>Категория${categorySelect("category", ownDraft.category)}</label><label class="own-source-field">Ссылка на исходный материал<input type="url" name="source" data-custom-field="source" value="${esc(ownDraft.source)}" placeholder="Статья, страница фильма или другой источник" required><span class="field-help">Сохраним ссылку у каждого вопроса. Ответы проверяешь ты.</span></label><div class="cover-upload">${ownDraft.image ? `<img src="${esc(ownDraft.image)}" alt="Загруженное изображение темы">` : '<div class="cover-upload-placeholder" aria-hidden="true">↥</div>'}<div><strong>Изображение темы</strong><p>${ownDraft.image ? esc(ownDraft.imageName) : "Необязательно · JPEG или PNG до 3 МБ"}</p><label class="button secondary file-button">${ownDraft.image ? "Заменить изображение" : "Загрузить изображение"}<input type="file" id="own-image" accept="image/png,image/jpeg"></label><span class="field-help">В фотоформате оно будет показано с первым вопросом.</span></div></div></div><div class="own-question-list">${ownDraft.questions.map((q, i) => `<fieldset class="own-question"><legend>Вопрос ${i + 1}</legend>${ownDraft.questions.length > 4 ? `<button type="button" class="text-button remove-own-question" data-remove-own="${i}" aria-label="Удалить вопрос ${i + 1}">Удалить</button>` : ""}<label>Формулировка<textarea data-own-index="${i}" data-own-field="prompt" required minlength="5" maxlength="300" placeholder="О чём спросим игрока?">${esc(q.prompt)}</textarea></label><div class="own-options"><label class="own-correct">Верный ответ<input data-own-index="${i}" data-own-field="answer" value="${esc(q.answer)}" required maxlength="250"></label>${q.wrong.map((v, j) => `<label>Неверный вариант${j ? " (необязательно)" : ""}<input data-own-index="${i}" data-own-field="wrong${j}" value="${esc(v)}" ${j === 0 ? "required" : ""} maxlength="250"></label>`).join("")}</div></fieldset>`).join("")}</div><div class="own-create-bottom"><button type="button" class="button secondary" data-act="add-own-question" ${ownDraft.questions.length >= 12 ? "disabled" : ""}>Добавить вопрос +</button><button type="submit" class="button primary">Создать 5 викторин ↗</button></div><p class="field-help">Импорт: JSON по примеру или TXT/TSV, одна строка на вопрос: «Вопрос | Верный ответ | Неверный ответ | …». Перед отправкой игр потребуется проверка.</p></form></section>`;
}
function handleCreationInput(e) {
  const field = e.target.dataset.customField;
  if (field) {
    if (field === "articleURL") articleDraft.url = e.target.value;
    else if (field === "articleCategory")
      articleDraft.category = e.target.value;
    else ownDraft[field] = e.target.value;
    saveOwnDraft();
    return true;
  }
  if (e.target.dataset.ownIndex !== undefined) {
    const q = ownDraft.questions[Number(e.target.dataset.ownIndex)],
      key = e.target.dataset.ownField;
    if (!q) return true;
    if (key === "prompt" || key === "answer") q[key] = e.target.value;
    else if (/^wrong[0-2]$/.test(key))
      q.wrong[Number(key.slice(-1))] = e.target.value;
    saveOwnDraft();
    return true;
  }
  return false;
}
async function handleCreationAction(el) {
  if (el.dataset.act === "change-article") {
    articlePreview = null;
    render();
    return true;
  }
  if (el.dataset.createMode) {
    creationMode = el.dataset.createMode;
    mobileSourceOpen = false;
    render();
    return true;
  }
  if (el.dataset.articleExample) {
    const apollo = el.dataset.articleExample === "apollo";
    articleDraft = {
      url: apollo
        ? "https://en.wikipedia.org/wiki/Apollo_11"
        : "https://en.wikipedia.org/wiki/Amanda_Seyfried",
      category: apollo ? "other" : "people",
    };
    render();
    document.getElementById("article-url")?.focus();
    return true;
  }
  if (el.dataset.removeOwn !== undefined) {
    ownDraft.questions.splice(Number(el.dataset.removeOwn), 1);
    saveOwnDraft();
    render();
    return true;
  }
  if (el.dataset.act === "add-own-question") {
    if (ownDraft.questions.length < 12)
      ownDraft.questions.push(newOwnQuestion());
    saveOwnDraft();
    render();
    document.querySelector(".own-question:last-child textarea")?.focus();
    return true;
  }
  if (el.dataset.act === "own-template") {
    const sample = {
      title: "Моя тема",
      category: "film",
      source: "https://ru.wikipedia.org/",
      questions: Array.from({ length: 4 }, (_, i) => ({
        prompt: `Вопрос ${i + 1}: что нужно узнать об этой теме?`,
        options: ["Верный ответ", "Неверный ответ", "Ещё один вариант"],
        correct: 0,
      })),
    };
    const u = URL.createObjectURL(
        new Blob([JSON.stringify(sample, null, 2)], {
          type: "application/json",
        }),
      ),
      a = document.createElement("a");
    a.href = u;
    a.download = "quizli-questions-example.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
    return true;
  }
  return false;
}
async function submitCreation(e) {
  if (!["article-create-form", "own-create-form"].includes(e.target.id))
    return false;
  e.preventDefault();
  if (e.target.id === "article-create-form") {
    await run("Загружаем статью и изображение", async () => {
      const t = await api("topics/import", "POST", {
        url: articleDraft.url,
        category: articleDraft.category,
      });
      await sync();
      selectedTopic = t.id;
      topicQuery = "";
      topicCategory = "all";
      creationMode = "article";
      articlePreview = t;
      mobileSourceOpen = false;
      render();
      window.scrollTo(0, 0);
      toast("Материал загружен. Проверь его перед созданием игр.");
    });
  } else {
    await run("Создаём игры из твоих вопросов", async () => {
      const questions = ownDraft.questions.map((q) => ({
        prompt: q.prompt,
        options: [q.answer, ...q.wrong.filter((v) => v.trim())],
        correct: 0,
      }));
      const p = await api("packs/custom", "POST", {
        title: ownDraft.title,
        category: ownDraft.category,
        source: ownDraft.source,
        image: ownDraft.image,
        questions,
      });
      selectedPack = p.id;
      selectedQuiz = "";
      localStorage.setItem("pack", p.id);
      await sync();
      view = "games";
      location.hash = "games";
      render();
      window.scrollTo(0, 0);
      toast(
        "Созданы пять вариантов. Попробуй и проверь вопросы перед отправкой.",
      );
    });
  }
  return true;
}
function importOwnQuestions(text) {
  let data;
  if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
    data = JSON.parse(text);
    if (Array.isArray(data)) data = { questions: data };
  } else
    data = {
      questions: text
        .split(/\r?\n/)
        .filter((s) => s.trim())
        .map((line) => {
          const parts = line
            .split(line.includes("\t") ? "\t" : "|")
            .map((x) => x.trim());
          return { prompt: parts[0], options: parts.slice(1), correct: 0 };
        }),
    };
  if (
    !Array.isArray(data.questions) ||
    data.questions.length < 4 ||
    data.questions.length > 12
  )
    throw new Error(
      "В файле должно быть от 4 до 12 вопросов. Скачай пример формата.",
    );
  const questions = data.questions.map((q, i) => {
    if (
      typeof q.prompt !== "string" ||
      q.prompt.length < 5 ||
      q.prompt.length > 300 ||
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 4 ||
      !q.options.every(
        (v) => typeof v === "string" && v.trim() && v.length <= 250,
      ) ||
      !Number.isInteger(q.correct) ||
      q.correct < 0 ||
      q.correct >= q.options.length
    )
      throw new Error(
        `Проверь вопрос ${i + 1}: формулировку, варианты и индекс верного ответа.`,
      );
    const wrong = q.options.filter((_, j) => j !== q.correct);
    return {
      prompt: q.prompt,
      answer: q.options[q.correct],
      wrong: [...wrong, ...Array(3 - wrong.length).fill("")],
    };
  });
  ownDraft = {
    ...ownDraft,
    title:
      typeof data.title === "string"
        ? data.title.slice(0, 100)
        : ownDraft.title,
    source: typeof data.source === "string" ? data.source : ownDraft.source,
    category: ["film", "people", "other"].includes(data.category)
      ? data.category
      : ownDraft.category,
    questions,
  };
  saveOwnDraft();
  render();
  toast("Вопросы загружены. Проверь название, источник и ответы.");
}
document.addEventListener("change", async (e) => {
  if (e.target.id === "own-image") {
    const file = e.target.files?.[0];
    if (!file) return;
    await run("Сохраняем изображение", async () => {
      if (file.size > 3 * 1024 * 1024)
        throw new Error("Выбери изображение до 3 МБ.");
      const r = await fetch("/api/media", {
          method: "POST",
          headers: { "Content-Type": file.type },
          body: file,
        }),
        x = await r.json();
      if (!r.ok) throw new Error(x.error || "Не удалось загрузить изображение");
      ownDraft.image = x.image;
      ownDraft.imageName = file.name;
      saveOwnDraft();
      render();
    });
  }
  if (e.target.id === "own-import") {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 128 * 1024)
        throw new Error("Файл вопросов должен быть не больше 128 КБ.");
      importOwnQuestions(await file.text());
    } catch (err) {
      toast(err.message, true);
    }
  }
});
