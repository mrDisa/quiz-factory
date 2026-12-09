package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestChallengeFrozenFairMatchAndRestart(t *testing.T) {
	a, path := setup(t)
	s := request(t, a, "POST", "/api/quizzes/catalog-Q189226-4/start", nil)
	source := a.store.state.Sessions[s["id"].(string)]
	for i := 0; i < 4; i++ {
		current := s["current"].(map[string]any)
		var q Question
		for _, x := range source.Bank {
			if x.ID == current["id"] {
				q = x
			}
		}
		choice := q.Correct
		if i == 1 {
			choice = (choice + 1) % len(q.Options)
		}
		s = request(t, a, "POST", "/api/sessions/"+source.ID+"/answer", map[string]any{"questionId": q.ID, "choice": choice})
	}
	c := request(t, a, "POST", "/api/sessions/"+source.ID+"/challenge", nil)
	id := c["id"].(string)
	if c["score"] != float64(3) || len(id) != 32 {
		t.Fatal(c)
	}
	again := request(t, a, "POST", "/api/sessions/"+source.ID+"/challenge", nil)
	if again["id"] != id {
		t.Fatal("retry duplicated challenge")
	}
	preview := request(t, a, "GET", "/api/challenges/"+id, nil)
	if _, ok := preview["rounds"]; ok {
		t.Fatal("host answers revealed early")
	}
	raw, _ := json.Marshal(preview)
	if strings.Contains(string(raw), source.ID) || strings.Contains(string(raw), "questions") {
		t.Fatal("private data in preview")
	}
	before := a.store.state.Adaptation
	mistakes := len(a.store.state.Mistakes)
	st, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	a.store = st
	duel := request(t, a, "POST", "/api/challenges/"+id+"/start", nil)
	for i, ans := range source.Answers {
		current := duel["current"].(map[string]any)
		if current["id"] != ans.QuestionID {
			t.Fatal("unequal questions/order", current)
		}
		if _, ok := current["correct"]; ok {
			t.Fatal("answer exposed")
		}
		if _, ok := duel["duel"].(map[string]any)["rounds"]; ok {
			t.Fatal("host round exposed during game")
		}
		var q Question
		for _, x := range source.Bank {
			if x.ID == ans.QuestionID {
				q = x
			}
		}
		options := current["options"].([]any)
		for j, o := range q.Options {
			if options[j] != o {
				t.Fatal("options changed")
			}
		}
		duel = request(t, a, "POST", "/api/sessions/"+duel["id"].(string)+"/answer", map[string]any{"questionId": q.ID, "choice": q.Correct})
		if i < 3 && duel["finished"] == true {
			t.Fatal("ended early")
		}
	}
	if duel["score"] != float64(4) || duel["finished"] != true {
		t.Fatal(duel)
	}
	rounds := duel["duel"].(map[string]any)["rounds"].([]any)
	if len(rounds) != 4 || rounds[1] != false {
		t.Fatal("comparison missing", rounds)
	}
	if a.store.state.Adaptation.Count != before.Count || a.store.state.Adaptation.Ability != before.Ability || len(a.store.state.Mistakes) != mistakes {
		t.Fatal("friend polluted host adaptation")
	}
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/challenges/"+id+"/export", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"rounds":[true,false,true,true]`) || !strings.Contains(w.Body.String(), "portableDuel") {
		t.Fatal("portable duel missing", w.Code)
	}
	if strings.Contains(w.Body.String(), source.ID) {
		t.Fatal("source session leaked into file")
	}
}
func TestChallengeRequiresCompletedReviewedQuiz(t *testing.T) {
	a, _ := setup(t)
	p := generateFixture(t, a)
	q := p.Quizzes[0]
	s := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
	endpoint := "/api/sessions/" + s["id"].(string) + "/challenge"
	for _, finished := range []bool{false, true} {
		a.store.state.Sessions[s["id"].(string)].Finished = finished
		w := httptest.NewRecorder()
		a.routes().ServeHTTP(w, httptest.NewRequest("POST", endpoint, nil))
		if w.Code != 400 {
			t.Fatal("unreviewed or incomplete allowed")
		}
	}
}
