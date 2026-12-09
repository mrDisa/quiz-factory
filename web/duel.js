"use strict";
let duelInvite = null,
  duelError = "",
  duelLoading = false;
const madeChallenges = new Map();
function duelURL(id) {
  return location.origin + "/#duel/" + encodeURIComponent(id);
}
function catalogMasthead() {
  const game = quickGame();
  return `<section class="catalog-masthead"><div><h1>Сыграем<span>?</span></h1></div>${game ? `<button class="instant-play" data-play-quiz="${esc(game.q.id)}"><span class="instant-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="m9 5 11 7-11 7Z"/></svg></span><span><small>Быстрая игра · 4 вопроса</small><strong>${esc(game.p.topic.title)}</strong></span><span aria-hidden="true">↗</span></button>` : ""}</section>`;
}
function topicPoster(p, completed, index) {
  const words = p.topic.title.split(" "),
    last = words.pop();
  return `<button class="person-card topic-poster" data-catalog-topic="${esc(p.topic.id)}" aria-label="${esc(p.topic.title)} — выбрать квиз"><div class="poster-image ${p.topic.image ? "" : "missing"}">${p.topic.image ? `<img src="${esc(p.topic.image)}" alt="" loading="${index < 3 ? "eager" : "lazy"}">` : ""}</div><div class="poster-shade"></div><div class="poster-top"><span>${esc(categoryNames[topicGroup(p.topic)])}</span><span>${p.catalog ? "Готовая подборка" : "Мой набор"}</span></div><div class="poster-body"><h3>${words.length ? `<span>${esc(words.join(" "))}</span>` : ""}<span>${esc(last)}</span></h3><div class="poster-bottom"><span>${p.quizzes.length} ${plural(p.quizzes.length, "квиз", "квиза", "квизов")}${completed ? ` · ${completed} пройдено` : ""}</span><span class="poster-open" aria-hidden="true">↗</span></div></div><span class="poster-hint" aria-hidden="true">Выбрать квиз</span></button>`;
}
function challengeComposer(s) {
  const q = (state ? allPacks() : catalogPacks)
    .flatMap((p) => p.quizzes)
    .find((q) => q.id === s.quizId);
  if (q && q.status !== "ready")
    return '<p class="fine-print">Для дуэли сначала проверьте вопросы в редакторе.</p>';
  const c = madeChallenges.get(s.id);
  if (!c)
    return `<section class="challenge-composer"><div><span class="arena-label">Теперь ход друга</span><h2>${s.score === s.total ? "Кто сможет повторить?" : "Кто наберёт больше?"}</h2><p>Сохраним именно эти вопросы — вы будете на равных.</p></div><button class="button primary" data-act="make-challenge">Бросить вызов ↗</button></section>`;
  return `<section class="challenge-composer is-ready"><div><span class="arena-label">Вызов готов · твой результат ${c.score}/${c.total}</span><h2>Передай ход.</h2><p>Друг увидит твой счёт. Ответы — только после своего раунда.</p></div><div class="duel-share"><label for="duel-url">Ссылка на дуэль</label><div class="share-url-row"><input id="duel-url" readonly value="${esc(duelURL(c.id))}"><button class="button primary" data-copy-duel="${c.id}">Копировать</button></div><div class="duel-share-actions"><a href="${esc(duelURL(c.id))}" target="_blank" rel="noopener">Посмотреть приглашение ↗</a><button class="text-button" data-export-duel="${c.id}">Скачать файл дуэли ↓</button></div>${/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '<p class="share-note">Сейчас сервер локальный. Чтобы друг сыграл на своём устройстве, отправь ему файл дуэли.</p>' : ""}<span id="duel-copy-status" role="status"></span></div></section>`;
}
async function loadDuel(id) {
  duelLoading = true;
  duelError = "";
  duelInvite = null;
  view = "duel";
  render();
  try {
    const loaded = await api("challenges/" + encodeURIComponent(id));
    if (location.hash !== "#duel/" + id) return;
    duelInvite = loaded;
  } catch (e) {
    duelError = e.message;
  }
  duelLoading = false;
  if (location.hash === "#duel/" + id) render();
}
function duelHeader(label) {
  return `<header class="player-header"><span class="brand">${brand()}</span><div class="player-header-actions">${window.quizliTheme.button()}<span class="guest-label">${label}</span></div></header>`;
}
function duelLanding() {
  const c = duelInvite;
  return `<div class="player-shell duel-shell">${duelHeader("Дуэль по приглашению")}<main class="duel-landing">${duelLoading ? '<p role="status">Открываем приглашение…</p>' : duelError ? `<h1>Дуэль недоступна</h1><p>${esc(duelError)}</p><button class="button secondary" data-act="retry-duel">Попробовать снова</button>` : c ? `<span class="arena-label">Тебе бросили вызов</span><h1>${c.score === c.total ? "Сможешь повторить?" : "Сможешь лучше?"}</h1><p class="duel-topic">${esc(c.title)}</p><div class="invite-benchmark"><span>Результат автора</span><strong>${c.score}<small> / ${c.total}</small></strong><div class="duel-slots" aria-hidden="true">${Array.from({ length: c.total }, () => "<i></i>").join("")}</div></div><div class="duel-rules"><p>Те же ${c.total} вопроса, в том же порядке.</p><p>Один верный ответ — один балл. Никаких бонусов за скорость.</p><p>После игры — сравнение каждого ответа.</p></div><button class="button primary wide" data-act="accept-duel">Принять вызов →</button><span class="duel-honesty">Дружеская дуэль, без рейтинга и регистрации.</span>` : ""}</main></div>`;
}
function duelPlayer() {
  const s = session,
    c = s.duel,
    last = s.answers.at(-1),
    q = s.current;
  let body;
  if (s.finished) {
    const delta = s.score - c.score;
    body = `<section class="duel-finish"><span class="arena-label">Дуэль завершена</span><h1>${delta > 0 ? "Этот раунд за тобой." : delta === 0 ? "Ничья. Достойно." : "В этот раз — за другом."}</h1><div class="final-score"><div><span>ТЫ</span><strong>${s.score}</strong></div><span aria-hidden="true">:</span><div><span>АВТОР</span><strong>${c.score}</strong></div></div><h2>Где решился раунд</h2><div class="duel-rounds"><div class="duel-round-head"><span>Вопрос</span><span>Ты</span><span>Автор</span></div>${s.answers.map((x, i) => `<details class="duel-round"><summary><span>${esc(x.question.prompt)}</span><b class="${x.answer.correct ? "correct" : "incorrect"}" aria-label="${x.answer.correct ? "Верно" : "Ошибка"}">${x.answer.correct ? "✓" : "×"}</b><b class="${c.rounds[i] ? "correct" : "incorrect"}" aria-label="${c.rounds[i] ? "Верно" : "Ошибка"}">${c.rounds[i] ? "✓" : "×"}</b></summary><p>Твой ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный: <strong>${esc(x.question.options[x.question.correct])}</strong></p>${link(x.question.evidence.url, "Проверить источник")}</details>`).join("")}</div><p class="duel-honesty">Сравнение с сохранённым раундом автора. Общего рейтинга нет.</p><button class="button primary" data-act="duel-home">Выбрать другую игру →</button></section>`;
  } else if (feedback && last) {
    body = `<section class="feedback-card"><div class="feedback-icon ${last.answer.correct ? "good" : "bad"}">${last.answer.correct ? "✓" : "×"}</div><h1>${last.answer.correct ? "Есть балл." : "Теперь знаешь."}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url, "Проверить источник")}</div><button class="button primary wide" data-act="next">Продолжить →</button></section>`;
  } else {
    body = `<div class="duel-matchbar"><span>ТЫ <b>${s.score}</b></span><div class="duel-slots" aria-label="${s.answers.length} из ${s.total} отвечено">${Array.from({ length: s.total }, (_, i) => `<i class="${i < s.answers.length ? (s.answers[i].answer.correct ? "hit" : "miss") : i === s.answers.length ? "current" : ""}"></i>`).join("")}</div><span>АВТОР <b>${c.score}</b></span></div><div class="play-progress"><span>Вопрос ${s.answers.length + 1} / ${s.total}</span><span>Одинаковые вопросы для обоих</span></div><section class="play-question"><h1>${esc(q.prompt)}</h1>${q.image ? media(q.image, q.imageSource, true) : ""}<div class="play-options">${q.options.map((o, i) => `<button data-answer="${i}" ${q.image ? "disabled" : ""}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}<b>↗</b></button>`).join("")}</div></section>`;
  }
  return `<div class="player-shell duel-shell">${duelHeader("Дуэль")}<main class="player-main"><div class="eyebrow">${esc(q?.kind === "image" && !feedback ? "Узнай по фотографии" : s.title)}</div>${body}</main></div>`;
}
async function handleDuelAction(el) {
  const act = el.dataset.act;
  if (el.dataset.duelSeed) {
    if (!leaveEditor()) return true;
    await run("Готовим твой раунд", async () => {
      playReturnView = "catalog";
      guestQuiz = "";
      session = await api(
        "quizzes/" + el.dataset.duelSeed + "/start",
        "POST",
        {},
      );
      sessionStorage.setItem("session", session.id);
      sessionStorage.setItem("playReturn", "catalog");
      feedback = false;
      view = "play";
      location.hash = "play";
      render();
      window.scrollTo(0, 0);
    });
    return true;
  }
  if (act === "make-challenge") {
    await run("Сохраняем твой вызов", async () => {
      const c = await api("sessions/" + session.id + "/challenge", "POST", {});
      madeChallenges.set(session.id, c);
      render();
      document.querySelector(".challenge-composer")?.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    });
    return true;
  }
  if (el.dataset.copyDuel) {
    const status = document.getElementById("duel-copy-status");
    try {
      await navigator.clipboard.writeText(duelURL(el.dataset.copyDuel));
      el.textContent = "Скопировано";
      if (status) status.textContent = "Приглашение скопировано.";
    } catch {
      document.getElementById("duel-url")?.select();
      if (status) status.textContent = "Скопируй выделенную ссылку.";
    }
    return true;
  }
  if (el.dataset.exportDuel) {
    await run("Готовим файл дуэли", async () => {
      const r = await fetch(
        "/api/challenges/" + el.dataset.exportDuel + "/export",
      );
      if (!r.ok) throw new Error("Не удалось скачать дуэль. Попробуй ещё раз.");
      const u = URL.createObjectURL(await r.blob()),
        a = document.createElement("a");
      a.href = u;
      a.download = "quizli-duel.html";
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
      toast("Файл дуэли скачан. Отправь его другу.");
    });
    return true;
  }
  if (act === "accept-duel") {
    await run("Начинаем дуэль", async () => {
      const key = "duel-session-" + duelInvite.id,
        saved = sessionStorage.getItem(key);
      session = saved
        ? await api("sessions/" + saved)
        : await api("challenges/" + duelInvite.id + "/start", "POST", {});
      sessionStorage.setItem(key, session.id);
      feedback = false;
      guestQuiz = "";
      view = "play";
      render();
      window.scrollTo(0, 0);
    });
    return true;
  }
  if (act === "retry-duel") {
    await loadDuel(location.hash.slice(6));
    return true;
  }
  if (act === "duel-home") {
    await sync();
    guestQuiz = "";
    session = null;
    await navigate("catalog");
    return true;
  }
  return false;
}
