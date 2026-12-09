package main

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

func sessionGoal(s *Session) int {
	if s.Goal > 0 {
		return s.Goal
	}
	return 4
}
func mistakeKey(s *Session, q Question) string {
	if s.Mode == "review" {
		return q.ID
	}
	return fmt.Sprintf("%s:v%d:%s", s.QuizID, s.Version, q.ID)
}
func recordMistake(st *State, s *Session, q Question, correct bool) {
	if st.Mistakes == nil {
		st.Mistakes = map[string]Question{}
	}
	key := mistakeKey(s, q)
	if correct {
		delete(st.Mistakes, key)
		return
	}
	q.ID = key
	q.Options = append([]string{}, q.Options...)
	if q.Subject == "" {
		parts := strings.Split(s.Title, " · ")
		q.Subject = parts[len(parts)-1]
	}
	st.Mistakes[key] = q
}
func migratePractice(st *State) {
	if st.Mistakes != nil {
		return
	}
	st.Mistakes = map[string]Question{}
	ids := []string{}
	for id := range st.Sessions {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		s := st.Sessions[id]
		if s.Mode == "duel" {
			continue
		}
		for _, ans := range s.Answers {
			for _, q := range s.Bank {
				if q.ID == ans.QuestionID {
					recordMistake(st, s, q, ans.Correct)
					break
				}
			}
		}
	}
}
func practiceQuestions(st *State) []Question {
	keys := []string{}
	for key := range st.Mistakes {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	questions := []Question{}
	for _, key := range keys {
		questions = append(questions, st.Mistakes[key])
		if len(questions) == 6 {
			break
		}
	}
	return questions
}
func startPractice(st *State, questions []Question, parentID string) (string, error) {
	if len(questions) == 0 {
		return "", fmt.Errorf("ошибок для повторения пока нет")
	}
	// Retries of a request resume the unfinished practice instead of creating duplicates.
	for _, s := range st.Sessions {
		if s.Mode == "review" && !s.Finished && s.ParentID == parentID {
			return s.ID, nil
		}
	}
	raw, _ := json.Marshal(questions)
	var bank []Question
	_ = json.Unmarshal(raw, &bank)
	id := newID("r")
	for i := range bank {
		shuffle(&bank[i], stableSeed(id+bank[i].ID))
	}
	s := &Session{ID: id, QuizID: "practice", Title: "Работа над ошибками", Mode: "review", ParentID: parentID, Goal: len(bank), Version: 1, Bank: bank, Order: []string{bank[0].ID}, Answers: []Answer{}}
	st.Sessions[id] = s
	return id, nil
}
func sessionMistakes(s *Session) []Question {
	out := []Question{}
	for _, ans := range s.Answers {
		if ans.Correct {
			continue
		}
		for _, q := range s.Bank {
			if q.ID == ans.QuestionID {
				q.ID = mistakeKey(s, q)
				if q.Subject == "" {
					parts := strings.Split(s.Title, " · ")
					q.Subject = parts[len(parts)-1]
				}
				out = append(out, q)
				break
			}
		}
	}
	return out
}
