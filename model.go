package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
	"unicode/utf8"
)

type Topic struct {
	Category    string `json:"category,omitempty"`
	Pinned      bool   `json:"pinned,omitempty"`
	ViewsKnown  bool   `json:"viewsKnown,omitempty"`
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Extract     string `json:"extract"`
	URL         string `json:"url"`
	Image       string `json:"image"`
	ImageSource string `json:"imageSource"`
	Views       int    `json:"views"`
	Rank        int    `json:"rank"`
	Date        string `json:"date"`
	Mode        string `json:"mode"`
}
type Evidence struct {
	URL       string `json:"url"`
	Property  string `json:"property"`
	Value     string `json:"value"`
	Claim     string `json:"claim"`
	Retrieved string `json:"retrieved"`
}
type Question struct {
	Subject     string   `json:"subject,omitempty"`
	ID          string   `json:"id"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	Correct     int      `json:"correct"`
	Kind        string   `json:"kind"`
	Difficulty  int      `json:"difficulty"`
	Image       string   `json:"image,omitempty"`
	ImageSource string   `json:"imageSource,omitempty"`
	Evidence    Evidence `json:"evidence"`
	Edited      bool     `json:"edited"`
}
type Quiz struct {
	ID        string     `json:"id"`
	Title     string     `json:"title"`
	Subtitle  string     `json:"subtitle"`
	Status    string     `json:"status"`
	Version   int        `json:"version"`
	Questions []Question `json:"questions"`
}
type Pack struct {
	ID      string `json:"id"`
	Topic   Topic  `json:"topic"`
	Created string `json:"created"`
	Quizzes []Quiz `json:"quizzes"`
}
type Adaptation struct {
	Ability float64 `json:"ability"`
	Count   int     `json:"count"`
	Events  []Event `json:"events"`
}
type Event struct {
	Time       string  `json:"time"`
	QuizID     string  `json:"quizId"`
	QuestionID string  `json:"questionId"`
	Correct    bool    `json:"correct"`
	Before     float64 `json:"before"`
	After      float64 `json:"after"`
	Target     int     `json:"target"`
}
type Answer struct {
	QuestionID string `json:"questionId"`
	Choice     int    `json:"choice"`
	Correct    bool   `json:"correct"`
}
type Session struct {
	ChallengeID string     `json:"challengeId,omitempty"`
	Mode        string     `json:"mode,omitempty"`
	ParentID    string     `json:"parentId,omitempty"`
	Goal        int        `json:"goal,omitempty"`
	ID          string     `json:"id"`
	QuizID      string     `json:"quizId"`
	Title       string     `json:"title"`
	Version     int        `json:"version"`
	Bank        []Question `json:"bank"`
	Order       []string   `json:"order"`
	Answers     []Answer   `json:"answers"`
	Finished    bool       `json:"finished"`
}
type State struct {
	Challenges map[string]*Challenge `json:"challenges,omitempty"`
	Mistakes   map[string]Question   `json:"mistakes"`
	Topics     []Topic               `json:"topics"`
	Packs      []Pack                `json:"packs"`
	Sessions   map[string]*Session   `json:"sessions"`
	Adaptation Adaptation            `json:"adaptation"`
}
type Store struct {
	mu    sync.Mutex
	path  string
	state State
}

func now() string                { return time.Now().UTC().Format(time.RFC3339) }
func newID(prefix string) string { return fmt.Sprintf("%s%x", prefix, time.Now().UnixNano()) }
func newStore(path string) (*Store, error) {
	s := &Store{path: path, state: State{Topics: seedTopics(), Packs: []Pack{}, Sessions: map[string]*Session{}, Adaptation: Adaptation{Ability: .6, Events: []Event{}}}}
	b, err := os.ReadFile(path)
	if err == nil {
		if err = json.Unmarshal(b, &s.state); err != nil {
			return nil, fmt.Errorf("повреждено состояние %s: %w", path, err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	if s.state.Sessions == nil {
		s.state.Sessions = map[string]*Session{}
	}
	s.state.Topics = curateTopics(s.state.Topics)
	migratePractice(&s.state)
	return s, nil
}

// A mutation is committed only if the complete new state reached disk.
func (s *Store) transaction(fn func(*State) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	backup, _ := json.Marshal(s.state)
	if err := fn(&s.state); err != nil {
		var restored State
		_ = json.Unmarshal(backup, &restored)
		s.state = restored
		return err
	}
	b, err := json.MarshalIndent(s.state, "", "  ")
	if err == nil {
		err = os.MkdirAll(filepath.Dir(s.path), 0700)
	}
	var f *os.File
	if err == nil {
		f, err = os.CreateTemp(filepath.Dir(s.path), ".state-*")
	}
	if err == nil {
		defer os.Remove(f.Name())
		if err = f.Chmod(0600); err == nil {
			_, err = f.Write(b)
		}
		if err == nil {
			err = f.Sync()
		}
		closeErr := f.Close()
		if err == nil {
			err = closeErr
		}
		if err == nil {
			err = os.Rename(f.Name(), s.path)
		}
	}
	if err != nil {
		var restored State
		_ = json.Unmarshal(backup, &restored)
		s.state = restored
		return fmt.Errorf("не удалось сохранить: %w", err)
	}
	return nil
}
func target(a float64) int {
	if a < .45 {
		return 1
	}
	if a >= .75 {
		return 3
	}
	return 2
}
func validateQuestion(q Question) error {
	if utf8.RuneCountInString(q.Prompt) < 5 || utf8.RuneCountInString(q.Prompt) > 600 {
		return errors.New("вопрос должен содержать от 5 до 600 символов")
	}
	if len(q.Options) < 2 || len(q.Options) > 4 || q.Correct < 0 || q.Correct >= len(q.Options) {
		return errors.New("проверьте варианты и правильный ответ")
	}
	seen := map[string]bool{}
	for _, o := range q.Options {
		if len(o) == 0 || utf8.RuneCountInString(o) > 250 || seen[o] {
			return errors.New("варианты должны быть непустыми, разными и короче 250 символов")
		}
		seen[o] = true
	}
	return nil
}
func findQuiz(st *State, id string) (*Quiz, error) {
	for i := range st.Packs {
		for j := range st.Packs[i].Quizzes {
			q := &st.Packs[i].Quizzes[j]
			if q.ID == id {
				return q, nil
			}
		}
	}
	return nil, errors.New("опросник не найден")
}
func chooseNext(s *Session, a float64) string {
	used := map[string]bool{}
	for _, id := range s.Order {
		used[id] = true
	}
	candidates := []Question{}
	for _, q := range s.Bank {
		if !used[q.ID] {
			candidates = append(candidates, q)
		}
	}
	sort.SliceStable(candidates, func(i, j int) bool {
		return math.Abs(float64(candidates[i].Difficulty-target(a))) < math.Abs(float64(candidates[j].Difficulty-target(a)))
	})
	if len(candidates) == 0 {
		return ""
	}
	return candidates[0].ID
}
