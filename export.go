package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"strings"
)

// Export uses a detached copy so it cannot mutate editorial or player state.
func (a *App) exportQuiz(w http.ResponseWriter, r *http.Request) {
	a.store.mu.Lock()
	q, err := findQuiz(&a.store.state, r.PathValue("id"))
	if err != nil {
		a.store.mu.Unlock()
		fail(w, 404, "export", err)
		return
	}
	if q.Status != "ready" {
		a.store.mu.Unlock()
		fail(w, 409, "review", errors.New("сначала завершите проверку вопросов"))
		return
	}
	b, _ := json.Marshal(q)
	var copyQuiz Quiz
	_ = json.Unmarshal(b, &copyQuiz)
	topic := Topic{}
	for _, p := range a.store.state.Packs {
		for _, x := range p.Quizzes {
			if x.ID == q.ID {
				topic = p.Topic
			}
		}
	}
	a.store.mu.Unlock()
	var allCredits []map[string]string
	_ = readFixture("media-credits.json", &allCredits)
	credits := []map[string]string{}
	for i := range copyQuiz.Questions {
		image := copyQuiz.Questions[i].Image
		for _, credit := range allCredits {
			if credit["file"] == "web"+image {
				credits = append(credits, credit)
			}
		}
		if strings.HasPrefix(image, "/portrait-") && !strings.Contains(image, "..") {
			raw, err := web.ReadFile("web" + image)
			if err != nil {
				fail(w, 500, "media", errors.New("не найдено изображение для экспорта"))
				return
			}
			copyQuiz.Questions[i].Image = "data:" + http.DetectContentType(raw) + ";base64," + base64.StdEncoding.EncodeToString(raw)
		}
	}
	payload, _ := json.Marshal(map[string]any{"quiz": copyQuiz, "topic": topic.Title, "credits": credits})
	js, _ := web.ReadFile("web/standalone.js")
	css, _ := web.ReadFile("web/standalone.css")
	font, _ := web.ReadFile("web/manrope.ttf")
	css = []byte(strings.ReplaceAll(string(css), "/manrope.ttf", "data:font/ttf;base64,"+base64.StdEncoding.EncodeToString(font)))
	jsHash := sha256.Sum256(js)
	cssHash := sha256.Sum256(css)
	policy := fmt.Sprintf("default-src 'none'; font-src data:; img-src data: https://upload.wikimedia.org https://thumb.wikimedia.org; script-src 'sha256-%s'; style-src 'sha256-%s'; base-uri 'none'; form-action 'none'", base64.StdEncoding.EncodeToString(jsHash[:]), base64.StdEncoding.EncodeToString(cssHash[:]))
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="quizli-game.html"`)
	w.Header().Set("Content-Security-Policy", policy+"; frame-ancestors 'none'")
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="%s"><title>%s — Квизли</title><style>%s</style></head><body><header><b><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="16" fill="#f4cc56"/><path d="M13 15a5 5 0 0 1 5-5h13a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5h-7l-8 6v-7a5 5 0 0 1-3-4V15Z" fill="#292640"/><path d="M21 18c0-4 7-4 7 0 0 3-4 2-4 5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="27" r="1.5" fill="#fff"/></svg>квизли</b><span>Играйте без регистрации</span></header><main id="game"></main><script id="quiz-data" type="application/json">%s</script><script>%s</script></body></html>`, html.EscapeString(policy), html.EscapeString(copyQuiz.Title), css, payload, js)
}
func (a *App) previewQuiz(w http.ResponseWriter, r *http.Request) {
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	q, err := findQuiz(&a.store.state, r.PathValue("id"))
	if err != nil || q.Status != "ready" {
		fail(w, 404, "play", errors.New("игра пока недоступна: автор должен завершить проверку вопросов"))
		return
	}
	respond(w, 200, map[string]any{"title": q.Title, "questions": 4})
}
