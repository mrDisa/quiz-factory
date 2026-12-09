package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"
)

//go:embed web/*
var web embed.FS

type App struct {
	store   *Store
	sources Sources
}
type apiError struct {
	Error string `json:"error"`
	Stage string `json:"stage"`
}

func respond(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, code int, stage string, e error) {
	respond(w, code, apiError{e.Error(), stage})
}
func decode(w http.ResponseWriter, r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return fmt.Errorf("неверный JSON: %w", err)
	}
	return nil
}
func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	a.challengeRoutes(mux)
	a.customRoutes(mux)
	mux.HandleFunc("GET /api/catalog", func(w http.ResponseWriter, r *http.Request) {
		v, err := catalogSummary()
		if err != nil {
			fail(w, 500, "catalog", err)
			return
		}
		respond(w, 200, v)
	})
	mux.HandleFunc("POST /api/practice/start", func(w http.ResponseWriter, r *http.Request) {
		var id string
		err := a.store.transaction(func(st *State) error {
			var err error
			id, err = startPractice(st, practiceQuestions(st), "")
			return err
		})
		if err != nil {
			fail(w, 400, "practice", err)
			return
		}
		a.sessionView(w, id)
	})
	mux.HandleFunc("POST /api/sessions/{id}/review", func(w http.ResponseWriter, r *http.Request) {
		var id string
		err := a.store.transaction(func(st *State) error {
			s := st.Sessions[r.PathValue("id")]
			if s == nil || !s.Finished || s.Mode == "duel" {
				return errors.New("сначала завершите игру")
			}
			var err error
			id, err = startPractice(st, sessionMistakes(s), s.ID)
			return err
		})
		if err != nil {
			fail(w, 400, "practice", err)
			return
		}
		a.sessionView(w, id)
	})
	mux.HandleFunc("GET /api/quizzes/{id}/export", a.exportQuiz)
	mux.HandleFunc("GET /api/quizzes/{id}/preview", a.previewQuiz)
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) {
		a.store.mu.Lock()
		defer a.store.mu.Unlock()
		results := []map[string]any{}
		for _, session := range a.store.state.Sessions {
			if !session.Finished {
				continue
			}
			score := 0
			for _, answer := range session.Answers {
				if answer.Correct {
					score++
				}
			}
			results = append(results, map[string]any{"id": session.ID, "title": session.Title, "score": score, "total": len(session.Answers), "quizId": session.QuizID, "mode": session.Mode, "parentId": session.ParentID})
		}
		sort.Slice(results, func(i, j int) bool { return results[i]["id"].(string) > results[j]["id"].(string) })
		respond(w, 200, struct {
			Topics     []Topic          `json:"topics"`
			Packs      []Pack           `json:"packs"`
			Adaptation Adaptation       `json:"adaptation"`
			Results    []map[string]any `json:"results"`
			Mistakes   int              `json:"mistakes"`
		}{a.store.state.Topics, a.store.state.Packs, a.store.state.Adaptation, results, len(a.store.state.Mistakes)})
	})
	mux.HandleFunc("POST /api/topics/refresh", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Date string `json:"date"`
		}
		if err := decode(w, r, &in); err != nil {
			fail(w, 400, "sources", err)
			return
		}
		if in.Date == "" {
			in.Date = time.Now().UTC().AddDate(0, 0, -2).Format("2006-01-02")
		}
		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		topics, err := a.sources.liveTopics(ctx, in.Date)
		if err != nil {
			fail(w, 502, "sources", err)
			return
		}
		err = a.store.transaction(func(st *State) error { st.Topics = mergeTopics(st.Topics, topics); return nil })
		if err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 200, topics)
	})
	mux.HandleFunc("POST /api/topics/snapshot", func(w http.ResponseWriter, r *http.Request) {
		err := a.store.transaction(func(st *State) error { st.Topics = mergeTopics(st.Topics, seedTopics()); return nil })
		if err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/generate", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			TopicID string `json:"topicId"`
		}
		if err := decode(w, r, &in); err != nil {
			fail(w, 400, "generation", err)
			return
		}
		a.store.mu.Lock()
		topics := append([]Topic{}, a.store.state.Topics...)
		a.store.mu.Unlock()
		var t Topic
		for _, v := range topics {
			if v.ID == in.TopicID {
				t = v
			}
		}
		if t.ID == "" {
			fail(w, 404, "sources", errors.New("тема не найдена"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 120*time.Second)
		defer cancel()
		p, err := a.sources.generate(ctx, t, topics)
		if err != nil {
			fail(w, 502, "generation", err)
			return
		}
		if err = a.store.transaction(func(st *State) error { st.Packs = append(st.Packs, p); return nil }); err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 201, p)
	})
	mux.HandleFunc("PUT /api/quizzes/{id}/questions/{question}", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Prompt  string   `json:"prompt"`
			Options []string `json:"options"`
			Correct int      `json:"correct"`
			Version int      `json:"version"`
		}
		if err := decode(w, r, &in); err != nil {
			fail(w, 400, "editing", err)
			return
		}
		err := a.store.transaction(func(st *State) error {
			q, err := findQuiz(st, r.PathValue("id"))
			if err != nil {
				return err
			}
			if q.Version != in.Version {
				return errors.New("версия изменилась: обновите страницу перед сохранением")
			}
			for i := range q.Questions {
				old := q.Questions[i]
				if old.ID == r.PathValue("question") {
					old.Prompt = strings.TrimSpace(in.Prompt)
					old.Options = make([]string, len(in.Options))
					for i, o := range in.Options {
						old.Options[i] = strings.TrimSpace(o)
					}
					old.Correct = in.Correct
					if err := validateQuestion(old); err != nil {
						return err
					}
					old.Edited = true
					q.Questions[i] = old
					q.Status = "draft"
					q.Version++
					return nil
				}
			}
			return errors.New("вопрос не найден")
		})
		if err != nil {
			fail(w, 400, "editing", err)
			return
		}
		respond(w, 200, map[string]bool{"saved": true})
	})
	mux.HandleFunc("POST /api/quizzes/{id}/ready", func(w http.ResponseWriter, r *http.Request) {
		err := a.store.transaction(func(st *State) error {
			q, err := findQuiz(st, r.PathValue("id"))
			if err != nil {
				return err
			}
			for _, x := range q.Questions {
				if err := validateQuestion(x); err != nil {
					return err
				}
			}
			q.Status = "ready"
			return nil
		})
		if err != nil {
			fail(w, 400, "review", err)
			return
		}
		respond(w, 200, map[string]bool{"ready": true})
	})
	mux.HandleFunc("POST /api/quizzes/{id}/start", func(w http.ResponseWriter, r *http.Request) {
		var id string
		err := a.store.transaction(func(st *State) error {
			q, err := findQuiz(st, r.PathValue("id"))
			catalogTitle := ""
			if err != nil {
				q, catalogTitle, err = catalogQuiz(r.PathValue("id"))
			}
			if err != nil {
				return err
			}
			if len(q.Questions) < 4 {
				return errors.New("недостаточно вопросов")
			}
			copyJSON, _ := json.Marshal(q.Questions)
			var bank []Question
			_ = json.Unmarshal(copyJSON, &bank)
			topicTitle := catalogTitle
			for _, p := range st.Packs {
				for _, quiz := range p.Quizzes {
					if quiz.ID == q.ID {
						topicTitle = p.Topic.Title
					}
				}
			}
			s := &Session{ID: newID("s"), QuizID: q.ID, Title: q.Title + " · " + topicTitle, Version: q.Version, Bank: bank, Order: []string{}, Answers: []Answer{}}
			first := ""
			for _, x := range bank {
				if x.Kind == "image" {
					first = x.ID
					break
				}
			}
			if first == "" {
				first = chooseNext(s, st.Adaptation.Ability)
			}
			s.Order = append(s.Order, first)
			st.Sessions[s.ID] = s
			id = s.ID
			return nil
		})
		if err != nil {
			fail(w, 400, "play", err)
			return
		}
		a.sessionView(w, id)
	})
	mux.HandleFunc("GET /api/sessions/{id}", func(w http.ResponseWriter, r *http.Request) { a.sessionView(w, r.PathValue("id")) })
	mux.HandleFunc("POST /api/sessions/{id}/answer", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			QuestionID string `json:"questionId"`
			Choice     int    `json:"choice"`
		}
		if err := decode(w, r, &in); err != nil {
			fail(w, 400, "answer", err)
			return
		}
		err := a.store.transaction(func(st *State) error {
			s, ok := st.Sessions[r.PathValue("id")]
			if !ok {
				return errors.New("прохождение не найдено")
			}
			for _, ans := range s.Answers {
				if ans.QuestionID == in.QuestionID {
					if ans.Choice == in.Choice {
						return nil
					}
					return errors.New("ответ уже зафиксирован")
				}
			}
			if s.Finished || in.QuestionID != s.Order[len(s.Order)-1] {
				return errors.New("этот вопрос сейчас не активен")
			}
			var q Question
			for _, x := range s.Bank {
				if x.ID == in.QuestionID {
					q = x
				}
			}
			if in.Choice < 0 || in.Choice >= len(q.Options) {
				return errors.New("выберите существующий вариант")
			}
			correct := in.Choice == q.Correct
			s.Answers = append(s.Answers, Answer{q.ID, in.Choice, correct})
			if s.Mode != "duel" {
				recordMistake(st, s, q, correct)
			}
			if s.Mode != "review" && s.Mode != "duel" {
				before := st.Adaptation.Ability
				signal := 0.
				if correct {
					signal = 1
				}
				st.Adaptation.Ability = .75*before + .25*signal
				st.Adaptation.Count++
				st.Adaptation.Events = append(st.Adaptation.Events, Event{now(), s.QuizID, q.ID, correct, before, st.Adaptation.Ability, target(st.Adaptation.Ability)})
				if len(st.Adaptation.Events) > 100 {
					st.Adaptation.Events = st.Adaptation.Events[1:]
				}
			}
			if len(s.Answers) >= sessionGoal(s) {
				s.Finished = true
			} else {
				if s.Mode == "duel" {
					s.Order = append(s.Order, s.Bank[len(s.Answers)].ID)
				} else {
					s.Order = append(s.Order, chooseNext(s, st.Adaptation.Ability))
				}
			}
			return nil
		})
		if err != nil {
			fail(w, 400, "answer", err)
			return
		}
		a.sessionView(w, r.PathValue("id"))
	})
	mux.HandleFunc("POST /api/adaptation/reset", func(w http.ResponseWriter, r *http.Request) {
		err := a.store.transaction(func(st *State) error { st.Adaptation = Adaptation{Ability: .6, Events: []Event{}}; return nil })
		if err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 200, map[string]bool{"reset": true})
	})
	assets, _ := fs.Sub(web, "web")
	mux.Handle("GET /", http.FileServer(http.FS(assets)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Local editor, same-origin writes only; never expose the prototype directly to the Internet.
		if r.Method != "GET" && r.Method != "HEAD" {
			if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host && origin != "https://"+r.Host {
				fail(w, 403, "access", errors.New("запрос с другого сайта запрещён"))
				return
			}
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' https://upload.wikimedia.org https://thumb.wikimedia.org; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	})
}
func (a *App) sessionView(w http.ResponseWriter, id string) {
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	s, ok := a.store.state.Sessions[id]
	if !ok {
		fail(w, 404, "play", errors.New("прохождение не найдено"))
		return
	}
	score := 0
	answers := []any{}
	for _, ans := range s.Answers {
		if ans.Correct {
			score++
		}
		for _, q := range s.Bank {
			if q.ID == ans.QuestionID {
				answers = append(answers, map[string]any{"question": q, "answer": ans})
			}
		}
	}
	var current any
	if !s.Finished {
		for _, q := range s.Bank {
			if q.ID == s.Order[len(s.Order)-1] {
				subject := q.Subject
				if q.Kind == "image" {
					subject = ""
				}
				current = map[string]any{"id": q.ID, "prompt": q.Prompt, "options": q.Options, "kind": q.Kind, "difficulty": q.Difficulty, "image": q.Image, "imageSource": q.ImageSource, "subject": subject}
			}
		}
	}
	var duel any
	if c := a.store.state.Challenges[s.ChallengeID]; c != nil {
		duel = challengeSummary(c, s.Finished)
	}
	respond(w, 200, map[string]any{"duel": duel, "id": s.ID, "quizId": s.QuizID, "title": s.Title, "version": s.Version, "finished": s.Finished, "score": score, "total": sessionGoal(s), "mode": s.Mode, "parentId": s.ParentID, "current": current, "answers": answers, "ability": a.store.state.Adaptation.Ability, "target": target(a.store.state.Adaptation.Ability)})
}
func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "listen address")
	data := flag.String("data", "var/state.json", "state file")
	flag.Parse()
	st, err := newStore(*data)
	if err != nil {
		log.Fatal(err)
	}
	app := &App{st, Sources{&http.Client{Timeout: 15 * time.Second}}}
	srv := &http.Server{Addr: *addr, Handler: app.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 150 * time.Second, IdleTimeout: 60 * time.Second}
	fmt.Fprintf(os.Stderr, "Quiz Foundry → http://%s\n", *addr)
	log.Fatal(srv.ListenAndServe())
}
