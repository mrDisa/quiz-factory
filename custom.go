package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var mediaName = regexp.MustCompile(`^[a-f0-9]{64}\.(png|jpg)$`)

func validSource(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil && len(raw) <= 2000
}
func (a *App) mediaFile(name string) (string, error) {
	if !mediaName.MatchString(name) {
		return "", errors.New("изображение не найдено")
	}
	return filepath.Join(filepath.Dir(a.store.path), "media", name), nil
}
func (a *App) customRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/media", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 3<<20)
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			fail(w, 400, "media", errors.New("изображение должно быть не больше 3 МБ"))
			return
		}
		config, format, err := image.DecodeConfig(bytes.NewReader(raw))
		if err != nil || (format != "png" && format != "jpeg") || config.Width < 1 || config.Height < 1 || config.Width > 6000 || config.Height > 6000 || config.Width*config.Height > 8000000 {
			fail(w, 400, "media", errors.New("выберите PNG или JPEG размером до 8 мегапикселей"))
			return
		}
		img, _, err := image.Decode(bytes.NewReader(raw))
		if err != nil {
			fail(w, 400, "media", err)
			return
		}
		var output bytes.Buffer
		extension := ".png"
		if format == "jpeg" {
			extension = ".jpg"
			err = jpeg.Encode(&output, img, &jpeg.Options{Quality: 88})
		} else {
			err = png.Encode(&output, img)
		}
		if err != nil {
			fail(w, 400, "media", err)
			return
		}
		sum := sha256.Sum256(output.Bytes())
		name := hex.EncodeToString(sum[:]) + extension
		path, _ := a.mediaFile(name)
		if err = os.MkdirAll(filepath.Dir(path), 0700); err == nil {
			var f *os.File
			f, err = os.CreateTemp(filepath.Dir(path), ".upload-*")
			if err == nil {
				defer os.Remove(f.Name())
				err = f.Chmod(0600)
				if err == nil {
					_, err = f.Write(output.Bytes())
				}
				if err == nil {
					err = f.Sync()
				}
				closeErr := f.Close()
				if err == nil {
					err = closeErr
				}
				if err == nil {
					err = os.Rename(f.Name(), path)
				}
			}
		}
		if err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 201, map[string]string{"image": "/media/" + name})
	})
	mux.HandleFunc("GET /media/{name}", func(w http.ResponseWriter, r *http.Request) {
		path, err := a.mediaFile(r.PathValue("name"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if strings.HasSuffix(path, ".jpg") {
			w.Header().Set("Content-Type", "image/jpeg")
		} else {
			w.Header().Set("Content-Type", "image/png")
		}
		http.ServeFile(w, r, path)
	})
	mux.HandleFunc("POST /api/topics/import", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			URL      string `json:"url"`
			Category string `json:"category"`
		}
		if err := decode(w, r, &in); err != nil {
			fail(w, 400, "sources", err)
			return
		}
		if !validCategory(in.Category) {
			fail(w, 400, "sources", errors.New("выберите категорию темы"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		topic, err := a.sources.articleTopic(ctx, in.URL, in.Category)
		if err != nil {
			fail(w, 400, "sources", err)
			return
		}
		err = a.store.transaction(func(st *State) error {
			found := false
			for i, t := range st.Topics {
				if t.ID == topic.ID {
					st.Topics[i] = topic
					found = true
					break
				}
			}
			if !found {
				st.Topics = append(st.Topics, topic)
			}
			return nil
		})
		if err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 201, topic)
	})
	mux.HandleFunc("POST /api/packs/custom", func(w http.ResponseWriter, r *http.Request) {
		var in customPackInput
		r.Body = http.MaxBytesReader(w, r.Body, 128<<10)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&in); err != nil {
			fail(w, 400, "creation", err)
			return
		}
		pack, err := a.createCustomPack(in)
		if err != nil {
			fail(w, 400, "creation", err)
			return
		}
		if err = a.store.transaction(func(st *State) error { st.Packs = append(st.Packs, pack); return nil }); err != nil {
			fail(w, 500, "save", err)
			return
		}
		respond(w, 201, pack)
	})
}
func validCategory(c string) bool { return c == "people" || c == "film" || c == "other" }
func wikipediaArticle(raw string) (string, string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || (u.Hostname() != "en.wikipedia.org" && u.Hostname() != "ru.wikipedia.org") || !strings.HasPrefix(u.Path, "/wiki/") {
		return "", "", errors.New("вставьте ссылку на статью ru.wikipedia.org/wiki/… или en.wikipedia.org/wiki/…")
	}
	title := strings.TrimPrefix(u.Path, "/wiki/")
	reserved := false
	for _, prefix := range []string{"special:", "category:", "file:", "template:", "служебная:", "категория:", "файл:", "шаблон:"} {
		if strings.HasPrefix(strings.ToLower(title), prefix) {
			reserved = true
		}
	}
	if title == "" || reserved || strings.Contains(title, "/") || len(title) > 500 {
		return "", "", errors.New("нужна статья, а не служебная страница Wikipedia")
	}
	return u.Hostname(), title, nil
}
func (s Sources) articleTopic(ctx context.Context, raw, category string) (Topic, error) {
	host, title, err := wikipediaArticle(raw)
	if err != nil {
		return Topic{}, err
	}
	var summary Summary
	if err = s.get(ctx, "https://"+host+"/api/rest_v1/page/summary/"+url.PathEscape(title), &summary); err != nil {
		return Topic{}, err
	}
	if summary.ID == "" || summary.Extract == "" {
		return Topic{}, errors.New("у статьи нет подходящих материалов; выберите другую статью")
	}
	topic := asTopic(summary, 0, 0, time.Now().UTC().AddDate(0, 0, -2).Format("2006-01-02"), "article")
	topic.Category = category
	topic.Pinned = true
	if topic.Image == "" {
		return Topic{}, errors.New("у статьи нет изображения; используйте свои вопросы с загрузкой обложки")
	}
	var views struct {
		Items []struct {
			Views int `json:"views"`
		} `json:"items"`
	}
	day := strings.ReplaceAll(topic.Date, "-", "") + "00"
	if err = s.get(ctx, "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"+host+"/all-access/user/"+url.PathEscape(title)+"/daily/"+day+"/"+day, &views); err == nil && len(views.Items) > 0 {
		topic.Views = views.Items[0].Views
		topic.ViewsKnown = true
	}
	return topic, nil
}

type customPackInput struct {
	Title     string `json:"title"`
	Category  string `json:"category"`
	Source    string `json:"source"`
	Image     string `json:"image"`
	Questions []struct {
		Prompt  string   `json:"prompt"`
		Options []string `json:"options"`
		Correct int      `json:"correct"`
	} `json:"questions"`
}

func (a *App) createCustomPack(in customPackInput) (Pack, error) {
	in.Title = strings.TrimSpace(in.Title)
	if utf8.RuneCountInString(in.Title) < 2 || utf8.RuneCountInString(in.Title) > 100 || !validCategory(in.Category) {
		return Pack{}, errors.New("укажите название до 100 символов и категорию")
	}
	if !validSource(in.Source) {
		return Pack{}, errors.New("укажите ссылку http/https на исходный материал")
	}
	if len(in.Questions) < 4 || len(in.Questions) > 12 {
		return Pack{}, errors.New("добавьте от 4 до 12 вопросов")
	}
	if in.Image != "" {
		name := strings.TrimPrefix(in.Image, "/media/")
		path, err := a.mediaFile(name)
		if !strings.HasPrefix(in.Image, "/media/") || err != nil {
			return Pack{}, errors.New("загрузите изображение через форму")
		}
		if _, err = os.Stat(path); err != nil {
			return Pack{}, errors.New("загруженное изображение не найдено")
		}
	}
	t := Topic{ID: newID("custom-"), Title: in.Title, Category: in.Category, Description: map[string]string{"people": "Человек · свой материал", "film": "Фильм · свой материал", "other": "Событие · свой материал"}[in.Category], URL: in.Source, Image: in.Image, ImageSource: in.Image, Mode: "custom", Date: time.Now().UTC().Format("2006-01-02")}
	bank := []Question{}
	extract := []string{}
	seen := map[string]bool{}
	for i, input := range in.Questions {
		q := Question{ID: fmt.Sprintf("own-%d", i+1), Prompt: strings.TrimSpace(input.Prompt), Options: append([]string{}, input.Options...), Correct: input.Correct, Kind: "choice", Difficulty: i%3 + 1}
		for j := range q.Options {
			q.Options[j] = strings.TrimSpace(q.Options[j])
		}
		if utf8.RuneCountInString(q.Prompt) > 300 {
			return Pack{}, fmt.Errorf("вопрос %d: сократите формулировку до 300 символов", i+1)
		}
		if err := validateQuestion(q); err != nil {
			return Pack{}, fmt.Errorf("вопрос %d: %w", i+1, err)
		}
		if seen[strings.ToLower(q.Prompt)] {
			return Pack{}, errors.New("формулировки вопросов должны различаться")
		}
		seen[strings.ToLower(q.Prompt)] = true
		q.Evidence = Evidence{URL: in.Source, Property: "Ответ автора", Value: q.Options[q.Correct], Claim: q.ID, Retrieved: now()}
		bank = append(bank, q)
		extract = append(extract, q.Prompt+"\nОтвет: "+q.Options[q.Correct])
	}
	t.Extract = strings.Join(extract, "\n\n")
	titles := []string{"Первое знакомство", "Связи и детали", "Верю · не верю", "По фотографии", "Финальный микс"}
	if t.Image == "" {
		titles[3] = "Блиц"
	}
	p := Pack{ID: newID("p"), Topic: t, Created: now(), Quizzes: []Quiz{}}
	for n, title := range titles {
		raw, _ := json.Marshal(bank)
		var questions []Question
		_ = json.Unmarshal(raw, &questions)
		for i := range questions {
			q := &questions[i]
			if n == 2 || (n == 4 && i%2 == 0) {
				valid := (i+n)%3 != 0
				candidate := q.Options[q.Correct]
				if !valid {
					candidate = q.Options[(q.Correct+1)%len(q.Options)]
				}
				q.Prompt = "Предложенный ответ верен? " + q.Prompt + " Ответ: «" + candidate + "»."
				q.Kind = "boolean"
				q.Options = []string{"Верно", "Неверно"}
				q.Correct = 0
				if !valid {
					q.Correct = 1
				}
				// Leave room for the generated prefix within the same editor limit.
				if utf8.RuneCountInString(q.Prompt) > 600 {
					return Pack{}, fmt.Errorf("вопрос %d слишком длинный для формата «Верю · не верю»; сократите до 300 символов", i+1)
				}
			}
			if n == 3 && i == 0 && t.Image != "" {
				q.Kind = "image"
				q.Image = t.Image
				q.ImageSource = t.ImageSource
			}
			shuffle(q, stableSeed(p.ID+title+q.ID))
		}
		if n == 1 {
			for i, j := 0, len(questions)-1; i < j; i, j = i+1, j-1 {
				questions[i], questions[j] = questions[j], questions[i]
			}
		}
		p.Quizzes = append(p.Quizzes, Quiz{ID: newID(fmt.Sprintf("q%d-", n)), Title: title, Subtitle: []string{"Вопросы автора", "Детали и связи", "Проверка предложенных ответов", map[bool]string{true: "Раунд с изображением", false: "Короткий раунд"}[t.Image != ""], "Смешанные механики"}[n], Status: "draft", Version: 1, Questions: questions})
	}
	return p, nil
}
