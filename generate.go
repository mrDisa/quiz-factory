package main

import (
	"context"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"math/rand"
	"sort"
	"strconv"
	"strings"
)

type Property struct {
	ID, Label, Prompt string
	Difficulty        int
	Distractors       []option
}
type option struct{ ID, Label string }

var properties = []Property{
	{"P31", "Тип объекта", "Какой тип объекта указан в Wikidata?", 1, []option{{"Q11424", "фильм"}, {"Q515", "город"}, {"Q571", "книга"}, {"Q5", "человек"}}},
	{"P27", "Гражданство", "Какая страна указана в поле «Гражданство»?", 1, []option{{"Q142", "Франция"}, {"Q183", "Германия"}, {"Q17", "Япония"}, {"Q16", "Канада"}, {"Q38", "Италия"}}},
	{"P19", "Место рождения", "Какое место рождения указано в Wikidata?", 2, []option{{"Q90", "Париж"}, {"Q1490", "Токио"}, {"Q64", "Берлин"}, {"Q220", "Рим"}, {"Q60", "Нью-Йорк"}}},
	{"P106", "Род занятий", "Какой род занятий указан в Wikidata?", 2, []option{{"Q169470", "физик"}, {"Q593644", "химик"}, {"Q11631", "космонавт"}, {"Q49757", "поэт"}, {"Q2066131", "спортсмен"}}},
	{"P69", "Образование", "Какое учебное заведение указано в поле «Образование»?", 3, []option{{"Q49115", "Массачусетский технологический институт"}, {"Q13371", "Гарвардский университет"}, {"Q41506", "Стэнфордский университет"}, {"Q34433", "Оксфордский университет"}}},
	{"P166", "Награда", "Какая награда указана в Wikidata?", 3, []option{{"Q38104", "Нобелевская премия по физике"}, {"Q28835", "Медаль Филдса"}, {"Q80061", "Премия Тьюринга"}, {"Q37922", "Нобелевская премия по литературе"}}},
	{"P57", "Режиссёр", "Кто указан как режиссёр?", 2, []option{{"Q25191", "Кристофер Нолан"}, {"Q8877", "Стивен Спилберг"}, {"Q55400", "Хаяо Миядзаки"}, {"Q41148", "Мартин Скорсезе"}}},
	{"P50", "Автор", "Кто указан как автор?", 2, []option{{"Q34660", "Дж. К. Роулинг"}, {"Q692", "Уильям Шекспир"}, {"Q482", "Хорхе Луис Борхес"}, {"Q5879", "Иоганн Вольфганг Гёте"}}},
	{"P495", "Страна происхождения", "Какая страна происхождения указана?", 1, []option{{"Q142", "Франция"}, {"Q183", "Германия"}, {"Q17", "Япония"}, {"Q16", "Канада"}, {"Q38", "Италия"}}},
	{"P136", "Жанр", "Какой жанр указан в Wikidata?", 2, []option{{"Q157443", "комедия"}, {"Q471839", "научная фантастика"}, {"Q130232", "драма"}, {"Q200092", "фильм ужасов"}, {"Q93204", "документальный фильм"}}},
	{"P364", "Язык оригинала", "Какой язык оригинала указан в Wikidata?", 2, []option{{"Q1860", "английский"}, {"Q150", "французский"}, {"Q188", "немецкий"}, {"Q7737", "русский"}, {"Q5287", "японский"}}},
	{"P86", "Композитор", "Кто указан как композитор?", 3, []option{{"Q76364", "Ханс Циммер"}, {"Q131285", "Джон Уильямс"}, {"Q229219", "Дэнни Эльфман"}, {"Q38337", "Эннио Морриконе"}}},
}

func shuffle(q *Question, seed int64) {
	r := rand.New(rand.NewSource(seed))
	correct := q.Options[q.Correct]
	r.Shuffle(len(q.Options), func(i, j int) { q.Options[i], q.Options[j] = q.Options[j], q.Options[i] })
	for i, o := range q.Options {
		if o == correct {
			q.Correct = i
		}
	}
}
func stableSeed(s string) int64 {
	h := fnv.New64a()
	_, _ = h.Write([]byte(s))
	return int64(h.Sum64())
}
func (src Sources) generate(ctx context.Context, t Topic, others []Topic) (Pack, error) {
	entity, err := src.entity(ctx, t.ID, t.Mode)
	if err != nil {
		return Pack{}, fmt.Errorf("этап загрузки фактов: %w", err)
	}
	bank := []Question{}
	retrieved := now()
	if t.Mode == "snapshot" {
		retrieved = "2026-12-08 (сохранённый срез)"
	}
	for _, p := range properties {
		claims := entity.Claims[p.ID]
		ids := map[string]bool{}
		var chosen string
		var claimID string
		for _, c := range claims {
			if c.Rank == "deprecated" {
				continue
			}
			var v struct {
				ID string `json:"id"`
			}
			if json.Unmarshal(c.MainSnak.DataValue.Value, &v) == nil && v.ID != "" {
				ids[v.ID] = true
				if chosen == "" {
					chosen = v.ID
					claimID = c.ID
				}
			}
		}
		if chosen == "" {
			continue
		}
		label, err := src.label(ctx, chosen, t.Mode)
		if err != nil {
			return Pack{}, fmt.Errorf("этап подписей фактов: %w", err)
		}
		opts := []string{label}
		for _, d := range p.Distractors {
			if !ids[d.ID] && d.Label != label && len(opts) < 4 {
				opts = append(opts, d.Label)
			}
		}
		if len(opts) < 4 {
			continue
		}
		q := Question{ID: p.ID, Prompt: p.Prompt, Options: opts, Correct: 0, Kind: "choice", Difficulty: p.Difficulty, Evidence: Evidence{URL: "https://www.wikidata.org/wiki/" + t.ID + "#" + p.ID, Property: p.Label, Value: label, Claim: claimID, Retrieved: retrieved}}
		bank = append(bank, q)
	}
	for _, p := range []struct{ ID, Label string }{{"P569", "рождения"}, {"P571", "основания"}} {
		for _, c := range entity.Claims[p.ID] {
			if c.Rank == "deprecated" {
				continue
			}
			var v struct {
				Time      string `json:"time"`
				Precision int    `json:"precision"`
			}
			_ = json.Unmarshal(c.MainSnak.DataValue.Value, &v)
			if v.Precision < 9 || len(v.Time) < 5 || v.Time[0] != '+' {
				continue
			}
			year, err := strconv.Atoi(strings.Split(v.Time[1:], "-")[0])
			if err != nil {
				continue
			}
			q := Question{ID: p.ID, Prompt: "Какой год " + p.Label + " указан в Wikidata?", Options: []string{strconv.Itoa(year), strconv.Itoa(year - 7), strconv.Itoa(year + 4), strconv.Itoa(year + 11)}, Correct: 0, Kind: "choice", Difficulty: 2, Evidence: Evidence{URL: "https://www.wikidata.org/wiki/" + t.ID + "#" + p.ID, Property: "Дата " + p.Label, Value: strconv.Itoa(year), Claim: c.ID, Retrieved: retrieved}}
			bank = append(bank, q)
			break
		}
	}
	if len(bank) < 4 {
		return Pack{}, fmt.Errorf("этап генерации: найдено только %d поддерживаемых факта; нужно минимум 4. Выберите другую тему", len(bank))
	}
	imageOptions := []string{t.Title}
	for _, o := range others {
		if o.ID != t.ID && len(imageOptions) < 4 {
			imageOptions = append(imageOptions, o.Title)
		}
	}
	if t.Image == "" || len(imageOptions) < 3 {
		return Pack{}, fmt.Errorf("этап медиа: нет изображения или тем для вариантов; обновите источники")
	}
	imageQ := Question{ID: "image", Prompt: "К какой теме относится это изображение?", Options: imageOptions, Correct: 0, Kind: "image", Difficulty: 1, Image: t.Image, ImageSource: t.ImageSource, Evidence: Evidence{URL: t.URL, Property: "Изображение статьи", Value: t.Title, Retrieved: retrieved}}
	titles := []string{"Первое знакомство", "Связи и детали", "Верю · не верю", "Визуальная память", "Финальный микс"}
	subtitles := []string{"Опорные факты и первые открытия", "Имена, места и связи", "Проверяем утверждения по источнику", "Изображение и факты за ним", "Смешанный раунд с адаптацией"}
	pack := Pack{ID: newID("p"), Topic: t, Created: now(), Quizzes: []Quiz{}}
	for n, title := range titles {
		quiz := Quiz{ID: newID(fmt.Sprintf("q%d-", n)), Title: title, Subtitle: subtitles[n], Status: "draft", Version: 1, Questions: []Question{}}
		if n == 3 {
			q := imageQ
			shuffle(&q, stableSeed(t.ID+title))
			quiz.Questions = append(quiz.Questions, q)
		}
		// Each editorial angle gets a different subset, not merely shuffled options.
		pool := append([]Question{}, bank...)
		sort.SliceStable(pool, func(i, j int) bool {
			if n == 0 {
				return pool[i].Difficulty < pool[j].Difficulty
			}
			if n == 1 {
				return pool[i].Difficulty > pool[j].Difficulty
			}
			return stableSeed(title+pool[i].ID) < stableSeed(title+pool[j].ID)
		})
		limit := 5
		if n == 2 || n == 4 {
			limit = 6
		}
		if n == 3 {
			limit = 4
		}
		if len(pool) < limit {
			limit = len(pool)
		}
		for k, b := range pool[:limit] {
			q := b
			q.Options = append([]string{}, b.Options...)
			if n == 2 || (n == 4 && k%2 == 0) {
				valid := (k+n)%3 != 0
				value := q.Options[0]
				q.Correct = 0
				if !valid {
					value = q.Options[1]
					q.Correct = 1
				}
				q.Kind = "boolean"
				q.Prompt = fmt.Sprintf("Верно ли: в поле «%s» указано «%s»?", q.Evidence.Property, value)
				q.Options = []string{"Верно", "Неверно"}
			}
			shuffle(&q, stableSeed(t.ID+title+q.ID))
			quiz.Questions = append(quiz.Questions, q)
		}
		// Banks may share facts, but subsets and mechanics differ. Facts stay unchanged.
		pack.Quizzes = append(pack.Quizzes, quiz)
	}
	return pack, nil
}
