package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func ownInput() map[string]any {
	questions := []map[string]any{}
	for _, q := range []struct{ Prompt, Correct, Wrong string }{{"Какая ракета использовалась в миссии?", "Сатурн-5", "Ариан-5"}, {"С какой страной связана миссия?", "США", "Япония"}, {"В каком году состоялась миссия?", "1969", "1980"}, {"Какая организация проводила миссию?", "НАСА", "ЕКА"}} {
		questions = append(questions, map[string]any{"prompt": q.Prompt, "options": []string{q.Correct, q.Wrong}, "correct": 0})
	}
	return map[string]any{"title": "Мой фильм или событие", "category": "film", "source": "https://en.wikipedia.org/wiki/Apollo_11", "image": "", "questions": questions}
}
func TestOwnQuestionsMediaPlayExportAndRestart(t *testing.T) {
	a, path := setup(t)
	img := image.NewRGBA(image.Rect(0, 0, 3, 3))
	img.Set(1, 1, color.RGBA{255, 240, 10, 255})
	var data bytes.Buffer
	_ = png.Encode(&data, img)
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/media", bytes.NewReader(data.Bytes())))
	if w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	var uploaded map[string]string
	_ = json.Unmarshal(w.Body.Bytes(), &uploaded)
	in := ownInput()
	in["image"] = uploaded["image"]
	raw := request(t, a, "POST", "/api/packs/custom", in)
	b, _ := json.Marshal(raw)
	var p Pack
	_ = json.Unmarshal(b, &p)
	if p.Topic.Category != "film" || p.Topic.Mode != "custom" || len(p.Quizzes) != 5 || p.Topic.Views != 0 {
		t.Fatal("wrong author metadata", p.Topic)
	}
	for _, q := range p.Quizzes {
		if q.Status != "draft" {
			t.Fatal("author questions published without review")
		}
		for _, x := range q.Questions {
			if x.Evidence.URL != in["source"] || x.Evidence.Value == "" {
				t.Fatal("source lost")
			}
		}
		game := request(t, a, "POST", "/api/quizzes/"+q.ID+"/start", nil)
		for i := 0; i < 4; i++ {
			game = answerCurrent(t, a, game["id"].(string), true)
		}
		if game["score"] != float64(4) || game["finished"] != true {
			t.Fatal("own game failed")
		}
	}
	photo := p.Quizzes[3]
	if photo.Questions[0].Kind != "image" || !strings.HasPrefix(photo.Questions[0].Image, "/media/") {
		t.Fatal("photo mechanic missing")
	}
	request(t, a, "POST", "/api/quizzes/"+photo.ID+"/ready", nil)
	w = httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/quizzes/"+photo.ID+"/export", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "data:image/png;base64,") || !strings.Contains(w.Body.String(), in["source"].(string)) {
		t.Fatal("portable image/source missing", w.Code)
	}
	st, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	a.store = st
	w = httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("GET", uploaded["image"], nil))
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
		t.Fatal("media lost after restart")
	}
	if _, err = png.Decode(bytes.NewReader(w.Body.Bytes())); err != nil {
		t.Fatal(err)
	}
}
func TestOwnCreationValidationAndCuratedEvent(t *testing.T) {
	a, _ := setup(t)
	for _, category := range []string{"film", "people", "other"} {
		in := ownInput()
		in["category"] = category
		p := request(t, a, "POST", "/api/packs/custom", in)
		if p["topic"].(map[string]any)["category"] != category {
			t.Fatal("category ignored")
		}
	}
	for _, mutation := range []func(map[string]any){func(in map[string]any) { in["source"] = "javascript:alert(1)" }, func(in map[string]any) { in["image"] = "/media/../../etc/passwd" }, func(in map[string]any) { in["questions"] = []any{} }, func(in map[string]any) { in["category"] = "made-up" }} {
		in := ownInput()
		mutation(in)
		b, _ := json.Marshal(in)
		w := httptest.NewRecorder()
		a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/packs/custom", bytes.NewReader(b)))
		if w.Code != 400 {
			t.Fatal("invalid author input accepted", w.Code)
		}
	}
	w := httptest.NewRecorder()
	a.routes().ServeHTTP(w, httptest.NewRequest("POST", "/api/media", strings.NewReader("<svg onload='alert(1)'></svg>")))
	if w.Code != 400 {
		t.Fatal("non-raster upload accepted")
	}
	topics := curateTopics([]Topic{{Title: "2009 Fort Hood shooting"}, {ID: "own", Title: "Мой источник", Pinned: true}})
	if len(topics) != 2 || topics[1].ID != "Q43653" {
		t.Fatal("event not replaced", topics)
	}
	merged := mergeTopics(topics, seedTopics())
	found := false
	for _, topic := range merged {
		if excludedTopic(topic) {
			t.Fatal("blocked topic returned")
		}
		if topic.ID == "own" {
			found = true
		}
	}
	if !found {
		t.Fatal("refresh removed imported topic")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestArticleImportBoundariesAndPopularity(t *testing.T) {
	for _, url := range []string{"http://127.0.0.1/admin", "https://en.wikipedia.org.evil.test/wiki/Movie", "https://evil.test/wiki/Movie", "https://en.wikipedia.org/wiki/Special:Random", "https://user@en.wikipedia.org/wiki/Movie"} {
		if _, _, err := wikipediaArticle(url); err == nil {
			t.Fatal("invalid article URL accepted", url)
		}
	}
	if _, title, err := wikipediaArticle("https://en.wikipedia.org/wiki/Star_Trek:_The_Motion_Picture"); err != nil || title == "" {
		t.Fatal("valid colon in movie title rejected")
	}
	a, path := setup(t)
	a.sources.Client = &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		var body string
		if r.URL.Host == "en.wikipedia.org" {
			body = `{"title":"My Movie","description":"film","extract":"Real source text","wikibase_item":"Q999999","thumbnail":{"source":"https://upload.wikimedia.org/picture.jpg"},"content_urls":{"desktop":{"page":"https://en.wikipedia.org/wiki/My_Movie"}}}`
		} else if r.URL.Host == "wikimedia.org" {
			body = `{"items":[{"views":123}]}`
		} else {
			t.Fatal("unexpected destination", r.URL)
			return nil, nil
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}, nil
	})}
	out := request(t, a, "POST", "/api/topics/import", map[string]string{"url": "https://en.wikipedia.org/wiki/My_Movie", "category": "film"})
	if out["views"] != float64(123) || out["viewsKnown"] != true || out["pinned"] != true || out["category"] != "film" {
		t.Fatal(out)
	}
	request(t, a, "POST", "/api/topics/snapshot", nil)
	st, err := newStore(path)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, topic := range st.state.Topics {
		if topic.ID == "Q999999" {
			found = true
		}
	}
	if !found {
		t.Fatal("article lost after refresh/restart")
	}
}

func TestImportedRussianImageSource(t *testing.T) {
	var summary Summary
	summary.OriginalImage.Source = "https://upload.wikimedia.org/wikipedia/ru/1/11/Poster.jpg"
	if got := imagePage(summary); got != "https://ru.wikipedia.org/wiki/File:Poster.jpg" {
		t.Fatal(got)
	}
}
