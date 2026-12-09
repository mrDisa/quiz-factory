package main

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func answerCurrent(t *testing.T, a *App, id string, correct bool) map[string]any {
	t.Helper()
	s := a.store.state.Sessions[id]
	qid := s.Order[len(s.Order)-1]
	choice := 0
	for _, q := range s.Bank {
		if q.ID == qid {
			choice = q.Correct
			if !correct {
				choice = (choice + 1) % len(q.Options)
			}
			break
		}
	}
	return request(t, a, "POST", "/api/sessions/"+id+"/answer", map[string]any{"questionId": qid, "choice": choice})
}
func TestCatalogPlayableWithoutCreatingOrExposingAnswers(t *testing.T) {
	a, _ := setup(t)
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/catalog", nil))
	if w.Code != 200 || strings.Contains(w.Body.String(), "\"correct\"") {
		t.Fatal("catalog leaks keys or fails")
	}
	var packs []struct {
		Quizzes []struct {
			ID string `json:"id"`
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &packs); err != nil {
		t.Fatal(err)
	}
	if len(packs) != 3 || len(a.store.state.Packs) != 0 {
		t.Fatal("catalog missing or changes user collection")
	}
	for _, p := range packs {
		for _, q := range p.Quizzes {
			game := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
			id := game["id"].(string)
			if _, ok := game["current"].(map[string]any)["correct"]; ok {
				t.Fatal("active answer exposed")
			}
			for i := 0; i < 4; i++ {
				game = answerCurrent(t, a, id, true)
			}
			if game["score"] != float64(4) || game["finished"] != true {
				t.Fatalf("catalog quiz %s failed", q.ID)
			}
		}
	}
	if len(a.store.state.Packs) != 0 {
		t.Fatal("playing catalog creates editor packs")
	}
	state := request(t, a, "GET", "/api/state", nil)
	rows := state["results"].([]any)
	if len(rows) != 15 || rows[0].(map[string]any)["quizId"] == nil {
		t.Fatal("completion cannot identify played quiz")
	}
	w = httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/quizzes/"+packs[0].Quizzes[0].ID+"/ready", nil))
	if w.Code < 400 {
		t.Fatal("catalog is editable")
	}
}
func TestPracticeResolvesPersistedErrorsWithoutChangingAbility(t *testing.T) {
	a, path := setup(t)
	p := generateFixture(t, a)
	game := request(t, a, "POST", "/api/quizzes/"+p.Quizzes[3].ID+"/start", nil)
	id := game["id"].(string)
	for i := 0; i < 4; i++ {
		game = answerCurrent(t, a, id, i >= 2)
	}
	if len(a.store.state.Mistakes) != 2 {
		t.Fatal("mistakes not collected")
	}
	before, _ := json.Marshal(a.store.state.Sessions[id])
	ability, count := a.store.state.Adaptation.Ability, a.store.state.Adaptation.Count
	practice := request(t, a, "POST", "/api/sessions/"+id+"/review", nil)
	pid := practice["id"].(string)
	if practice["current"].(map[string]any)["subject"] != "" {
		t.Fatal("image review reveals subject before answer")
	}
	if practice["total"] != float64(2) || practice["mode"] != "review" {
		t.Fatal("review is not sized to mistakes")
	}
	again := request(t, a, "POST", "/api/sessions/"+id+"/review", nil)
	if again["id"] != pid {
		t.Fatal("request retry duplicates practice")
	}
	for i := 0; i < 2; i++ {
		practice = answerCurrent(t, a, pid, true)
	}
	if practice["score"] != float64(2) || practice["finished"] != true || len(a.store.state.Mistakes) != 0 {
		t.Fatal("correct repeat did not resolve errors")
	}
	if a.store.state.Adaptation.Ability != ability || a.store.state.Adaptation.Count != count {
		t.Fatal("practice distorts ability")
	}
	after, _ := json.Marshal(a.store.state.Sessions[id])
	if string(before) != string(after) {
		t.Fatal("practice changes original result")
	}
	st, err := newStore(path)
	if err != nil || len(st.state.Mistakes) != 0 || !st.state.Sessions[pid].Finished {
		t.Fatal("practice not persisted")
	}
}
func TestPracticeQueueAndFailedSaveRollback(t *testing.T) {
	a, _ := setup(t)
	p := generateFixture(t, a)
	game := request(t, a, "POST", "/api/quizzes/"+p.Quizzes[0].ID+"/start", nil)
	id := game["id"].(string)
	before, _ := json.Marshal(a.store.state)
	realPath := a.store.path
	a.store.path = t.TempDir()
	s := a.store.state.Sessions[id]
	qid := s.Order[0]
	q := s.Bank[0]
	for _, candidate := range s.Bank {
		if candidate.ID == qid {
			q = candidate
		}
	}
	payload, _ := json.Marshal(map[string]any{"questionId": qid, "choice": (q.Correct + 1) % len(q.Options)})
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/sessions/"+id+"/answer", strings.NewReader(string(payload))))
	if w.Code < 400 {
		t.Fatal("save failure ignored")
	}
	after, _ := json.Marshal(a.store.state)
	if string(before) != string(after) {
		t.Fatal("failed answer leaves map mutations")
	}
	a.store.path = realPath
	answerCurrent(t, a, id, false)
	practice := request(t, a, "POST", "/api/practice/start", nil)
	if practice["total"] != float64(1) {
		t.Fatal("queue has wrong size")
	}
	st, err := newStore(filepath.Clean(realPath))
	if err != nil || len(st.state.Mistakes) != 1 {
		t.Fatal("queued error missing after restart")
	}
}

func TestCatalogGuestLinksAndPortableExport(t *testing.T) {
	a, _ := setup(t)
	packs, err := starterCatalog()
	if err != nil {
		t.Fatal(err)
	}
	q := packs[0].Quizzes[3]
	preview := request(t, a, "GET", "/api/quizzes/"+q.ID+"/preview", nil)
	if preview["questions"] != float64(4) || strings.Contains(fmt.Sprint(preview), "correct") {
		t.Fatal("invalid guest preview")
	}
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/quizzes/"+q.ID+"/export", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "data:image/jpeg;base64,") || !strings.Contains(w.Body.String(), packs[0].Topic.Title) {
		t.Fatal("catalog export is not portable or loses topic")
	}
	if len(a.store.state.Packs) != 0 || len(a.store.state.Sessions) != 0 {
		t.Fatal("sharing catalog mutates user state")
	}
}
