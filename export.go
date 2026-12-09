package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"os"
	"strings"
)

// Export uses a detached copy so it cannot mutate editorial or player state.
func (a *App) exportQuiz(w http.ResponseWriter, r *http.Request) {
	a.store.mu.Lock()
	q, err := findQuiz(&a.store.state, r.PathValue("id"))
	if err != nil {
		q, _, err = catalogQuiz(r.PathValue("id"))
	}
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
	if topic.ID == "" {
		packs, _ := starterCatalog()
		for _, p := range packs {
			for _, x := range p.Quizzes {
				if x.ID == copyQuiz.ID {
					topic = p.Topic
				}
			}
		}
	}
	a.writeExport(w, copyQuiz, topic.Title, nil)
}

func (a *App) writeExport(w http.ResponseWriter, copyQuiz Quiz, topicTitle string, challenge map[string]any) {
	copyQuiz.Title = strings.ReplaceAll(copyQuiz.Title, "Визуальная память", "По фотографии")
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
		if strings.HasPrefix(image, "/media/") {
			path, err := a.mediaFile(strings.TrimPrefix(image, "/media/"))
			if err != nil {
				fail(w, 500, "media", err)
				return
			}
			raw, err := os.ReadFile(path)
			if err != nil {
				fail(w, 500, "media", errors.New("не найдено загруженное изображение"))
				return
			}
			copyQuiz.Questions[i].Image = "data:" + http.DetectContentType(raw) + ";base64," + base64.StdEncoding.EncodeToString(raw)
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
	payload, _ := json.Marshal(map[string]any{"quiz": copyQuiz, "topic": topicTitle, "credits": credits, "duel": challenge})
	js, _ := web.ReadFile("web/standalone.js")
	css, _ := web.ReadFile("web/standalone.css")
	font, _ := web.ReadFile("web/manrope.ttf")
	css = []byte(strings.ReplaceAll(string(css), "/manrope.ttf", "data:font/ttf;base64,"+base64.StdEncoding.EncodeToString(font)))
	icon, _ := web.ReadFile("web/icon.svg")
	iconURL := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString(icon)
	themeJS, _ := web.ReadFile("web/theme.js")
	themeHash := sha256.Sum256(themeJS)
	jsHash := sha256.Sum256(js)
	cssHash := sha256.Sum256(css)
	policy := fmt.Sprintf("default-src 'none'; font-src data:; img-src data: https://upload.wikimedia.org https://thumb.wikimedia.org; script-src 'sha256-%s' 'sha256-%s'; style-src 'sha256-%s'; base-uri 'none'; form-action 'none'", base64.StdEncoding.EncodeToString(jsHash[:]), base64.StdEncoding.EncodeToString(themeHash[:]), base64.StdEncoding.EncodeToString(cssHash[:]))
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="quizli-game.html"`)
	w.Header().Set("Content-Security-Policy", policy+"; frame-ancestors 'none'")
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="%s"><title>%s — Квизли</title><link rel="icon" href="%s" type="image/svg+xml"><script>%s</script><style>%s</style></head><body><header><b>квизли</b><span>Играйте без регистрации</span></header><main id="game"></main><script id="quiz-data" type="application/json">%s</script><script>%s</script></body></html>`, html.EscapeString(policy), html.EscapeString(copyQuiz.Title), iconURL, themeJS, css, payload, js)
}
func (a *App) previewQuiz(w http.ResponseWriter, r *http.Request) {
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	q, err := findQuiz(&a.store.state, r.PathValue("id"))
	if err != nil {
		q, _, err = catalogQuiz(r.PathValue("id"))
	}
	if err != nil || q.Status != "ready" {
		fail(w, 404, "play", errors.New("игра пока недоступна: автор должен завершить проверку вопросов"))
		return
	}
	respond(w, 200, map[string]any{"title": q.Title, "questions": 4})
}
