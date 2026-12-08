package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func setup(t *testing.T) (*App, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "state.json")
	st, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	return &App{st, Sources{http.DefaultClient}}, path
}
func request(t *testing.T, a *App, method, path string, body any) map[string]any {
	t.Helper()
	b, _ := json.Marshal(body)
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewReader(b)))
	if w.Code >= 400 {
		t.Fatalf("%s %s: %d %s", method, path, w.Code, w.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}
func generateFixture(t *testing.T, a *App) Pack {
	t.Helper()
	out := request(t, a, "POST", "/api/generate", map[string]string{"topicId": a.store.state.Topics[0].ID})
	b, _ := json.Marshal(out)
	var p Pack
	_ = json.Unmarshal(b, &p)
	return p
}
func TestFiveQuizzesAndPlayableMechanics(t *testing.T) {
	a, _ := setup(t)
	p := generateFixture(t, a)
	if len(p.Quizzes) != 5 {
		t.Fatal("expected exactly five quizzes")
	}
	seen := map[string]bool{}
	imageSeen := false
	for _, q := range p.Quizzes {
		if q.Status != "draft" || len(q.Questions) < 4 {
			t.Fatal("invalid generated quiz")
		}
		seen[q.Title] = true
		for _, x := range q.Questions {
			if err := validateQuestion(x); err != nil {
				t.Fatal(err)
			}
			if x.Evidence.URL == "" || x.Evidence.Value == "" {
				t.Fatal("lost provenance")
			}
			if x.Kind == "image" {
				imageSeen = true
			}
		}
		session := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
		for i := 0; i < 4; i++ {
			current := session["current"].(map[string]any)
			if _, ok := current["correct"]; ok {
				t.Fatal("answer leaked in active question")
			}
			id := current["id"].(string)
			correct := -1
			for _, x := range q.Questions {
				if x.ID == id {
					correct = x.Correct
				}
			}
			session = request(t, a, "POST", "/api/sessions/"+session["id"].(string)+"/answer", map[string]any{"questionId": id, "choice": correct})
		}
		if session["score"] != float64(4) || session["finished"] != true {
			t.Fatal("scoring failed", session)
		}
	}
	if len(seen) != 5 || !imageSeen {
		t.Fatal("missing variety")
	}
}
func TestEditingReadinessVersionAndRestart(t *testing.T) {
	a, path := setup(t)
	p := generateFixture(t, a)
	q := p.Quizzes[0]
	x := q.Questions[0]
	request(t, a, "POST", "/api/quizzes/"+q.ID+"/ready", nil)
	old := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
	request(t, a, "PUT", "/api/quizzes/"+q.ID+"/questions/"+x.ID, map[string]any{"prompt": "Отредактированный вопрос для проверки сохранения?", "options": x.Options, "correct": x.Correct, "version": 1})
	got, _ := findQuiz(&a.store.state, q.ID)
	if got.Status != "draft" || got.Version != 2 || !got.Questions[0].Edited {
		t.Fatal("edit did not invalidate readiness")
	}
	if got.Questions[0].Evidence != x.Evidence {
		t.Fatal("editor changed source evidence")
	}
	if a.store.state.Sessions[old["id"].(string)].Bank[0].Prompt != x.Prompt {
		t.Fatal("running session changed retroactively")
	}
	newer := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
	if newer["version"] != float64(2) {
		t.Fatal("new version not used")
	}
	if a.store.state.Sessions[newer["id"].(string)].Bank[0].Prompt == x.Prompt {
		t.Fatal("edit absent in next session")
	}
	restarted, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	restored, _ := findQuiz(&restarted.state, q.ID)
	if restored.Questions[0].Prompt != got.Questions[0].Prompt {
		t.Fatal("edit not persisted")
	}
	w := httptest.NewRecorder()
	b, _ := json.Marshal(map[string]any{"prompt": x.Prompt, "options": x.Options, "correct": 0, "version": 1})
	a.routes().ServeHTTP(w, httptest.NewRequest("PUT", "/api/quizzes/"+q.ID+"/questions/"+x.ID, bytes.NewReader(b)))
	if w.Code != 400 {
		t.Fatal("stale edit accepted")
	}
}
func TestAdaptationReplayResetAndPersistence(t *testing.T) {
	a, path := setup(t)
	p := generateFixture(t, a)
	q := p.Quizzes[0]
	s := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
	current := s["current"].(map[string]any)
	id := current["id"].(string)
	var x Question
	for _, v := range q.Questions {
		if v.ID == id {
			x = v
		}
	}
	payload := map[string]any{"questionId": id, "choice": (x.Correct + 1) % len(x.Options)}
	endpoint := "/api/sessions/" + s["id"].(string) + "/answer"
	request(t, a, "POST", endpoint, payload)
	request(t, a, "POST", endpoint, payload)
	if a.store.state.Adaptation.Count != 1 {
		t.Fatal("duplicate answer learned twice")
	}
	if a.store.state.Adaptation.Ability < .449 || a.store.state.Adaptation.Ability > .451 {
		t.Fatal("wrong EWMA")
	}
	restarted, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	if restarted.state.Adaptation.Count != 1 {
		t.Fatal("learning lost after restart")
	}
	request(t, a, "POST", "/api/adaptation/reset", nil)
	if a.store.state.Adaptation.Ability != .6 || len(a.store.state.Packs) != 1 {
		t.Fatal("reset erased content or didn't reset ability")
	}
	if target(.3) != 1 || target(.6) != 2 || target(.8) != 3 {
		t.Fatal("thresholds")
	}
	// Route changes with the same bank when the target changes.
	bank := []Question{{ID: "easy", Difficulty: 1}, {ID: "hard", Difficulty: 3}, {ID: "medium", Difficulty: 2}}
	sess := &Session{Bank: bank}
	if chooseNext(sess, .3) != "easy" || chooseNext(sess, .8) != "hard" {
		t.Fatal("adaptation has no actual effect")
	}
}
func TestConcurrentDuplicateAnswer(t *testing.T) {
	a, _ := setup(t)
	p := generateFixture(t, a)
	q := p.Quizzes[0]
	s := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
	id := s["current"].(map[string]any)["id"].(string)
	b, _ := json.Marshal(map[string]any{"questionId": id, "choice": 0})
	handler := a.routes()
	var wg sync.WaitGroup
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, httptest.NewRequest("POST", "/api/sessions/"+s["id"].(string)+"/answer", bytes.NewReader(b)))
			if w.Code != 200 {
				t.Errorf("duplicate should be idempotent: %d", w.Code)
			}
		}()
	}
	wg.Wait()
	if a.store.state.Adaptation.Count != 1 {
		t.Fatal("race counted duplicate")
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestSourceFailureDoesNotCreatePartialPack(t *testing.T) {
	a, _ := setup(t)
	a.sources.Client = &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 503, Body: io.NopCloser(bytes.NewBufferString("unavailable")), Header: http.Header{}}, nil
	})}
	topic := a.store.state.Topics[0]
	topic.Mode = "live"
	_, err := a.sources.generate(context.Background(), topic, a.store.state.Topics)
	if err == nil {
		t.Fatal("failure hidden")
	}
	if len(a.store.state.Packs) != 0 {
		t.Fatal("partial pack")
	}
	generateFixture(t, a)
}
func TestFailedSaveRollsBackMutation(t *testing.T) {
	a, _ := setup(t)
	file := filepath.Join(t.TempDir(), "file")
	if err := os.WriteFile(file, []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	a.store.path = filepath.Join(file, "state.json")
	err := a.store.transaction(func(s *State) error { s.Adaptation.Ability = .99; return nil })
	if err == nil || a.store.state.Adaptation.Ability != .6 {
		t.Fatal("mutation survived failed save")
	}
}
func TestCrossOriginWriteAndInvalidAnswer(t *testing.T) {
	a, _ := setup(t)
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", "/api/adaptation/reset", nil)
	r.Header.Set("Origin", "https://untrusted.example")
	a.routes().ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("cross-origin write accepted")
	}
	p := generateFixture(t, a)
	s := request(t, a, "POST", "/api/quizzes/"+p.Quizzes[0].ID+"/start", nil)
	b, _ := json.Marshal(map[string]any{"questionId": "fabricated", "choice": 999})
	w = httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/sessions/"+s["id"].(string)+"/answer", bytes.NewReader(b)))
	if w.Code != 400 || a.store.state.Adaptation.Count != 0 {
		t.Fatal("invalid answer changed learning")
	}
}

func TestThumbnailSourcePointsToOriginalFile(t *testing.T) {
	var s Summary
	s.OriginalImage.Source = "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Michael_Caine_1967_further_crop.tif/lossless-page1-330px-Michael_Caine_1967_further_crop.tif.png"
	if got := imagePage(s); got != "https://commons.wikimedia.org/wiki/File:Michael_Caine_1967_further_crop.tif" {
		t.Fatal("thumbnail derivative used as Commons file", got)
	}
	s.OriginalImage.Source = "https://upload.wikimedia.org/wikipedia/en/2/2e/Poster.jpg"
	if got := imagePage(s); got != "https://en.wikipedia.org/wiki/File:Poster.jpg" {
		t.Fatal("local Wikipedia image attributed to Commons", got)
	}
}

func TestExportReadyGameIsStandaloneAndSafe(t *testing.T) {
	a, _ := setup(t)
	p := generateFixture(t, a)
	q := p.Quizzes[3]
	handler := a.routes()
	for _, path := range []string{"export", "preview"} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", "/api/quizzes/"+q.ID+"/"+path, nil))
		if w.Code < 400 {
			t.Fatal("draft shared without review")
		}
	}
	request(t, a, "POST", "/api/quizzes/"+q.ID+"/ready", nil)
	preview := request(t, a, "GET", "/api/quizzes/"+q.ID+"/preview", nil)
	if _, ok := preview["correct"]; ok {
		t.Fatal("preview exposes answer")
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("GET", "/api/quizzes/"+q.ID+"/export", nil))
	body := w.Body.String()
	if w.Code != 200 || !strings.Contains(body, "data:image/jpeg;base64,") || !strings.Contains(body, "quiz-data") {
		t.Fatal("export missing embedded content")
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "sha256-") {
		t.Fatal("inline scripts not protected by hashes")
	}
	if !strings.Contains(body, "data:font/ttf;base64,") || strings.Contains(body, "/manrope.ttf") {
		t.Fatal("export font depends on server")
	}
	_, styleStart, _ := strings.Cut(body, "<style>")
	style, _, _ := strings.Cut(styleStart, "</style>")
	styleHash := sha256.Sum256([]byte(style))
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "'sha256-"+base64.StdEncoding.EncodeToString(styleHash[:])+"'") {
		t.Fatal("exported styles do not match CSP hash after embedding font")
	}
	if a.store.state.Adaptation.Count != 0 || len(a.store.state.Sessions) != 0 {
		t.Fatal("export modified learning or sessions")
	}
	a.store.state.Packs[0].Quizzes[3].Questions[0].Prompt = "</script><script>alert('x')</script>"
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("GET", "/api/quizzes/"+q.ID+"/export", nil))
	if strings.Contains(w.Body.String(), "</script><script>alert") {
		t.Fatal("HTML injection in export")
	}
}
