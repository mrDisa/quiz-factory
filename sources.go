package main

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

//go:embed data/*.json
var fixtures embed.FS

type Summary struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Extract     string `json:"extract"`
	ID          string `json:"wikibase_item"`
	Thumbnail   struct {
		Source string `json:"source"`
	} `json:"thumbnail"`
	OriginalImage struct {
		Source string `json:"source"`
	} `json:"originalimage"`
	ContentURLs struct {
		Desktop struct {
			Page string `json:"page"`
		} `json:"desktop"`
	} `json:"content_urls"`
}
type TopResponse struct {
	Items []struct {
		Year     string `json:"year"`
		Month    string `json:"month"`
		Day      string `json:"day"`
		Articles []struct {
			Article string `json:"article"`
			Views   int    `json:"views"`
			Rank    int    `json:"rank"`
		} `json:"articles"`
	} `json:"items"`
}
type Claim struct {
	ID       string `json:"id"`
	Rank     string `json:"rank"`
	MainSnak struct {
		DataValue struct {
			Value json.RawMessage `json:"value"`
		} `json:"datavalue"`
	} `json:"mainsnak"`
}
type Entity struct {
	Labels map[string]struct {
		Value string `json:"value"`
	} `json:"labels"`
	Claims map[string][]Claim `json:"claims"`
}
type EntityResponse struct {
	Entities map[string]Entity `json:"entities"`
}
type Sources struct{ Client *http.Client }

func (s Sources) get(ctx context.Context, u string, out any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "QuizFoundry/1.0 (educational prototype; github.com/mrDisa)")
	r, err := s.Client.Do(req)
	if err != nil {
		return fmt.Errorf("источник недоступен: %w", err)
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return fmt.Errorf("источник вернул HTTP %d", r.StatusCode)
	}
	if err = json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(out); err != nil {
		return fmt.Errorf("не удалось прочитать источник: %w", err)
	}
	return nil
}
func readFixture(name string, out any) error {
	b, err := fixtures.ReadFile("data/" + name)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, out)
}
func imagePage(s Summary) string {
	u, err := url.Parse(s.OriginalImage.Source)
	if err != nil {
		return s.ContentURLs.Desktop.Page
	}
	parts := strings.Split(u.Path, "/")
	if len(parts) < 2 {
		return s.ContentURLs.Desktop.Page
	}
	filename := parts[len(parts)-1]
	if strings.Contains(u.Path, "/thumb/") && len(parts) > 2 {
		filename = parts[len(parts)-2]
	}
	host := "commons.wikimedia.org"
	if strings.Contains(u.Path, "/wikipedia/en/") {
		host = "en.wikipedia.org"
	} else if strings.Contains(u.Path, "/wikipedia/ru/") {
		host = "ru.wikipedia.org"
	}
	return "https://" + host + "/wiki/File:" + filename
}

func asTopic(s Summary, views, rank int, date, mode string) Topic {
	return Topic{ID: s.ID, Title: s.Title, Description: s.Description, Extract: s.Extract, URL: s.ContentURLs.Desktop.Page, Image: s.Thumbnail.Source, ImageSource: imagePage(s), Views: views, Rank: rank, Date: date, Mode: mode}
}
func seedTopics() []Topic {
	var summaries []Summary
	var top TopResponse
	_ = readFixture("summaries.json", &summaries)
	_ = readFixture("top.json", &top)
	out := []Topic{}
	for _, s := range summaries {
		for _, a := range top.Items[0].Articles {
			if a.Article == strings.ReplaceAll(s.Title, " ", "_") {
				t := asTopic(s, a.Views, a.Rank, "2026-12-06", "snapshot")
				t.Image = "/portrait-" + s.ID + ".jpg"
				if s.ID == "Q123351" {
					t.Image = "/portrait-" + s.ID + ".png"
				}
				out = append(out, t)
				break
			}
		}
	}
	return out
}
func (s Sources) liveTopics(ctx context.Context, date string) ([]Topic, error) {
	d, err := time.Parse("2006-01-02", date)
	if err != nil {
		return nil, fmt.Errorf("дата должна иметь формат ГГГГ-ММ-ДД")
	}
	if d.After(time.Now().UTC().AddDate(0, 0, -1)) {
		return nil, fmt.Errorf("выберите завершённый день; статистика запаздывает на 1–2 дня")
	}
	var top TopResponse
	if err = s.get(ctx, "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/"+d.Format("2006/01/02"), &top); err != nil {
		return nil, err
	}
	if len(top.Items) == 0 {
		return nil, fmt.Errorf("статистика за этот день ещё не опубликована")
	}
	out := []Topic{}
	// Limit remote work and skip utility pages, lists and disambiguation pages.
	for _, a := range top.Items[0].Articles {
		if len(out) >= 8 {
			break
		}
		if a.Rank > 35 {
			break
		}
		if strings.Contains(a.Article, ":") || strings.HasPrefix(a.Article, "List_") || a.Article == "Main_Page" || strings.HasPrefix(a.Article, "Deaths_in_") || strings.HasPrefix(a.Article, ".") {
			continue
		}
		var summary Summary
		err = s.get(ctx, "https://en.wikipedia.org/api/rest_v1/page/summary/"+url.PathEscape(a.Article), &summary)
		if err != nil {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			continue
		}
		if summary.ID == "" || summary.Thumbnail.Source == "" || summary.Extract == "" {
			continue
		}
		out = append(out, asTopic(summary, a.Views, a.Rank, date, "live"))
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("не удалось загрузить материалы тем; повторите обновление")
	}
	return curateTopics(out), nil
}
func (s Sources) entity(ctx context.Context, id, mode string) (Entity, error) {
	var r EntityResponse
	var err error
	if mode == "snapshot" {
		err = readFixture(id+".json", &r)
	} else {
		err = s.get(ctx, "https://www.wikidata.org/wiki/Special:EntityData/"+id+".json", &r)
	}
	if err != nil {
		return Entity{}, err
	}
	e, ok := r.Entities[id]
	if !ok {
		return Entity{}, fmt.Errorf("Wikidata: сущность %s отсутствует", id)
	}
	return e, nil
}
func (s Sources) label(ctx context.Context, id, mode string) (string, error) {
	if mode == "snapshot" {
		var labels map[string]string
		if err := readFixture("labels.json", &labels); err != nil {
			return "", err
		}
		l, ok := labels[id]
		if !ok {
			return "", fmt.Errorf("нет сохранённой подписи %s", id)
		}
		return l, nil
	}
	e, err := s.entity(ctx, id, "live")
	if err != nil {
		return "", err
	}
	if l, ok := e.Labels["ru"]; ok {
		return l.Value, nil
	}
	if l, ok := e.Labels["en"]; ok {
		return l.Value, nil
	}
	return "", fmt.Errorf("нет подписи %s", id)
}
