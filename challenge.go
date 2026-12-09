package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
)

// A challenge freezes exactly the questions the host answered, including option order.
// Neither the host's session token nor unplayed questions leave this snapshot.
type Challenge struct {
	ID        string     `json:"id"`
	SourceID  string     `json:"sourceId"`
	QuizID    string     `json:"quizId"`
	Title     string     `json:"title"`
	Version   int        `json:"version"`
	Questions []Question `json:"questions"`
	Correct   []bool     `json:"correct"`
	Score     int        `json:"score"`
}

func challengeSummary(c *Challenge, reveal bool) map[string]any {
	out := map[string]any{"id": c.ID, "title": c.Title, "score": c.Score, "total": len(c.Questions)}
	if reveal {
		out["rounds"] = c.Correct
	}
	return out
}
func (a *App) challengeRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/sessions/{id}/challenge", func(w http.ResponseWriter, r *http.Request) {
		var challengeID string
		err := a.store.transaction(func(st *State) error {
			s := st.Sessions[r.PathValue("id")]
			if s == nil || !s.Finished || len(s.Answers) != sessionGoal(s) || s.Mode == "review" || s.Mode == "duel" {
				return errors.New("сначала завершите обычную викторину")
			}
			q, err := findQuiz(st, s.QuizID)
			if err != nil {
				q, _, err = catalogQuiz(s.QuizID)
			}
			if err != nil || q.Status != "ready" {
				return errors.New("перед отправкой завершите проверку викторины")
			}
			for _, c := range st.Challenges {
				if c.SourceID == s.ID {
					challengeID = c.ID
					return nil
				}
			}
			token := make([]byte, 16)
			if _, err = rand.Read(token); err != nil {
				return err
			}
			c := &Challenge{ID: hex.EncodeToString(token), SourceID: s.ID, QuizID: s.QuizID, Title: s.Title, Version: s.Version, Questions: []Question{}, Correct: []bool{}}
			for _, ans := range s.Answers {
				for _, question := range s.Bank {
					if question.ID == ans.QuestionID {
						c.Questions = append(c.Questions, question)
						c.Correct = append(c.Correct, ans.Correct)
						if ans.Correct {
							c.Score++
						}
						break
					}
				}
			}
			if len(c.Questions) != len(s.Answers) {
				return errors.New("не удалось собрать вопросы дуэли")
			}
			// Detach option slices from the mutable session/editor bank.
			raw, _ := json.Marshal(c)
			var detached Challenge
			_ = json.Unmarshal(raw, &detached)
			c = &detached
			if st.Challenges == nil {
				st.Challenges = map[string]*Challenge{}
			}
			st.Challenges[c.ID] = c
			challengeID = c.ID
			return nil
		})
		if err != nil {
			fail(w, 400, "duel", err)
			return
		}
		a.store.mu.Lock()
		defer a.store.mu.Unlock()
		respond(w, 201, challengeSummary(a.store.state.Challenges[challengeID], false))
	})
	mux.HandleFunc("GET /api/challenges/{id}", func(w http.ResponseWriter, r *http.Request) {
		a.store.mu.Lock()
		defer a.store.mu.Unlock()
		c := a.store.state.Challenges[r.PathValue("id")]
		if c == nil {
			fail(w, 404, "duel", errors.New("дуэль не найдена"))
			return
		}
		respond(w, 200, challengeSummary(c, false))
	})
	mux.HandleFunc("POST /api/challenges/{id}/start", func(w http.ResponseWriter, r *http.Request) {
		var sessionID string
		err := a.store.transaction(func(st *State) error {
			c := st.Challenges[r.PathValue("id")]
			if c == nil {
				return errors.New("дуэль не найдена")
			}
			raw, _ := json.Marshal(c.Questions)
			var bank []Question
			_ = json.Unmarshal(raw, &bank)
			token := make([]byte, 16)
			if _, err := rand.Read(token); err != nil {
				return err
			}
			s := &Session{ID: "d" + hex.EncodeToString(token), QuizID: c.QuizID, Title: c.Title, Version: c.Version, Mode: "duel", ChallengeID: c.ID, Goal: len(bank), Bank: bank, Order: []string{bank[0].ID}, Answers: []Answer{}}
			st.Sessions[s.ID] = s
			sessionID = s.ID
			return nil
		})
		if err != nil {
			fail(w, 400, "duel", err)
			return
		}
		a.sessionView(w, sessionID)
	})
	mux.HandleFunc("GET /api/challenges/{id}/export", func(w http.ResponseWriter, r *http.Request) {
		a.store.mu.Lock()
		c := a.store.state.Challenges[r.PathValue("id")]
		if c == nil {
			a.store.mu.Unlock()
			fail(w, 404, "duel", errors.New("дуэль не найдена"))
			return
		}
		raw, _ := json.Marshal(c)
		var copy Challenge
		_ = json.Unmarshal(raw, &copy)
		a.store.mu.Unlock()
		a.writeExport(w, Quiz{ID: "duel-" + copy.ID, Title: copy.Title, Version: copy.Version, Status: "ready", Questions: copy.Questions}, copy.Title, challengeSummary(&copy, true))
	})
}
