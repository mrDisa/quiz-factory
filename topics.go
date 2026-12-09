package main

import "strings"

func featuredEvent() Topic {
	var summary Summary
	_ = readFixture("apollo-summary.json", &summary)
	t := asTopic(summary, 0, 0, "2026-12-06", "snapshot")
	t.Title = "Аполлон-11"
	t.Category = "other"
	t.Image = "/portrait-Q43653.jpg"
	return t
}
func excludedTopic(t Topic) bool {
	return strings.Contains(strings.ToLower(strings.ReplaceAll(t.Title, "_", " ")), "fort hood shooting")
}
func curateTopics(topics []Topic) []Topic {
	out := []Topic{}
	hasEvent := false
	for _, t := range topics {
		if excludedTopic(t) {
			continue
		}
		if t.ID == "Q43653" {
			hasEvent = true
		}
		out = append(out, t)
	}
	if !hasEvent {
		out = append(out, featuredEvent())
	}
	return out
}
func mergeTopics(old, next []Topic) []Topic {
	out := append([]Topic{}, next...)
	for _, t := range old {
		if !t.Pinned {
			continue
		}
		found := false
		for i, n := range out {
			if n.ID == t.ID {
				out[i] = t
				found = true
				break
			}
		}
		if !found {
			out = append(out, t)
		}
	}
	return curateTopics(out)
}
