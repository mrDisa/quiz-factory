package main

import (
	"context"
	"fmt"
	"sync"
)

var catalogOnce sync.Once
var catalogData []Pack
var catalogError error

// Bundled fixture-backed games are immutable and never inserted into the editor's packs.
func starterCatalog() ([]Pack, error) {
	catalogOnce.Do(func() {
		topics := append(seedTopics(), featuredEvent())
		for _, t := range topics {
			p, err := (Sources{}).generate(context.Background(), t, topics)
			if err != nil {
				catalogError = err
				return
			}
			p.ID = "catalog-" + t.ID
			p.Created = "2026-12-06T00:00:00Z"
			for i := range p.Quizzes {
				p.Quizzes[i].ID = fmt.Sprintf("catalog-%s-%d", t.ID, i)
				p.Quizzes[i].Status = "ready"
			}
			catalogData = append(catalogData, p)
		}
	})
	return catalogData, catalogError
}
func catalogQuiz(id string) (*Quiz, string, error) {
	packs, err := starterCatalog()
	if err != nil {
		return nil, "", err
	}
	for _, p := range packs {
		for i := range p.Quizzes {
			if p.Quizzes[i].ID == id {
				return &p.Quizzes[i], p.Topic.Title, nil
			}
		}
	}
	return nil, "", fmt.Errorf("викторина не найдена")
}
func catalogSummary() ([]map[string]any, error) {
	packs, err := starterCatalog()
	if err != nil {
		return nil, err
	}
	out := []map[string]any{}
	for _, p := range packs {
		quizzes := []map[string]any{}
		for _, q := range p.Quizzes {
			quizzes = append(quizzes, map[string]any{"id": q.ID, "title": q.Title, "subtitle": q.Subtitle, "status": q.Status, "questionCount": len(q.Questions)})
		}
		out = append(out, map[string]any{"id": p.ID, "topic": p.Topic, "quizzes": quizzes, "catalog": true})
	}
	return out, nil
}
