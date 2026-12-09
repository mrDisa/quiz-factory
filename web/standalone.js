"use strict";
(() => {
  const data = JSON.parse(document.getElementById("quiz-data").textContent),
    bank = data.quiz.questions,
    root = document.getElementById("game");
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const key = "quizli-game-" + data.quiz.id;
  let ability = 0.6,
    answers = [],
    current = null;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isFinite(saved.ability))
      ability = Math.max(0, Math.min(1, saved.ability));
  } catch {}
  const target = () => (ability < 0.45 ? 1 : ability >= 0.75 ? 3 : 2),
    levels = ["", "Базовый", "Средний", "Сложный"];
  function next() {
    const used = new Set(answers.map((a) => a.q.id));
    const rest = bank.filter((q) => !used.has(q.id));
    current =
      answers.length === 0
        ? rest.find((q) => q.kind === "image") ||
          rest.sort(
            (a, b) =>
              Math.abs(a.difficulty - target()) -
              Math.abs(b.difficulty - target()),
          )[0]
        : rest.sort(
            (a, b) =>
              Math.abs(a.difficulty - target()) -
              Math.abs(b.difficulty - target()),
          )[0];
    render();
  }
  function source(q) {
    return `<a href="${esc(q.evidence.url)}" target="_blank" rel="noopener noreferrer">Проверить источник ↗</a>`;
  }
  function render() {
    if (answers.length === 4) {
      const score = answers.filter((a) => a.correct).length;
      root.innerHTML = `<div class="intro"><span>${esc(data.topic)}</span><h1>${score === 4 ? "Все ответы верные!" : "Игра завершена"}</h1><div class="score">${score}<small> из 4</small></div><p>Посмотрите ответы и узнайте больше по ссылкам на источники.</p><button id="restart" class="primary">Сыграть ещё раз</button></div><section>${answers.map((a) => `<details><summary>${a.correct ? "✓" : "×"} ${esc(a.q.prompt)}</summary><p>Ваш ответ: ${esc(a.q.options[a.choice])}</p><p>Верный: <b>${esc(a.q.options[a.q.correct])}</b></p>${source(a.q)}</details>`).join("")}</section><details class="adapt"><summary>Как подбиралась сложность</summary><p>Верный ответ повышает оценку, ошибка снижает её. Следующий вопрос выбирается из ещё не показанных: базовый до 45%, средний до 75%, далее сложный. Новая оценка = старая × 0,75 + результат × 0,25. Сейчас ${Math.round(ability * 100)}%.</p><button id="reset">Сбросить подбор сложности</button></details>`;
      document.getElementById("restart").onclick = () => {
        answers = [];
        next();
      };
      document.getElementById("reset").onclick = () => {
        ability = 0.6;
        persist();
        render();
      };
      return;
    }
    const q = current;
    root.innerHTML = `<div class="intro"><span>${q.kind === "image" ? esc(data.quiz.title) : esc(data.topic) + " · " + esc(data.quiz.title)}</span><p class="progress">Вопрос ${answers.length + 1} из 4 · ${levels[q.difficulty]}</p><progress max="4" value="${answers.length}"></progress><h1>${esc(q.prompt)}</h1></div>${q.image ? `<div class="media"><img id="picture" src="${esc(q.image)}" alt="Изображение к вопросу"><div id="media-error" hidden><p>Изображение не загрузилось.</p><button id="retry">Повторить загрузку</button></div></div>` : ""}<div class="options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}</button>`).join("")}</div><p class="note">Выберите один вариант. Объяснение появится после ответа.</p>`;
    root
      .querySelectorAll("[data-answer]")
      .forEach((b) => (b.onclick = () => answer(Number(b.dataset.answer))));
    const image = document.getElementById("picture");
    if (image) {
      const enable = () =>
        root
          .querySelectorAll("[data-answer]")
          .forEach((b) => (b.disabled = false));
      image.onload = enable;
      image.onerror = () => {
        image.hidden = true;
        document.getElementById("media-error").hidden = false;
      };
      document.getElementById("retry").onclick = () => {
        image.hidden = false;
        document.getElementById("media-error").hidden = true;
        const u = image.src;
        image.removeAttribute("src");
        image.src = u;
      };
      if (image.complete && image.naturalWidth > 0) enable();
    }
  }
  function persist() {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          ability,
          lastResult: answers.map((a) => ({
            question: a.q.id,
            choice: a.choice,
            correct: a.correct,
          })),
        }),
      );
    } catch {}
  }
  function answer(choice) {
    const q = current,
      correct = choice === q.correct;
    answers.push({ q, choice, correct });
    ability = 0.75 * ability + 0.25 * (correct ? 1 : 0);
    persist();
    if (answers.length === 4) {
      render();
      return;
    }
    root.innerHTML = `<div class="feedback"><span class="feedback-icon">${correct ? "✓" : "×"}</span><h1>${correct ? "Верно!" : "Не совсем"}</h1><p>Правильный ответ: <strong>${esc(q.options[q.correct])}</strong></p><div class="evidence"><p>${esc(q.evidence.property)}: ${esc(q.evidence.value)}</p>${source(q)}</div><button id="next" class="primary">Следующий вопрос →</button></div>`;
    document.getElementById("next").onclick = next;
  }
  if (data.credits?.length) {
    const footer = document.createElement("footer");
    footer.className = "credits";
    footer.innerHTML = `<details><summary>Источники фотографий</summary>${data.credits.map((c) => `<p>${esc(c.title)} · ${esc(c.author)} · ${c.licenseURL ? `<a href="${esc(c.licenseURL)}" target="_blank" rel="noopener noreferrer">${esc(c.license)}</a>` : esc(c.license)} · <a href="${esc(c.source)}" target="_blank" rel="noopener noreferrer">Оригинал</a></p>`).join("")}</details>`;
    document.body.append(footer);
  }
  function portableDuel() {
    const c = data.duel,
      total = bank.length;
    function intro() {
      root.innerHTML = `<div class="intro"><span>Тебе бросили вызов · ${esc(data.topic)}</span><h1>${c.score === total ? "Сможешь повторить?" : "Сможешь лучше?"}</h1><div class="duel-benchmark"><span>Результат автора</span><strong>${c.score}<small> / ${total}</small></strong></div><p>Те же вопросы, в том же порядке. Один балл за верный ответ. После игры — сравнение ответов.</p><button id="duel-start" class="primary">Принять вызов →</button><p class="note">Файл работает без сервера. Результат никуда не отправляется.</p></div>`;
      document.getElementById("duel-start").onclick = round;
    }
    function round() {
      if (answers.length === total) {
        finish();
        return;
      }
      const q = bank[answers.length];
      root.innerHTML = `<div class="intro"><span>Дуэль · твой счёт ${answers.filter((a) => a.correct).length} · автор ${c.score}</span><p class="progress">Вопрос ${answers.length + 1} / ${total}</p><progress max="${total}" value="${answers.length}"></progress><h1>${esc(q.prompt)}</h1></div>${q.image ? `<div class="media"><img id="duel-picture" src="${esc(q.image)}" alt="Изображение к вопросу"><p id="duel-image-error" hidden>Изображение не загрузилось. Проверьте подключение и откройте файл заново.</p></div>` : ""}<div class="options">${q.options.map((o, i) => `<button data-duel-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}</button>`).join("")}</div>`;
      const buttons = root.querySelectorAll("[data-duel-answer]");
      buttons.forEach(
        (b) =>
          (b.onclick = () => {
            const choice = Number(b.dataset.duelAnswer),
              correct = choice === q.correct;
            answers.push({ q, choice, correct });
            root.innerHTML = `<div class="feedback"><span class="feedback-icon">${correct ? "✓" : "×"}</span><h1>${correct ? "Есть балл." : "Теперь знаешь."}</h1><p>Верный ответ: <strong>${esc(q.options[q.correct])}</strong></p><div class="evidence"><p>${esc(q.evidence.property)}: ${esc(q.evidence.value)}</p>${source(q)}</div><button id="duel-next" class="primary">${answers.length === total ? "Сравнить результаты" : "Продолжить"} →</button></div>`;
            document.getElementById("duel-next").onclick = round;
          }),
      );
      const image = document.getElementById("duel-picture");
      if (image) {
        const enable = () => buttons.forEach((b) => (b.disabled = false));
        image.onload = enable;
        image.onerror = () => {
          image.hidden = true;
          document.getElementById("duel-image-error").hidden = false;
        };
        if (image.complete && image.naturalWidth > 0) enable();
      }
    }
    function finish() {
      const score = answers.filter((a) => a.correct).length;
      root.innerHTML = `<div class="intro"><span>Дуэль завершена</span><h1>${score > c.score ? "Этот раунд за тобой." : score === c.score ? "Ничья. Достойно." : "В этот раз — за другом."}</h1><div class="duel-benchmark duel-final"><div><span>ТЫ</span><strong>${score}</strong></div><span>:</span><div><span>АВТОР</span><strong>${c.score}</strong></div></div><h2>Где решился раунд</h2></div><section>${answers.map((a, i) => `<details><summary>${esc(a.q.prompt)}<span class="duel-compare">Ты ${a.correct ? "✓" : "×"} · Автор ${c.rounds[i] ? "✓" : "×"}</span></summary><p>Твой ответ: ${esc(a.q.options[a.choice])}</p><p>Верный: <b>${esc(a.q.options[a.q.correct])}</b></p>${source(a.q)}</details>`).join("")}</section><p class="note">Сравнение с сохранённым раундом автора. Общего рейтинга нет.</p>`;
    }
    intro();
  }
  if (data.duel) portableDuel();
  else next();
})();
