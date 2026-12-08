# Код, созданный с AI

Дополнение к AI_HISTORY.md: реальные вызовы создания и правок файлов, в порядке выполнения. Служебные результаты и внутренние рассуждения не включены. Пути к рабочей папке заменены.


## 1. Создание или правка файлов

````sh
mkdir -p quiz-factory/{web,data,docs/screenshots,scripts}
python3 - <<'PY'
import json,urllib.request,pathlib,concurrent.futures,datetime
root=pathlib.Path('quiz-factory/data')
def get(url):
 req=urllib.request.Request(url,headers={'User-Agent':'QuizFoundry/0.1 educational-prototype'})
 with urllib.request.urlopen(req,timeout=30) as r: return json.load(r)
top=json.load(open('/tmp/quiz-top.json'))
(root/'top.json').write_text(json.dumps(top,ensure_ascii=False,indent=2))
names=['Amanda_Seyfried','Michael_Caine','Ansel_Adams']
def fetch(name):
 s=get('https://en.wikipedia.org/api/rest_v1/page/summary/'+name)
 e=get('https://www.wikidata.org/wiki/Special:EntityData/'+s['wikibase_item']+'.json')
 (root/(s['wikibase_item']+'.json')).write_text(json.dumps(e,ensure_ascii=False,indent=2))
 return s
ss=list(concurrent.futures.ThreadPoolExecutor(max_workers=3).map(fetch,names))
(root/'summaries.json').write_text(json.dumps(ss,ensure_ascii=False,indent=2))
ids=set()
props=['P31','P27','P19','P106','P57','P136','P364','P495','P50','P175','P86','P69','P166']
for s in ss:
 e=json.loads((root/(s['wikibase_item']+'.json')).read_text())['entities'][s['wikibase_item']]
 for p in props:
  for c in e.get('claims',{}).get(p,[]):
   v=c.get('mainsnak',{}).get('datavalue',{}).get('value',{})
   if isinstance(v,dict) and 'id' in v and c.get('rank')!='deprecated': ids.add(v['id'])
print('labels to load',len(ids))
labels={}
def label(q):
 e=get('https://www.wikidata.org/wiki/Special:EntityData/'+q+'.json')['entities'][q]
 return q,e.get('labels',{}).get('ru',e.get('labels',{}).get('en',{'value':q}))['value']
for q,l in concurrent.futures.ThreadPoolExecutor(max_workers=6).map(label,ids): labels[q]=l
(root/'labels.json').write_text(json.dumps(labels,ensure_ascii=False,indent=2))
print('saved',[(s['title'],s['wikibase_item']) for s in ss])
PY
````


## 2. Создание или правка файлов

````sh
cat > quiz-factory/scripts/capture_sources.py <<'PY'
"""Refresh the checked-in, explicitly dated Wikimedia fixtures (TLS verified by curl)."""
import json, subprocess, pathlib, concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[1]/'data'
def get(url):
 return json.loads(subprocess.check_output(['curl','--fail','-sSL','--max-time','30','-A','QuizFoundry/0.1 educational-prototype',url]))
def fetch(name):
 s=get('https://en.wikipedia.org/api/rest_v1/page/summary/'+name)
 e=get('https://www.wikidata.org/wiki/Special:EntityData/'+s['wikibase_item']+'.json')
 (ROOT/(s['wikibase_item']+'.json')).write_text(json.dumps(e,ensure_ascii=False,indent=2))
 return s
if __name__=='__main__':
 top=get('https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/2026/12/06')
 (ROOT/'top.json').write_text(json.dumps(top,ensure_ascii=False,indent=2))
 ss=list(concurrent.futures.ThreadPoolExecutor(max_workers=3).map(fetch,['Amanda_Seyfried','Michael_Caine','Ansel_Adams']))
 (ROOT/'summaries.json').write_text(json.dumps(ss,ensure_ascii=False,indent=2))
 props=['P31','P27','P19','P106','P57','P136','P364','P495','P50','P175','P86','P69','P166']
 ids=set()
 for s in ss:
  e=json.loads((ROOT/(s['wikibase_item']+'.json')).read_text())['entities'][s['wikibase_item']]
  for p in props:
   for c in e.get('claims',{}).get(p,[]):
    v=c.get('mainsnak',{}).get('datavalue',{}).get('value',{})
    if isinstance(v,dict) and 'id' in v and c.get('rank')!='deprecated':
     ids.add(v['id']); break
 def label(q):
  e=get('https://www.wikidata.org/wiki/Special:EntityData/'+q+'.json')['entities'][q]
  return q,e.get('labels',{}).get('ru',e.get('labels',{}).get('en',{'value':q}))['value']
 labels=dict(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(label,ids))
 (ROOT/'labels.json').write_text(json.dumps(labels,ensure_ascii=False,indent=2))
 print('Saved',len(ss),'summaries and',len(labels),'labels')
PY
python3 quiz-factory/scripts/capture_sources.py
````


## 3. Создание или правка файлов

````sh
cat > quiz-factory/go.mod <<'EOF'
module quizfactory

go 1.23
EOF
cat > quiz-factory/model.go <<'EOF'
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
)

type Topic struct {
 ID string `json:"id"`
 Title string `json:"title"`
 Description string `json:"description"`
 Extract string `json:"extract"`
 URL string `json:"url"`
 Image string `json:"image"`
 ImageSource string `json:"imageSource"`
 Views int `json:"views"`
 Rank int `json:"rank"`
 Date string `json:"date"`
 Mode string `json:"mode"`
}
type Evidence struct {
 URL string `json:"url"`
 Property string `json:"property"`
 Value string `json:"value"`
 Claim string `json:"claim"`
 Retrieved string `json:"retrieved"`
}
type Question struct {
 ID string `json:"id"`
 Prompt string `json:"prompt"`
 Options []string `json:"options"`
 Correct int `json:"correct"`
 Kind string `json:"kind"`
 Difficulty int `json:"difficulty"`
 Image string `json:"image,omitempty"`
 ImageSource string `json:"imageSource,omitempty"`
 Evidence Evidence `json:"evidence"`
 Edited bool `json:"edited"`
}
type Quiz struct {
 ID string `json:"id"`
 Title string `json:"title"`
 Subtitle string `json:"subtitle"`
 Status string `json:"status"`
 Version int `json:"version"`
 Questions []Question `json:"questions"`
}
type Pack struct {
 ID string `json:"id"`
 Topic Topic `json:"topic"`
 Created string `json:"created"`
 Quizzes []Quiz `json:"quizzes"`
}
type Adaptation struct {
 Ability float64 `json:"ability"`
 Count int `json:"count"`
 Events []Event `json:"events"`
}
type Event struct {
 Time string `json:"time"`
 QuizID string `json:"quizId"`
 QuestionID string `json:"questionId"`
 Correct bool `json:"correct"`
 Before float64 `json:"before"`
 After float64 `json:"after"`
 Target int `json:"target"`
}
type Answer struct {
 QuestionID string `json:"questionId"`
 Choice int `json:"choice"`
 Correct bool `json:"correct"`
}
type Session struct {
 ID string `json:"id"`
 QuizID string `json:"quizId"`
 Title string `json:"title"`
 Version int `json:"version"`
 Bank []Question `json:"bank"`
 Order []string `json:"order"`
 Answers []Answer `json:"answers"`
 Finished bool `json:"finished"`
}
type State struct {
 Topics []Topic `json:"topics"`
 Packs []Pack `json:"packs"`
 Sessions map[string]*Session `json:"sessions"`
 Adaptation Adaptation `json:"adaptation"`
}
type Store struct { mu sync.Mutex; path string; state State }
func now() string { return time.Now().UTC().Format(time.RFC3339) }
func newID(prefix string) string { return fmt.Sprintf("%s%x",prefix,time.Now().UnixNano()) }
func newStore(path string) (*Store,error) {
 s:=&Store{path:path,state:State{Topics:seedTopics(),Packs:[]Pack{},Sessions:map[string]*Session{},Adaptation:Adaptation{Ability:.6,Events:[]Event{}}}}
 b,err:=os.ReadFile(path)
 if err==nil {if err=json.Unmarshal(b,&s.state);err!=nil{return nil,fmt.Errorf("повреждено состояние %s: %w",path,err)}} else if !errors.Is(err,os.ErrNotExist){return nil,err}
 if s.state.Sessions==nil{s.state.Sessions=map[string]*Session{}}
 return s,nil
}
// A mutation is committed only if the complete new state reached disk.
func (s *Store) transaction(fn func(*State)error) error {
 s.mu.Lock();defer s.mu.Unlock()
 backup,_:=json.Marshal(s.state)
 if err:=fn(&s.state);err!=nil{_ = json.Unmarshal(backup,&s.state);return err}
 b,err:=json.MarshalIndent(s.state,"","  ")
 if err==nil{err=os.MkdirAll(filepath.Dir(s.path),0700)}
 var f *os.File
 if err==nil{f,err=os.CreateTemp(filepath.Dir(s.path),".state-*")}
 if err==nil{defer os.Remove(f.Name());if err=f.Chmod(0600);err==nil{_,err=f.Write(b)};if err==nil{err=f.Sync()};closeErr:=f.Close();if err==nil{err=closeErr};if err==nil{err=os.Rename(f.Name(),s.path)}}
 if err!=nil{_ = json.Unmarshal(backup,&s.state);return fmt.Errorf("не удалось сохранить: %w",err)}
 return nil
}
func target(a float64) int {if a<.45{return 1};if a>=.75{return 3};return 2}
func validateQuestion(q Question) error {
 if len(q.Prompt)<5 || len(q.Prompt)>600{return errors.New("вопрос должен содержать от 5 до 600 символов")}
 if len(q.Options)<2||len(q.Options)>4||q.Correct<0||q.Correct>=len(q.Options){return errors.New("проверьте варианты и правильный ответ")}
 seen:=map[string]bool{}
 for _,o:=range q.Options{if len(o)==0||len(o)>250||seen[o]{return errors.New("варианты должны быть непустыми, разными и короче 250 символов")};seen[o]=true}
 return nil
}
func findQuiz(st *State,id string)(*Quiz,error){for i:=range st.Packs{for j:=range st.Packs[i].Quizzes{q:=&st.Packs[i].Quizzes[j];if q.ID==id{return q,nil}}};return nil,errors.New("опросник не найден")}
func chooseNext(s *Session,a float64) string {
 used:=map[string]bool{};for _,id:=range s.Order{used[id]=true}
 candidates:=[]Question{};for _,q:=range s.Bank{if !used[q.ID]{candidates=append(candidates,q)}}
 sort.SliceStable(candidates,func(i,j int)bool{return math.Abs(float64(candidates[i].Difficulty-target(a)))<math.Abs(float64(candidates[j].Difficulty-target(a)))})
 if len(candidates)==0{return ""};return candidates[0].ID
}
EOF
````


## 4. Создание или правка файлов

````sh
cat > quiz-factory/sources.go <<'EOF'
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

type Summary struct {Title string `json:"title"`; Description string `json:"description"`; Extract string `json:"extract"`; ID string `json:"wikibase_item"`; Thumbnail struct{Source string `json:"source"`} `json:"thumbnail"`; OriginalImage struct{Source string `json:"source"`} `json:"originalimage"`; ContentURLs struct{Desktop struct{Page string `json:"page"`} `json:"desktop"`} `json:"content_urls"`}
type TopResponse struct{Items []struct{Year string `json:"year"`;Month string `json:"month"`;Day string `json:"day"`;Articles []struct{Article string `json:"article"`;Views int `json:"views"`;Rank int `json:"rank"`} `json:"articles"`} `json:"items"`}
type Claim struct{ID string `json:"id"`;Rank string `json:"rank"`;MainSnak struct{DataValue struct{Value json.RawMessage `json:"value"`} `json:"datavalue"`} `json:"mainsnak"`}
type Entity struct{Labels map[string]struct{Value string `json:"value"`} `json:"labels"`;Claims map[string][]Claim `json:"claims"`}
type EntityResponse struct{Entities map[string]Entity `json:"entities"`}
type Sources struct{Client *http.Client}
func (s Sources) get(ctx context.Context,u string,out any)error{
 req,err:=http.NewRequestWithContext(ctx,"GET",u,nil);if err!=nil{return err}
 req.Header.Set("User-Agent","QuizFoundry/1.0 (educational prototype; github.com/mrDisa)")
 r,err:=s.Client.Do(req);if err!=nil{return fmt.Errorf("источник недоступен: %w",err)};defer r.Body.Close()
 if r.StatusCode!=200{return fmt.Errorf("источник вернул HTTP %d",r.StatusCode)}
 if err=json.NewDecoder(io.LimitReader(r.Body,8<<20)).Decode(out);err!=nil{return fmt.Errorf("не удалось прочитать источник: %w",err)};return nil
}
func readFixture(name string,out any)error{b,err:=fixtures.ReadFile("data/"+name);if err!=nil{return err};return json.Unmarshal(b,out)}
func imagePage(s Summary)string{u,err:=url.Parse(s.OriginalImage.Source);if err!=nil{return s.ContentURLs.Desktop.Page};parts:=strings.Split(u.Path,"/");if len(parts)==0{return s.ContentURLs.Desktop.Page};return "https://commons.wikimedia.org/wiki/File:"+parts[len(parts)-1]}
func asTopic(s Summary,views,rank int,date,mode string)Topic{return Topic{ID:s.ID,Title:s.Title,Description:s.Description,Extract:s.Extract,URL:s.ContentURLs.Desktop.Page,Image:s.Thumbnail.Source,ImageSource:imagePage(s),Views:views,Rank:rank,Date:date,Mode:mode}}
func seedTopics()[]Topic{
 var summaries []Summary;var top TopResponse;_ = readFixture("summaries.json",&summaries);_ = readFixture("top.json",&top)
 out:=[]Topic{}
 for _,s:=range summaries{for _,a:=range top.Items[0].Articles{if a.Article==strings.ReplaceAll(s.Title," ","_"){out=append(out,asTopic(s,a.Views,a.Rank,"2026-12-06","snapshot"));break}}}
 return out
}
func (s Sources) liveTopics(ctx context.Context,date string)([]Topic,error){
 d,err:=time.Parse("2006-01-02",date);if err!=nil{return nil,fmt.Errorf("дата должна иметь формат ГГГГ-ММ-ДД")}
 if d.After(time.Now().UTC().AddDate(0,0,-1)){return nil,fmt.Errorf("выберите завершённый день; статистика запаздывает на 1–2 дня")}
 var top TopResponse
 if err=s.get(ctx,"https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/"+d.Format("2006/01/02"),&top);err!=nil{return nil,err}
 if len(top.Items)==0{return nil,fmt.Errorf("статистика за этот день ещё не опубликована")}
 out:=[]Topic{}
 // Limit remote work and skip utility pages, lists and disambiguation pages.
 for _,a:=range top.Items[0].Articles{
  if len(out)>=8{break};if a.Rank>35{break}
  if strings.Contains(a.Article,":")||strings.HasPrefix(a.Article,"List_")||a.Article=="Main_Page"||strings.HasPrefix(a.Article,"Deaths_in_")||strings.HasPrefix(a.Article,"."){continue}
  var summary Summary
  err=s.get(ctx,"https://en.wikipedia.org/api/rest_v1/page/summary/"+url.PathEscape(a.Article),&summary)
  if err!=nil{if ctx.Err()!=nil{return nil,ctx.Err()};continue}
  if summary.ID==""||summary.Thumbnail.Source==""||summary.Extract==""{continue}
  out=append(out,asTopic(summary,a.Views,a.Rank,date,"live"))
 }
 if len(out)==0{return nil,fmt.Errorf("не удалось загрузить материалы тем; повторите обновление")};return out,nil
}
func (s Sources) entity(ctx context.Context,id,mode string)(Entity,error){
 var r EntityResponse;var err error
 if mode=="snapshot"{err=readFixture(id+".json",&r)}else{err=s.get(ctx,"https://www.wikidata.org/wiki/Special:EntityData/"+id+".json",&r)}
 if err!=nil{return Entity{},err};e,ok:=r.Entities[id];if !ok{return Entity{},fmt.Errorf("Wikidata: сущность %s отсутствует",id)};return e,nil
}
func (s Sources) label(ctx context.Context,id,mode string)(string,error){
 if mode=="snapshot"{var labels map[string]string;if err:=readFixture("labels.json",&labels);err!=nil{return "",err};l,ok:=labels[id];if !ok{return "",fmt.Errorf("нет сохранённой подписи %s",id)};return l,nil}
 e,err:=s.entity(ctx,id,"live");if err!=nil{return "",err};if l,ok:=e.Labels["ru"];ok{return l.Value,nil};if l,ok:=e.Labels["en"];ok{return l.Value,nil};return "",fmt.Errorf("нет подписи %s",id)
}
EOF
cat > quiz-factory/generate.go <<'EOF'
package main

import (
 "context"
 "encoding/json"
 "fmt"
 "hash/fnv"
 "math/rand"
 "strconv"
 "strings"
)

type Property struct{ID,Label,Prompt string;Difficulty int;Distractors []option}
type option struct{ID,Label string}
var properties=[]Property{
 {"P31","Тип объекта","Какой тип объекта указан в Wikidata?",1,[]option{{"Q11424","фильм"},{"Q515","город"},{"Q571","книга"},{"Q5","человек"}}},
 {"P27","Гражданство","Какая страна указана в поле «Гражданство»?",1,[]option{{"Q142","Франция"},{"Q183","Германия"},{"Q17","Япония"},{"Q16","Канада"},{"Q38","Италия"}}},
 {"P19","Место рождения","Какое место рождения указано в Wikidata?",2,[]option{{"Q90","Париж"},{"Q1490","Токио"},{"Q64","Берлин"},{"Q220","Рим"},{"Q60","Нью-Йорк"}}},
 {"P106","Род занятий","Какой род занятий указан в Wikidata?",2,[]option{{"Q169470","физик"},{"Q593644","химик"},{"Q11631","космонавт"},{"Q49757","поэт"},{"Q2066131","спортсмен"}}},
 {"P69","Образование","Какое учебное заведение указано в поле «Образование»?",3,[]option{{"Q49115","Массачусетский технологический институт"},{"Q13371","Гарвардский университет"},{"Q41506","Стэнфордский университет"},{"Q34433","Оксфордский университет"}}},
 {"P166","Награда","Какая награда указана в Wikidata?",3,[]option{{"Q38104","Нобелевская премия по физике"},{"Q28835","Медаль Филдса"},{"Q80061","Премия Тьюринга"},{"Q37922","Нобелевская премия по литературе"}}},
 {"P57","Режиссёр","Кто указан как режиссёр?",2,[]option{{"Q25191","Кристофер Нолан"},{"Q8877","Стивен Спилберг"},{"Q55400","Хаяо Миядзаки"},{"Q41148","Мартин Скорсезе"}}},
 {"P50","Автор","Кто указан как автор?",2,[]option{{"Q34660","Дж. К. Роулинг"},{"Q692","Уильям Шекспир"},{"Q482","Хорхе Луис Борхес"},{"Q5879","Иоганн Вольфганг Гёте"}}},
 {"P495","Страна происхождения","Какая страна происхождения указана?",1,[]option{{"Q142","Франция"},{"Q183","Германия"},{"Q17","Япония"},{"Q16","Канада"},{"Q38","Италия"}}},
}
func shuffle(q *Question,seed int64){r:=rand.New(rand.NewSource(seed));correct:=q.Options[q.Correct];r.Shuffle(len(q.Options),func(i,j int){q.Options[i],q.Options[j]=q.Options[j],q.Options[i]});for i,o:=range q.Options{if o==correct{q.Correct=i}}}
func stableSeed(s string)int64{h:=fnv.New64a();_,_=h.Write([]byte(s));return int64(h.Sum64())}
func (src Sources) generate(ctx context.Context,t Topic,others []Topic)(Pack,error){
 entity,err:=src.entity(ctx,t.ID,t.Mode);if err!=nil{return Pack{},fmt.Errorf("этап загрузки фактов: %w",err)}
 bank:=[]Question{}
 retrieved:=now();if t.Mode=="snapshot"{retrieved="2026-12-08 (сохранённый срез)"}
 for _,p:=range properties{
  claims:=entity.Claims[p.ID];ids:=map[string]bool{};var chosen string;var claimID string
  for _,c:=range claims{if c.Rank=="deprecated"{continue};var v struct{ID string `json:"id"`};if json.Unmarshal(c.MainSnak.DataValue.Value,&v)==nil&&v.ID!=""{ids[v.ID]=true;if chosen==""{chosen=v.ID;claimID=c.ID}}}
  if chosen==""{continue};label,err:=src.label(ctx,chosen,t.Mode);if err!=nil{return Pack{},fmt.Errorf("этап подписей фактов: %w",err)}
  opts:=[]string{label};for _,d:=range p.Distractors{if !ids[d.ID]&&d.Label!=label&&len(opts)<4{opts=append(opts,d.Label)}};if len(opts)<4{continue}
  q:=Question{ID:p.ID,Prompt:p.Prompt,Options:opts,Correct:0,Kind:"choice",Difficulty:p.Difficulty,Evidence:Evidence{URL:"https://www.wikidata.org/wiki/"+t.ID+"#"+p.ID,Property:p.Label,Value:label,Claim:claimID,Retrieved:retrieved}}
  bank=append(bank,q)
 }
 for _,p:=range []struct{ID,Label string}{{"P569","рождения"},{"P571","основания"}}{
  for _,c:=range entity.Claims[p.ID]{if c.Rank=="deprecated"{continue};var v struct{Time string `json:"time"`;Precision int `json:"precision"`};_ = json.Unmarshal(c.MainSnak.DataValue.Value,&v);if v.Precision<9||len(v.Time)<5||v.Time[0]!='+'{continue};year,err:=strconv.Atoi(strings.Split(v.Time[1:],"-")[0]);if err!=nil{continue}
   q:=Question{ID:p.ID,Prompt:"Какой год "+p.Label+" указан в Wikidata?",Options:[]string{strconv.Itoa(year),strconv.Itoa(year-7),strconv.Itoa(year+4),strconv.Itoa(year+11)},Correct:0,Kind:"choice",Difficulty:2,Evidence:Evidence{URL:"https://www.wikidata.org/wiki/"+t.ID+"#"+p.ID,Property:"Дата "+p.Label,Value:strconv.Itoa(year),Claim:c.ID,Retrieved:retrieved}}
   bank=append(bank,q);break
  }
 }
 if len(bank)<4{return Pack{},fmt.Errorf("этап генерации: найдено только %d поддерживаемых факта; нужно минимум 4. Выберите другую тему",len(bank))}
 imageOptions:=[]string{t.Title};for _,o:=range others{if o.ID!=t.ID&&len(imageOptions)<4{imageOptions=append(imageOptions,o.Title)}}
 if t.Image==""||len(imageOptions)<3{return Pack{},fmt.Errorf("этап медиа: нет изображения или тем для вариантов; обновите источники")}
 imageQ:=Question{ID:"image",Prompt:"К какой теме относится это изображение?",Options:imageOptions,Correct:0,Kind:"image",Difficulty:1,Image:t.Image,ImageSource:t.ImageSource,Evidence:Evidence{URL:t.URL,Property:"Изображение статьи",Value:t.Title,Retrieved:retrieved}}
 titles:=[]string{"Первое знакомство","Детали биографии","Верю · не верю","Визуальная память","Финальный микс"}
 subtitles:=[]string{"Опорные факты и первые открытия","Имена, места и связи","Проверяем утверждения по источнику","Изображение и факты за ним","Смешанный раунд с адаптацией"}
 pack:=Pack{ID:newID("p"),Topic:t,Created:now(),Quizzes:[]Quiz{}}
 for n,title:=range titles{
  quiz:=Quiz{ID:newID(fmt.Sprintf("q%d-",n)),Title:title,Subtitle:subtitles[n],Status:"draft",Version:1,Questions:[]Question{}}
  if n==3{q:=imageQ;shuffle(&q,stableSeed(t.ID+title));quiz.Questions=append(quiz.Questions,q)}
  for k:=0;k<len(bank);k++{
   b:=bank[(k+n)%len(bank)];q:=b;q.Options=append([]string{},b.Options...)
   if n==2||(n==4&&k%2==0){valid:=k%2==0;value:=q.Options[0];q.Correct=0;if !valid{value=q.Options[1];q.Correct=1};q.Kind="boolean";q.Prompt=fmt.Sprintf("Верно ли: в поле «%s» указано «%s»?",q.Evidence.Property,value);q.Options=[]string{"Верно","Неверно"}}
   shuffle(&q,stableSeed(t.ID+title+q.ID));quiz.Questions=append(quiz.Questions,q)
  }
  // Every bank is distinct in ordering, wording or mechanics. Facts stay unchanged.
  pack.Quizzes=append(pack.Quizzes,quiz)
 }
 return pack,nil
}
EOF
````


## 5. Создание или правка файлов

````sh
cat > quiz-factory/main.go <<'EOF'
package main

import (
 "context"
 "embed"
 "encoding/json"
 "errors"
 "flag"
 "fmt"
 "io/fs"
 "log"
 "net/http"
 "os"
 "strings"
 "time"
)

//go:embed web/*
var web embed.FS

type App struct{store *Store;sources Sources}
type apiError struct{Error string `json:"error"`;Stage string `json:"stage"`}
func respond(w http.ResponseWriter,code int,v any){w.Header().Set("Content-Type","application/json; charset=utf-8");w.Header().Set("Cache-Control","no-store");w.WriteHeader(code);_ = json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,code int,stage string,e error){respond(w,code,apiError{e.Error(),stage})}
func decode(w http.ResponseWriter,r *http.Request,v any)error{r.Body=http.MaxBytesReader(w,r.Body,32<<10);d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if err:=d.Decode(v);err!=nil{return fmt.Errorf("неверный JSON: %w",err)};return nil}
func (a *App) routes()http.Handler{
 mux:=http.NewServeMux()
 mux.HandleFunc("GET /api/state",func(w http.ResponseWriter,r *http.Request){a.store.mu.Lock();defer a.store.mu.Unlock();respond(w,200,struct{Topics []Topic `json:"topics"`;Packs []Pack `json:"packs"`;Adaptation Adaptation `json:"adaptation"`}{a.store.state.Topics,a.store.state.Packs,a.store.state.Adaptation})})
 mux.HandleFunc("POST /api/topics/refresh",func(w http.ResponseWriter,r *http.Request){var in struct{Date string `json:"date"`};if err:=decode(w,r,&in);err!=nil{fail(w,400,"sources",err);return};if in.Date==""{in.Date=time.Now().UTC().AddDate(0,0,-2).Format("2006-01-02")};ctx,cancel:=context.WithTimeout(r.Context(),90*time.Second);defer cancel();topics,err:=a.sources.liveTopics(ctx,in.Date);if err!=nil{fail(w,502,"sources",err);return};err=a.store.transaction(func(st *State)error{st.Topics=topics;return nil});if err!=nil{fail(w,500,"save",err);return};respond(w,200,topics)})
 mux.HandleFunc("POST /api/topics/snapshot",func(w http.ResponseWriter,r *http.Request){err:=a.store.transaction(func(st *State)error{st.Topics=seedTopics();return nil});if err!=nil{fail(w,500,"save",err);return};respond(w,200,map[string]bool{"ok":true})})
 mux.HandleFunc("POST /api/generate",func(w http.ResponseWriter,r *http.Request){var in struct{TopicID string `json:"topicId"`};if err:=decode(w,r,&in);err!=nil{fail(w,400,"generation",err);return};a.store.mu.Lock();topics:=append([]Topic{},a.store.state.Topics...);a.store.mu.Unlock();var t Topic;for _,v:=range topics{if v.ID==in.TopicID{t=v}};if t.ID==""{fail(w,404,"sources",errors.New("тема не найдена"));return};ctx,cancel:=context.WithTimeout(r.Context(),120*time.Second);defer cancel();p,err:=a.sources.generate(ctx,t,topics);if err!=nil{fail(w,502,"generation",err);return};if err=a.store.transaction(func(st *State)error{st.Packs=append(st.Packs,p);return nil});err!=nil{fail(w,500,"save",err);return};respond(w,201,p)})
 mux.HandleFunc("PUT /api/quizzes/{id}/questions/{question}",func(w http.ResponseWriter,r *http.Request){var in struct{Prompt string `json:"prompt"`;Options []string `json:"options"`;Correct int `json:"correct"`;Version int `json:"version"`};if err:=decode(w,r,&in);err!=nil{fail(w,400,"editing",err);return};err:=a.store.transaction(func(st *State)error{q,err:=findQuiz(st,r.PathValue("id"));if err!=nil{return err};if q.Version!=in.Version{return errors.New("версия изменилась: обновите страницу перед сохранением")};for i:=range q.Questions{old:=q.Questions[i];if old.ID==r.PathValue("question"){old.Prompt=strings.TrimSpace(in.Prompt);old.Options=make([]string,len(in.Options));for i,o:=range in.Options{old.Options[i]=strings.TrimSpace(o)};old.Correct=in.Correct;if err:=validateQuestion(old);err!=nil{return err};old.Edited=true;q.Questions[i]=old;q.Status="draft";q.Version++;return nil}};return errors.New("вопрос не найден")});if err!=nil{fail(w,400,"editing",err);return};respond(w,200,map[string]bool{"saved":true})})
 mux.HandleFunc("POST /api/quizzes/{id}/ready",func(w http.ResponseWriter,r *http.Request){err:=a.store.transaction(func(st *State)error{q,err:=findQuiz(st,r.PathValue("id"));if err!=nil{return err};for _,x:=range q.Questions{if err:=validateQuestion(x);err!=nil{return err}};q.Status="ready";return nil});if err!=nil{fail(w,400,"review",err);return};respond(w,200,map[string]bool{"ready":true})})
 mux.HandleFunc("POST /api/quizzes/{id}/start",func(w http.ResponseWriter,r *http.Request){var id string;err:=a.store.transaction(func(st *State)error{q,err:=findQuiz(st,r.PathValue("id"));if err!=nil{return err};if len(q.Questions)<4{return errors.New("недостаточно вопросов")};copyJSON,_:=json.Marshal(q.Questions);var bank []Question;_ = json.Unmarshal(copyJSON,&bank);s:=&Session{ID:newID("s"),QuizID:q.ID,Title:q.Title,Version:q.Version,Bank:bank,Order:[]string{},Answers:[]Answer{}};first:="";for _,x:=range bank{if x.Kind=="image"{first=x.ID;break}};if first==""{first=chooseNext(s,st.Adaptation.Ability)};s.Order=append(s.Order,first);st.Sessions[s.ID]=s;id=s.ID;return nil});if err!=nil{fail(w,400,"play",err);return};a.sessionView(w,id)})
 mux.HandleFunc("GET /api/sessions/{id}",func(w http.ResponseWriter,r *http.Request){a.sessionView(w,r.PathValue("id"))})
 mux.HandleFunc("POST /api/sessions/{id}/answer",func(w http.ResponseWriter,r *http.Request){var in struct{QuestionID string `json:"questionId"`;Choice int `json:"choice"`};if err:=decode(w,r,&in);err!=nil{fail(w,400,"answer",err);return};err:=a.store.transaction(func(st *State)error{s,ok:=st.Sessions[r.PathValue("id")];if !ok{return errors.New("прохождение не найдено")};for _,ans:=range s.Answers{if ans.QuestionID==in.QuestionID{if ans.Choice==in.Choice{return nil};return errors.New("ответ уже зафиксирован")}};if s.Finished||in.QuestionID!=s.Order[len(s.Order)-1]{return errors.New("этот вопрос сейчас не активен")};var q Question;for _,x:=range s.Bank{if x.ID==in.QuestionID{q=x}};if in.Choice<0||in.Choice>=len(q.Options){return errors.New("выберите существующий вариант")};correct:=in.Choice==q.Correct;s.Answers=append(s.Answers,Answer{q.ID,in.Choice,correct});before:=st.Adaptation.Ability;signal:=0.;if correct{signal=1};st.Adaptation.Ability=.75*before+.25*signal;st.Adaptation.Count++;st.Adaptation.Events=append(st.Adaptation.Events,Event{now(),s.QuizID,q.ID,correct,before,st.Adaptation.Ability,target(st.Adaptation.Ability)});if len(st.Adaptation.Events)>100{st.Adaptation.Events=st.Adaptation.Events[1:]};if len(s.Answers)>=4{s.Finished=true}else{s.Order=append(s.Order,chooseNext(s,st.Adaptation.Ability))};return nil});if err!=nil{fail(w,400,"answer",err);return};a.sessionView(w,r.PathValue("id"))})
 mux.HandleFunc("POST /api/adaptation/reset",func(w http.ResponseWriter,r *http.Request){err:=a.store.transaction(func(st *State)error{st.Adaptation=Adaptation{Ability:.6,Events:[]Event{}};return nil});if err!=nil{fail(w,500,"save",err);return};respond(w,200,map[string]bool{"reset":true})})
 assets,_:=fs.Sub(web,"web");mux.Handle("GET /",http.FileServer(http.FS(assets)))
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  // Local editor, same-origin writes only; never expose the prototype directly to the Internet.
  if r.Method!="GET"&&r.Method!="HEAD"{if origin:=r.Header.Get("Origin");origin!=""&&origin!="http://"+r.Host&&origin!="https://"+r.Host{fail(w,403,"access",errors.New("запрос с другого сайта запрещён"));return}}
  w.Header().Set("X-Content-Type-Options","nosniff");w.Header().Set("Referrer-Policy","strict-origin-when-cross-origin");w.Header().Set("Content-Security-Policy","default-src 'self'; img-src 'self' https://upload.wikimedia.org; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'")
  mux.ServeHTTP(w,r)
 })
}
func (a *App) sessionView(w http.ResponseWriter,id string){
 a.store.mu.Lock();defer a.store.mu.Unlock();s,ok:=a.store.state.Sessions[id];if !ok{fail(w,404,"play",errors.New("прохождение не найдено"));return}
 score:=0;answers:=[]any{};for _,ans:=range s.Answers{if ans.Correct{score++};for _,q:=range s.Bank{if q.ID==ans.QuestionID{answers=append(answers,map[string]any{"question":q,"answer":ans})}}}
 var current any
 if !s.Finished{for _,q:=range s.Bank{if q.ID==s.Order[len(s.Order)-1]{current=map[string]any{"id":q.ID,"prompt":q.Prompt,"options":q.Options,"kind":q.Kind,"difficulty":q.Difficulty,"image":q.Image,"imageSource":q.ImageSource}}}}
 respond(w,200,map[string]any{"id":s.ID,"title":s.Title,"version":s.Version,"finished":s.Finished,"score":score,"total":4,"current":current,"answers":answers,"ability":a.store.state.Adaptation.Ability,"target":target(a.store.state.Adaptation.Ability)})
}
func main(){addr:=flag.String("addr","127.0.0.1:8080","listen address");data:=flag.String("data","var/state.json","state file");flag.Parse();st,err:=newStore(*data);if err!=nil{log.Fatal(err)};app:=&App{st,Sources{&http.Client{Timeout:15*time.Second}}};srv:=&http.Server{Addr:*addr,Handler:app.routes(),ReadHeaderTimeout:5*time.Second,ReadTimeout:10*time.Second,WriteTimeout:150*time.Second,IdleTimeout:60*time.Second};fmt.Fprintf(os.Stderr,"Quiz Foundry → http://%s\n",*addr);log.Fatal(srv.ListenAndServe())}
EOF
cat > quiz-factory/web/index.html <<'EOF'
<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#14291f"><title>Фабрика — из интереса в игру</title><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"><script defer src="/app.js"></script></head><body><div id="app"></div><div id="toast" role="status" aria-live="polite"></div></body></html>
EOF
cat > quiz-factory/web/icon.svg <<'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#d7ed5c"/><path d="M17 19h30v8H27v6h17v8H27v11H17z" fill="#14291f"/></svg>
EOF
cat > quiz-factory/.gitignore <<'EOF'
/var/
/quizfactory
.DS_Store
*.log
EOF
gofmt -w quiz-factory/*.go
go test ./...
````


## 6. Создание или правка файлов

````sh
cat > quiz-factory/web/app.js <<'EOF'
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = n => new Intl.NumberFormat('ru').format(n);
let state, selectedTopic='', selectedPack=localStorage.getItem('pack')||'', selectedQuiz='', selectedQuestion='', session=null, feedback=false, busy=false;
let view=location.hash.slice(1)||'topics';
const levels=['','Базовый','Средний','Сложный'];
async function api(path, method='GET', data) {
 const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 const x=await r.json();if(!r.ok)throw new Error(`${x.stage?({sources:'Источники',generation:'Генерация',editing:'Редактирование',save:'Сохранение',answer:'Ответ'}[x.stage]||x.stage)+': ':''}${x.error||'Ошибка запроса'}`);return x;
}
async function sync(){state=await api('state');if(!state.topics.some(t=>t.id===selectedTopic))selectedTopic=state.topics[0]?.id||'';}
function toast(message,error=false){const t=$('#toast');t.textContent=message;t.className=error?'show error':'show';clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.className='',5500);}
function link(url,label){return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;}
function media(url,source,play=false){return `<div class="media ${play?'play-media':''}"><img src="${esc(url)}" alt="${play?'Иллюстрация к вопросу':'Изображение из исходной статьи'}"><div class="media-error" hidden><span>Не удалось загрузить изображение</span><button data-act="retry-image">Повторить загрузку</button></div></div>${source?`<div class="image-credit">${link(source,'Источник изображения и права')}</div>`:''}`;}
function navigate(v){if(busy)return;view=v;location.hash=v;render();window.scrollTo(0,0);}
function activePack(){return state.packs.find(p=>p.id===selectedPack)||state.packs.at(-1);}
function activeQuiz(p){return p?.quizzes.find(q=>q.id===selectedQuiz)||p?.quizzes[0];}
function badge(q){return `<span class="badge ${q.status==='ready'?'ready':''}">${q.status==='ready'?'Готов к публикации':'Черновик'}</span>`;}
function shell(content){return `<aside class="sidebar"><a class="brand" href="#topics"><span class="brand-mark">ф</span>фабрика<span class="brand-dot">®</span></a><div class="sidebar-caption">РЕДАКТОРСКАЯ МАСТЕРСКАЯ</div><nav aria-label="Основная навигация"><button data-view="topics" class="${view==='topics'?'active':''}"><span>◈</span> Обзор тем <small>01</small></button><button data-view="library" class="${['library','studio'].includes(view)?'active':''}"><span>▤</span> Мои викторины <small>${String(state.packs.length).padStart(2,'0')}</small></button><button data-view="adaptation" class="${view==='adaptation'?'active':''}"><span>↗</span> Адаптация <small>03</small></button></nav><div class="sidebar-bottom"><span class="live-dot"></span> Из интереса — в игру<p>Реальные источники.<br>Проверяемые ответы.</p><span class="version">ПРОТОТИП / V1.0</span></div></aside><main><header class="topbar"><span>РАБОЧЕЕ ПРОСТРАНСТВО <b>/</b> ${esc({topics:'Обзор тем',library:'Мои викторины',studio:'Редактор',adaptation:'Адаптация'}[view]||'Обзор')}</span><span class="avatar" title="Локальный редактор">Р</span></header>${content}<footer>Фабрика опросников <span>Собрано из открытых знаний · Wikimedia</span></footer></main>`;}
function topicsView(){const t=state.topics.find(t=>t.id===selectedTopic);return `<section class="page-head"><div><div class="eyebrow">НАЧНИТЕ С ЛЮБОПЫТСТВА</div><h1>О чём играем<span> сегодня?</span></h1><p>Найдите интересную тему. Изучите источники. Превратите факты в пять игр.</p></div><div class="head-note"><span class="spark">✳</span><span>Одна тема.<br><b>Пять способов узнать больше.</b></span></div></section><section class="source-toolbar"><div><b>Популярное в Wikipedia</b><p>${t?.mode==='snapshot'?'Сохранённый реальный срез':'Данные загружены из API'} · ${esc(t?.date||'Нет данных')} · en.wikipedia</p></div><div class="toolbar-actions"><label class="sr-only" for="feed-date">Дата статистики</label><input type="date" id="feed-date" value="${esc(t?.date||'2026-12-06')}"><button class="button secondary" data-act="refresh">↻ Обновить из сети</button><button class="text-button" data-act="snapshot">Демо-срез</button></div></section><div class="topics-layout"><section class="topic-list" aria-label="Темы">${state.topics.map((t,i)=>`<button class="topic-card ${t.id===selectedTopic?'selected':''}" data-topic="${esc(t.id)}"><span class="topic-number">${String(i+1).padStart(2,'0')}</span><div><span class="mini-label">WIKIPEDIA / №${t.rank} ЗА ДЕНЬ</span><h2>${esc(t.title)}</h2><p>${esc(t.description)}</p><div class="topic-meta"><span class="views">↗ ${num(t.views)}</span><span>просмотров / сутки</span></div></div><span class="card-arrow">↗</span></button>`).join('')||'<div class="empty">Тем пока нет. Загрузите срез или обновите данные.</div>'}<div class="info-note"><b>Почему эти темы?</b><p>Рейтинг по числу просмотров за завершённый день. Это интерес читателей Wikipedia, а не общий тренд интернета. В демо — три выбранные темы из рейтинга.</p>${t?link(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${t.date.replaceAll('-','/')}`,'Проверить статистику'):''}</div></section><section class="source-panel" aria-label="Исходные материалы">${t?`<div class="panel-heading"><span class="eyebrow">ИСХОДНЫЙ МАТЕРИАЛ</span><span class="badge source">Открытый источник</span></div>${media(t.image,t.imageSource)}<h2>${esc(t.title)}</h2><p class="source-extract" lang="en">${esc(t.extract)}</p><div class="source-links">${link(t.url,'Статья Wikipedia')}${link('https://www.wikidata.org/wiki/'+t.id,'Структурированные факты')}</div><div class="recipe"><span>✦</span><div><b>Из фактов — в пять викторин</b><p>Выбор ответа, проверка утверждений и визуальный раунд. Каждый вопрос сохраняет связь с источником.</p></div></div><button class="button primary wide" data-act="generate">Создать 5 викторин <span>→</span></button><p class="fine-print">Будут созданы черновики. Перед публикацией их проверяет редактор.</p>`:'<div class="empty">Выберите тему слева</div>'}</section></div>`;}
function libraryView(){return `<section class="page-head"><div><div class="eyebrow">ВАША КОЛЛЕКЦИЯ</div><h1>От идеи <span>к игре.</span></h1><p>Созданные наборы, редакторские правки и готовность к публикации.</p></div><button class="button primary" data-view="topics">+ Новая тема</button></section>${state.packs.length?`<div class="pack-grid">${[...state.packs].reverse().map(p=>`<button class="pack-card" data-pack="${esc(p.id)}"><div class="pack-art"><span>5</span><small>ВИКТОРИН<br>ОДНА ТЕМА</small></div><div class="pack-content"><span class="mini-label">${esc(p.topic.date)} · WIKIPEDIA</span><h2>${esc(p.topic.title)}</h2><p>${p.quizzes.filter(q=>q.status==='ready').length} из 5 готовы к публикации</p><span class="pack-open">Открыть в редакторе ↗</span></div></button>`).join('')}</div>`:`<div class="empty large"><span>▤</span><h2>Первая игра ещё впереди</h2><p>Выберите тему — фабрика соберёт пять разных викторин.</p><button class="button primary" data-view="topics">Найти тему →</button></div>`}`;}
function studioView(){const p=activePack(),q=activeQuiz(p);if(!p||!q)return libraryView();selectedPack=p.id;selectedQuiz=q.id;const question=q.questions.find(x=>x.id===selectedQuestion)||q.questions[0];selectedQuestion=question.id;return `<section class="studio-head"><button class="text-button" data-view="library">← Все наборы</button><div class="page-head compact"><div><div class="eyebrow">РЕДАКТОР / НАБОР ИЗ 5 ИГР</div><h1>${esc(p.topic.title)}</h1><p>${link(p.topic.url,'Исходная статья')} · ${num(p.topic.views)} просмотров за ${esc(p.topic.date)}</p></div><button class="button secondary" data-act="play">▷ Пройти викторину</button></div></section><div class="quiz-tabs" role="tablist" aria-label="Викторины набора">${p.quizzes.map((x,i)=>`<button role="tab" aria-selected="${x.id===q.id}" data-quiz="${esc(x.id)}" class="${x.id===q.id?'selected':''}"><small>0${i+1}</small>${esc(x.title)}<span class="status-dot ${x.status==='ready'?'green':''}"></span></button>`).join('')}</div><div class="editor-toolbar"><div><h2>${esc(q.title)}</h2><p>${esc(q.subtitle)} · 4 вопроса за прохождение / ${q.questions.length} в банке</p></div><div class="toolbar-actions">${badge(q)}<button class="button ${q.status==='ready'?'secondary':'primary'}" data-act="ready" ${q.status==='ready'?'disabled':''}>✓ Проверено редактором</button></div></div><div class="editor-layout"><section class="question-list" aria-label="Банк вопросов">${q.questions.map((x,i)=>`<button data-question="${esc(x.id)}" class="question-card ${x.id===question.id?'selected':''}"><span class="mini-label">${String(i+1).padStart(2,'0')} / ${x.kind==='image'?'ИЗОБРАЖЕНИЕ':x.kind==='boolean'?'ВЕРЮ · НЕ ВЕРЮ':'ВЫБОР ОТВЕТА'}</span><h3>${esc(x.prompt)}</h3><div class="question-meta"><span>${levels[x.difficulty]}</span>${x.edited?'<span>Правка редактора</span>':'<span>Из источника</span>'}</div></button>`).join('')}<div class="info-note"><b>Адаптивный маршрут</b><p>Игрок увидит 4 вопроса из банка. После каждого ответа меняется целевая сложность следующего вопроса. Содержание фактов остаётся прежним.</p></div></section><section class="edit-panel"><div class="panel-heading"><span class="eyebrow">ВОПРОС / ВЕРСИЯ ${q.version}</span><span class="badge source">${levels[question.difficulty]}</span></div>${question.image?media(question.image,question.imageSource):''}<form id="edit-form"><label for="prompt">Текст вопроса</label><textarea id="prompt" name="prompt" required maxlength="600">${esc(question.prompt)}</textarea><div class="answers-heading"><label>Варианты ответа</label><span>Отметьте правильный</span></div>${question.options.map((o,i)=>`<div class="edit-answer"><input type="radio" name="correct" value="${i}" aria-label="Верный вариант ${i+1}" ${i===question.correct?'checked':''}><input aria-label="Вариант ответа ${i+1}" name="option" value="${esc(o)}" required maxlength="250"></div>`).join('')}<div class="evidence"><span class="mini-label">ЦЕПОЧКА ИСТОЧНИКОВ</span><p>${esc(p.topic.title)} → ${esc(question.evidence.property)} → <strong>${esc(question.evidence.value)}</strong></p>${link(question.evidence.url,'Открыть конкретный факт')}<details><summary>Происхождение и правки</summary><p>Получено: ${esc(question.evidence.retrieved)}</p><p class="break">ID утверждения: ${esc(question.evidence.claim||'изображение статьи')}</p><p>Редактирование не переписывает исходное доказательство. ${question.edited?'Этот вопрос изменён редактором — нужно вручную проверить соответствие источнику.':'Пока без редакторских правок.'}</p></details></div><div class="form-bottom"><span>Правка вернёт викторину в черновики</span><button class="button primary" type="submit">Сохранить правки</button></div></form></section></div>`;}
function adaptationView(){const a=state.adaptation;return `<section class="page-head"><div><div class="eyebrow">УЧИТСЯ НА ОТВЕТАХ</div><h1>Каждый ответ <span>меняет маршрут.</span></h1><p>Никакой скрытой магии: вот данные, параметры и их влияние на следующие вопросы.</p></div><button class="button secondary" data-act="reset">↺ Сбросить адаптацию</button></section><div class="metrics"><div><span class="mini-label">ОЦЕНКА УСПЕШНОСТИ</span><strong>${Math.round(a.ability*100)}<small>%</small></strong><p>Начальное значение: 60%</p></div><div><span class="mini-label">СЛЕДУЮЩАЯ СЛОЖНОСТЬ</span><strong>${levels[a.ability<.45?1:a.ability>=.75?3:2]}</strong><p>Выбирается ближайший доступный уровень</p></div><div><span class="mini-label">СИГНАЛЫ</span><strong>${a.count}</strong><p>Сохранённых ответов игроков</p></div></div><section class="adapt-rule"><span class="spark">↗</span><div><h2>Последние ответы важнее</h2><p>Новая оценка = старая × 0,75 + ответ × 0,25. Верный ответ — 1, неверный — 0.</p><div class="rule-steps"><span>Ниже 45% → базовый</span><span>45–74% → средний</span><span>От 75% → сложный</span></div><p>Меняется только выбор следующего вопроса. Факты, ответы и редакторские правки не меняются. Состояние общее для локального прототипа.</p></div></section><section class="events"><h2>Что изменило поведение</h2>${a.events.length?`<div class="table-wrap"><table><thead><tr><th>Сигнал</th><th>Оценка до</th><th>После</th><th>Следующая сложность</th></tr></thead><tbody>${[...a.events].reverse().slice(0,20).map(e=>`<tr><td><span class="result-dot ${e.correct?'yes':'no'}"></span>${e.correct?'Верный':'Неверный'} ответ <small>${esc(e.questionId)}</small></td><td>${Math.round(e.before*100)}%</td><td><b>${Math.round(e.after*100)}%</b></td><td>${levels[e.target]}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><h3>Пока только начальные настройки</h3><p>Пройдите викторину — здесь появятся ответы и влияние каждого из них.</p><button class="button secondary" data-view="library">К викторинам →</button></div>'}</section>`;}
function player(){const s=session,q=s.current;const last=s.answers.at(-1);return `<div class="player-shell"><header class="player-header"><a class="brand dark" href="#studio"><span class="brand-mark">ф</span>фабрика</a><button class="text-button" data-act="exit-play">← Вернуться в редактор</button></header><main class="player-main"><div class="eyebrow">${esc(s.title)} / ВЕРСИЯ ${s.version}</div>${s.finished?`<section class="result-screen"><div class="result-star">✳</div><h1>Есть что <span>вспомнить!</span></h1><p class="score">${s.score}<span> / ${s.total}</span></p><p>Верных ответов · один балл за каждый правильный</p><div class="result-actions"><button class="button primary" data-act="play">Сыграть ещё раз ↗</button><button class="button secondary" data-view="adaptation">Как изменилась сложность</button></div><div class="result-breakdown">${s.answers.map((x,i)=>`<details><summary><span>${x.answer.correct?'✓':'×'}</span> ${i+1}. ${esc(x.question.prompt)}</summary><p>Ваш ответ: ${esc(x.question.options[x.answer.choice])}</p><p>Верный ответ: <b>${esc(x.question.options[x.question.correct])}</b></p>${link(x.question.evidence.url,'Проверить по источнику')}</details>`).join('')}</div></section>`:feedback&&last?`<section class="feedback-card"><div class="feedback-icon ${last.answer.correct?'good':'bad'}">${last.answer.correct?'✓':'×'}</div><h1>${last.answer.correct?'Именно так.':'Теперь знаем.'}</h1><p>Верный ответ: <strong>${esc(last.question.options[last.question.correct])}</strong></p><div class="evidence"><p>${esc(last.question.evidence.property)}: ${esc(last.question.evidence.value)}</p>${link(last.question.evidence.url,'Проверить источник')}</div><p class="adapt-hint">Оценка: ${Math.round(s.ability*100)}% · следующий вопрос: ${levels[q.difficulty].toLowerCase()}</p><button class="button primary wide" data-act="next">Следующий вопрос →</button></section>`:`<div class="play-progress"><span>ВОПРОС ${s.answers.length+1} / ${s.total}</span><span>${levels[q.difficulty]} · ${q.kind==='image'?'визуальный раунд':q.kind==='boolean'?'верю / не верю':'один верный ответ'}</span></div><progress max="4" value="${s.answers.length}" aria-label="Прогресс прохождения"></progress><section class="play-question"><h1>${esc(q.prompt)}</h1>${q.image?media(q.image,q.imageSource,true):''}<div class="play-options">${q.options.map((o,i)=>`<button data-answer="${i}" ${q.image?'disabled':''}><span>${String.fromCharCode(65+i)}</span>${esc(o)}<b>↗</b></button>`).join('')}</div><p class="fine-print">Ответ сохранится сразу. Источник и правильный ответ появятся после выбора.</p></section>`}</main><footer>Любопытство — хорошая привычка.<span>фабрика / PLAY</span></footer></div>`;}
function render(){if(session&&view==='play'){$('#app').innerHTML=player();return;}const content=({topics:topicsView,library:libraryView,studio:studioView,adaptation:adaptationView}[view]||topicsView)();$('#app').innerHTML=shell(content);}
async function run(label,fn){if(busy)return;busy=true;const layer=document.createElement('div');layer.className='loading-overlay';layer.setAttribute('role','status');layer.innerHTML=`<div><span class="spinner"></span><h2>${esc(label)}</h2><p>Дождитесь завершения — результат сохранится автоматически.</p></div>`;document.body.append(layer);try{await fn();}catch(e){toast(e.message,true);}finally{busy=false;layer.remove();}}
$('#app').addEventListener('click',async e=>{
 const el=e.target.closest('button');if(!el||busy)return;
 if(el.dataset.view){navigate(el.dataset.view);return;}
 if(el.dataset.topic){selectedTopic=el.dataset.topic;render();return;}
 if(el.dataset.pack){selectedPack=el.dataset.pack;localStorage.setItem('pack',selectedPack);selectedQuiz='';navigate('studio');return;}
 if(el.dataset.quiz){selectedQuiz=el.dataset.quiz;selectedQuestion='';render();return;}
 if(el.dataset.question){selectedQuestion=el.dataset.question;render();return;}
 if(el.dataset.answer!==undefined){await run('Проверяем и сохраняем ответ',async()=>{session=await api(`sessions/${session.id}/answer`,'POST',{questionId:session.current.id,choice:Number(el.dataset.answer)});feedback=!session.finished;await sync();render();});return;}
 const act=el.dataset.act;
 if(act==='retry-image'){const m=el.closest('.media'),img=m.querySelector('img');m.querySelector('.media-error').hidden=true;img.hidden=false;const u=img.getAttribute('src');img.removeAttribute('src');img.setAttribute('src',u);return;}
 if(act==='next'){feedback=false;render();return;}
 if(act==='exit-play'){session=null;sessionStorage.removeItem('session');navigate('studio');return;}
 if(act==='refresh'){const date=$('#feed-date').value;await run('Загружаем рейтинг и материалы Wikimedia',async()=>{await api('topics/refresh','POST',{date});await sync();render();toast('Темы обновлены из реальных источников');});}
 if(act==='snapshot')await run('Открываем сохранённые источники',async()=>{await api('topics/snapshot','POST',{});await sync();render();});
 if(act==='generate')await run('Собираем пять викторин из проверяемых фактов',async()=>{const p=await api('generate','POST',{topicId:selectedTopic});selectedPack=p.id;localStorage.setItem('pack',p.id);selectedQuiz='';await sync();view='studio';location.hash=view;render();window.scrollTo(0,0);toast('Созданы 5 черновиков. Можно проверить вопросы и пройти игру.');});
 if(act==='ready')await run('Сохраняем результат проверки',async()=>{await api(`quizzes/${selectedQuiz}/ready`,'POST',{});await sync();render();toast('Викторина готова к публикации. Публикация в прототипе не выполняется.');});
 if(act==='play')await run('Готовим игровой маршрут',async()=>{const q=activeQuiz(activePack());if(!q)throw new Error('Сначала создайте викторины');session=await api(`quizzes/${q.id}/start`,'POST',{});sessionStorage.setItem('session',session.id);feedback=false;view='play';location.hash=view;render();window.scrollTo(0,0);});
 if(act==='reset')await run('Сбрасываем параметры адаптации',async()=>{await api('adaptation/reset','POST',{});await sync();render();toast('Оценка снова 60%. Правки и результаты игр сохранены.');});
});
$('#app').addEventListener('submit',async e=>{if(e.target.id!=='edit-form')return;e.preventDefault();const form=e.target;const data=new FormData(form),q=activeQuiz(activePack());await run('Сохраняем редакторские правки',async()=>{await api(`quizzes/${q.id}/questions/${selectedQuestion}`,'PUT',{prompt:data.get('prompt'),options:data.getAll('option'),correct:Number(data.get('correct')),version:q.version});await sync();render();toast('Изменения сохранены. Следующее прохождение использует новую версию.');});});
$('#app').addEventListener('error',e=>{if(e.target.tagName==='IMG'){e.target.hidden=true;e.target.closest('.media').querySelector('.media-error').hidden=false;}},true);
$('#app').addEventListener('load',e=>{if(e.target.tagName==='IMG'&&e.target.closest('.play-media'))document.querySelectorAll('[data-answer]').forEach(b=>b.disabled=false);},true);
window.addEventListener('hashchange',()=>{const v=location.hash.slice(1)||'topics';if(v!==view){view=v;render();}});
(async()=>{try{await sync();if(view==='play'){const id=sessionStorage.getItem('session');if(id)session=await api('sessions/'+id);else view='library';}render();}catch(e){$('#app').innerHTML=`<div class="boot-error"><h1>Не удалось открыть мастерскую</h1><p>${esc(e.message)}</p><button id="reload">Повторить</button></div>`;$('#reload').onclick=()=>location.reload();}})();
EOF
````


## 7. Создание или правка файлов

````sh
cat > web/style.css <<'EOF'
:root{--ink:#182d25;--muted:#758078;--paper:#f5f5ef;--white:#fff;--line:#dfe3d9;--lime:#d9ed78;--green:#244d3c;--rust:#b56b48;--radius:20px;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--paper);font-size:14px}*{box-sizing:border-box}body{margin:0}button,input,textarea{font:inherit}button,a,input,textarea{touch-action:manipulation}button{cursor:pointer}button:disabled{cursor:default;opacity:.48}button,a,input,textarea{outline-offset:5px}button:focus-visible,a:focus-visible{outline:2px solid #7e9d29}a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}button{color:inherit}h1,h2,h3,p{margin:0}h1{font-size:clamp(32px,3.3vw,52px);font-weight:560;line-height:1.15;letter-spacing:-2px}h1 span{font-family:Georgia,serif;font-style:italic;font-weight:400}h2{font-size:22px;line-height:1.25;letter-spacing:-.5px}p{line-height:1.65}small{font-size:11px}#app{min-height:100vh;display:flex}.sidebar{width:250px;flex-shrink:0;background:var(--ink);color:#edf4e7;padding:37px 25px 24px;position:fixed;height:100vh;display:flex;flex-direction:column}.brand{display:flex;align-items:center;gap:11px;font-size:28px;font-weight:650;letter-spacing:-1px}.brand-mark{display:inline-flex;align-items:center;justify-content:center;background:var(--lime);color:var(--ink);border-radius:12px;width:40px;height:40px;font-size:35px;font-family:Georgia,serif;font-style:italic;padding-bottom:7px}.brand-dot{font-size:12px;align-self:flex-start;margin-top:5px}.sidebar-caption{font-size:9px;letter-spacing:1.6px;color:#8caa9a;margin:47px 0 20px}.sidebar nav{display:grid;gap:9px}.sidebar nav button{border:0;border-radius:12px;padding:16px 12px;background:transparent;color:#b6c7bd;text-align:left;display:flex;gap:10px;align-items:center}.sidebar nav button.active{background:#304a3d;color:var(--lime)}.sidebar nav button:hover{background:#304a3d}.sidebar nav small{margin-left:auto;opacity:.5}.sidebar nav span{font-size:20px}.sidebar-bottom{margin-top:auto;padding:25px 10px 0;border-top:1px solid #345043;font-size:12px}.sidebar-bottom p{color:#96ada0;margin-top:14px}.version{display:block;font-size:9px;letter-spacing:1.3px;color:#7c9788;margin-top:30px}.live-dot{display:inline-block;width:6px;height:6px;background:var(--lime);border-radius:50%;margin-right:6px}main{margin-left:250px;width:calc(100% - 250px);padding:0 42px;min-height:100vh}.topbar{height:85px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);font-size:10px;letter-spacing:1px;color:var(--muted)}.topbar b{font-weight:400;margin:0 12px;color:#b5bdb4}.avatar{border:1px solid #d6dfce;background:#e8eddf;border-radius:50%;height:34px;width:34px;display:grid;place-items:center;font-size:12px;color:var(--green)}.page-head{display:flex;align-items:center;justify-content:space-between;gap:30px;padding:43px 0 32px}.eyebrow{font-size:10px;letter-spacing:1.8px;color:var(--muted);font-weight:600;margin-bottom:14px}.page-head p{color:var(--muted);margin-top:14px;max-width:650px}.head-note{display:flex;gap:15px;align-items:center;font-size:11px;line-height:1.6;flex-shrink:0}.head-note b{font-weight:500}.spark{font-size:58px;color:#7c9444;line-height:1}.source-toolbar{display:flex;justify-content:space-between;gap:15px;align-items:center;border-bottom:1px solid var(--line);padding:0 0 22px}.source-toolbar b{font-size:14px}.source-toolbar p{font-size:11px;color:var(--muted);margin-top:6px}.toolbar-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.button{border:0;border-radius:11px;min-height:43px;padding:12px 19px;font-size:12px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:14px}.primary{background:var(--ink);color:var(--white)}.primary:hover{background:#315340}.secondary{background:transparent;border:1px solid #ced6c9}.secondary:hover{background:#e9eddf}.wide{width:100%;justify-content:space-between}.text-button{border:0;background:none;font-size:11px;padding:8px 0;text-decoration:underline;text-underline-offset:4px;color:var(--muted)}input[type=date]{padding:8px;border:1px solid #ced6c9;background:transparent;border-radius:8px;font-size:11px;color:var(--ink);max-width:140px}.topics-layout{display:grid;grid-template-columns:1fr 1.04fr;gap:28px;margin-top:25px;align-items:start}.topic-list{display:grid;gap:14px}.topic-card{position:relative;display:flex;gap:15px;text-align:left;border:1px solid var(--line);border-radius:var(--radius);padding:23px 23px 23px 18px;background:#fafbf6;transition:.15s}.topic-card.selected{background:#eaf0d9;border-color:#a3b877;box-shadow:inset 3px 0 #8fa950}.topic-card:hover{border-color:#98ac7a;transform:translateY(-1px)}.topic-number{font-family:Georgia,serif;font-style:italic;color:#9baf79;font-size:22px;margin-top:24px}.mini-label{display:block;font-size:9px;font-weight:600;letter-spacing:1.3px;color:var(--muted)}.topic-card h2{font-size:21px;margin-top:11px;padding-right:10px}.topic-card p{font-size:12px;color:var(--muted);margin-top:6px}.topic-meta{display:flex;gap:8px;font-size:10px;align-items:center;color:var(--muted);margin-top:20px}.views{font-size:14px;font-weight:600;color:#446333}.card-arrow{position:absolute;right:19px;top:20px;color:#7f9274}.info-note{padding:18px 8px;font-size:11px}.info-note b{font-size:12px}.info-note p{color:var(--muted);margin:6px 0 10px}.info-note a{font-size:10px;color:var(--green);border-bottom:1px solid #a9b79b}.source-panel,.edit-panel{background:white;border:1px solid var(--line);border-radius:var(--radius);padding:24px}.panel-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:22px}.panel-heading .eyebrow{margin-bottom:0}.badge{font-size:10px;background:#f1eadb;color:#936d2d;padding:7px 9px;border-radius:7px;white-space:nowrap}.badge.ready{background:#e2eed5;color:#4b702e}.badge.source{color:#65815b;background:#f0f4e9}.media{background:#e8eade;border-radius:12px;overflow:hidden;min-height:150px;display:grid;place-items:center}.media img{display:block;max-height:240px;width:100%;object-fit:contain}.media-error{padding:35px;text-align:center;color:var(--muted);font-size:12px}.media-error span{display:block;margin-bottom:14px}.media-error button{padding:8px 15px;border:1px solid #a8b09d;border-radius:8px;background:transparent}.media-error[hidden]{display:none}.image-credit{text-align:right;font-size:9px;color:var(--muted);margin:8px 0 18px}.source-panel h2{font-size:26px;margin:18px 0 12px}.source-extract{font-size:12px;color:#657168;max-height:210px;overflow:auto;padding-right:7px;line-height:1.8}.source-links{display:flex;gap:18px;font-size:10px;margin:18px 0;border-bottom:1px solid var(--line);padding-bottom:22px;text-decoration:underline;text-underline-offset:4px}.recipe{display:flex;gap:14px;margin:20px 0 24px}.recipe>span{font-size:30px;color:#849c4d}.recipe b{font-size:12px}.recipe p{font-size:11px;color:var(--muted);margin-top:7px}.fine-print{font-size:10px;color:var(--muted);text-align:center;margin-top:12px}.pack-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.pack-card{display:flex;gap:22px;text-align:left;border:1px solid var(--line);background:#fff;border-radius:20px;overflow:hidden;padding:0}.pack-card:hover{border-color:#8b9f66}.pack-art{min-width:130px;background:var(--lime);display:flex;flex-direction:column;justify-content:center;padding:30px}.pack-art>span{font-size:88px;font-family:Georgia,serif;font-style:italic;line-height:1}.pack-art small{margin-top:18px;font-size:9px;line-height:1.6;letter-spacing:1px}.pack-content{padding:30px 20px 30px 0}.pack-content h2{margin:14px 0;font-size:22px}.pack-content p{font-size:11px;color:var(--muted)}.pack-open{display:block;margin-top:23px;font-size:11px;font-weight:600}.empty{text-align:center;padding:35px;color:var(--muted)}.empty h2,.empty h3{color:var(--ink);margin-bottom:10px}.empty button{margin-top:20px}.empty.large{padding:90px 20px;border:1px dashed #cad3bd;border-radius:20px}.empty.large>span{font-size:50px;display:block;color:#a8b980;margin-bottom:30px}.studio-head{padding-top:25px}.page-head.compact{padding:20px 0 30px}.compact h1{font-size:36px;letter-spacing:-1px}.compact p{font-size:11px}.quiz-tabs{display:flex;overflow-x:auto;border-bottom:1px solid var(--line);gap:10px}.quiz-tabs button{border:0;background:none;white-space:nowrap;padding:16px 13px 19px;font-size:11px;position:relative;display:flex;align-items:center;gap:7px}.quiz-tabs button.selected{border-bottom:3px solid var(--ink);font-weight:600}.quiz-tabs small{color:#99a58e;font-size:10px;margin-right:3px}.status-dot{width:5px;height:5px;display:inline-block;background:#cdb780;border-radius:50%}.status-dot.green{background:#7eab5f}.editor-toolbar{display:flex;align-items:center;justify-content:space-between;gap:15px;padding:28px 0}.editor-toolbar h2{font-size:21px}.editor-toolbar p{font-size:11px;color:var(--muted);margin-top:7px}.editor-layout{display:grid;grid-template-columns:.85fr 1.2fr;gap:25px;align-items:start}.question-list{display:grid;gap:11px}.question-card{text-align:left;background:#fafbf7;border:1px solid var(--line);border-radius:14px;padding:20px}.question-card.selected{border-color:#9aae79;background:#ebf0de}.question-card h3{font-size:13px;line-height:1.6;font-weight:500;margin:10px 0 14px}.question-meta{display:flex;justify-content:space-between;font-size:9px;color:var(--muted)}.edit-panel label{display:block;font-size:12px;font-weight:600;margin-bottom:10px}textarea{width:100%;min-height:112px;resize:vertical;border:1px solid #d1d9c9;background:#fafbf7;border-radius:10px;padding:14px;line-height:1.6;color:var(--ink)}.answers-heading{display:flex;justify-content:space-between;align-items:center;margin-top:24px}.answers-heading>span{font-size:10px;color:var(--muted)}.edit-answer{display:flex;align-items:center;gap:11px;margin:10px 0}.edit-answer input[type=radio]{accent-color:var(--green);width:17px;height:17px;flex-shrink:0}.edit-answer input:not([type=radio]){border:1px solid #d9dfd2;border-radius:9px;padding:12px;background:white;width:100%;min-width:0;font-size:12px;color:var(--ink)}.evidence{background:#f1f4e8;border:1px solid #e1e8d2;border-radius:12px;padding:18px;margin:24px 0;font-size:11px}.evidence p{margin:9px 0;color:#66765a}.evidence a{font-size:11px;text-decoration:underline;text-underline-offset:4px}.evidence details{margin-top:15px;color:var(--muted);font-size:10px}.evidence summary{cursor:pointer}.break{overflow-wrap:anywhere}.form-bottom{display:flex;justify-content:space-between;gap:20px;align-items:center}.form-bottom>span{font-size:10px;line-height:1.6;color:var(--muted);max-width:145px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}.metrics>div{background:#fff;border:1px solid var(--line);border-radius:18px;padding:26px}.metrics strong{display:block;font-size:38px;font-weight:500;letter-spacing:-1px;margin:17px 0 12px}.metrics strong small{font-size:20px}.metrics p{font-size:11px;color:var(--muted)}.adapt-rule{display:flex;gap:27px;background:#eaf0d9;border-radius:18px;padding:30px;margin:24px 0}.adapt-rule h2{margin-bottom:15px}.adapt-rule p{font-size:12px;color:#647453}.rule-steps{display:flex;gap:12px;flex-wrap:wrap;margin:17px 0}.rule-steps span{background:#fff9;border:1px solid #ced9bb;padding:9px;border-radius:8px;font-size:10px}.events{background:#fff;border:1px solid var(--line);border-radius:18px;padding:28px}.events h2{margin-bottom:25px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left;font-size:12px;white-space:nowrap}th{font-size:9px;color:var(--muted);letter-spacing:1px;text-transform:uppercase;padding-bottom:17px;font-weight:500}td{border-top:1px solid var(--line);padding:17px 10px 17px 0}td small{display:block;margin-top:5px;margin-left:17px;color:var(--muted)}.result-dot{display:inline-block;width:6px;height:6px;background:#98af67;border-radius:50%;margin-right:10px}.result-dot.no{background:#c18268}footer{margin-top:48px;padding:24px 0;border-top:1px solid var(--line);display:flex;justify-content:space-between;color:#8b9589;font-size:10px;gap:20px}#toast{position:fixed;bottom:25px;left:50%;transform:translate(-50%,20px);max-width:calc(100vw - 35px);padding:16px 24px;border-radius:12px;background:var(--ink);color:white;box-shadow:0 6px 30px #0002;z-index:40;opacity:0;pointer-events:none;font-size:12px;transition:.2s}#toast.show{opacity:1;transform:translate(-50%,0)}#toast.error{background:#87462c}.loading-overlay{position:fixed;inset:0;background:#f5f5efda;backdrop-filter:blur(7px);z-index:30;display:grid;place-items:center;text-align:center;padding:30px}.loading-overlay h2{font-size:25px;max-width:520px;margin:25px auto 13px}.loading-overlay p{font-size:12px;color:var(--muted)}.spinner{display:inline-block;width:40px;height:40px;border-radius:50%;border:2px solid #c2ceb0;border-top-color:var(--ink);animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}.player-shell{width:100%;background:#f6f5ef;min-height:100vh}.player-header{padding:25px 6%;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line)}.player-main{max-width:760px;width:100%;min-height:65vh;padding:45px 30px;margin:0 auto}.player-main .eyebrow{text-align:center;margin-bottom:35px}.play-progress{display:flex;justify-content:space-between;font-size:10px;color:var(--muted);margin-bottom:14px;gap:20px}.play-progress>span:first-child{font-weight:600;letter-spacing:1px;color:var(--ink)}progress{width:100%;height:4px;accent-color:#9bb653;display:block}progress::-webkit-progress-bar{background:#e1e4d6;border-radius:9px}progress::-webkit-progress-value{background:#99b44d}.play-question h1{font-size:34px;letter-spacing:-.8px;margin:38px 0 26px;text-align:center}.play-options{display:grid;gap:12px;margin:28px 0}.play-options button{display:flex;align-items:center;gap:18px;background:#fff;border:1px solid #dce1d4;border-radius:13px;text-align:left;padding:17px 20px;font-size:14px;line-height:1.5}.play-options button:hover{background:#eaf0d9;border-color:#a4b97c}.play-options button>span{width:28px;height:28px;display:grid;place-items:center;background:#f1f3eb;border-radius:7px;font-size:11px;color:#7a8e60;flex-shrink:0}.play-options button>b{margin-left:auto;font-weight:400;color:#9caa8d}.play-media img{height:230px;max-height:230px;object-fit:contain}.feedback-card{max-width:560px;margin:10px auto 60px;text-align:center}.feedback-card h1{font-size:40px;margin:22px 0}.feedback-card .evidence{text-align:left}.feedback-icon{width:70px;height:70px;margin:auto;border-radius:50%;display:grid;place-items:center;font-size:36px;background:#e0edb6;color:#4b732a}.feedback-icon.bad{background:#f1e2d7;color:#a56c4c}.adapt-hint{font-size:11px;color:var(--muted);margin:25px 0}.player-shell footer{margin:20px 6%}.result-screen{text-align:center}.result-star{font-size:70px;color:#8ea64d;line-height:1;margin-bottom:20px}.result-screen h1{font-size:42px}.score{font-size:90px;line-height:1.4;letter-spacing:-5px;font-weight:500}.score span{font-size:40px;letter-spacing:-1px;color:#a9b196}.result-screen>p:not(.score){font-size:12px;color:var(--muted)}.result-actions{display:flex;justify-content:center;gap:12px;margin:30px 0 40px;flex-wrap:wrap}.result-breakdown{text-align:left}.result-breakdown details{background:white;border:1px solid var(--line);border-radius:12px;padding:20px;margin-bottom:12px;font-size:12px}.result-breakdown summary{cursor:pointer;line-height:1.7}.result-breakdown summary span{color:#8ba34c;font-size:16px;margin-right:7px}.result-breakdown p{margin:15px 0}.result-breakdown a{font-size:10px;text-decoration:underline}.boot-error{margin:auto;padding:30px}.boot-error h1{margin-bottom:20px}.boot-error button{margin-top:20px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}[hidden]{display:none!important}
@media(min-width:1550px){main{padding-left:60px;padding-right:60px}.topics-layout{gap:40px}.topic-card{padding:30px}.source-panel{padding:30px}}@media(max-width:1200px){.sidebar{width:210px;padding:30px 18px}main{margin-left:210px;width:calc(100% - 210px);padding:0 25px}.head-note{display:none}.source-toolbar{align-items:flex-start;flex-direction:column}.topics-layout{gap:18px}.topic-card{padding:20px 16px;gap:9px}.topic-card h2{font-size:18px}.topic-number{font-size:18px}.source-panel,.edit-panel{padding:20px}.editor-toolbar{align-items:flex-start;flex-direction:column}.pack-grid{grid-template-columns:1fr}.metrics{gap:10px}.metrics>div{padding:22px 18px}.metrics strong{font-size:29px}.form-bottom{align-items:flex-start;flex-direction:column}.form-bottom>span{max-width:none}.form-bottom .button{width:100%}.quiz-tabs button{padding-left:8px;padding-right:8px}}@media(max-width:800px){#app{display:block}.sidebar{position:static;width:100%;height:auto;padding:18px 20px;gap:18px}.brand{font-size:25px}.brand-mark{width:33px;height:33px;font-size:29px;border-radius:10px}.sidebar-caption,.sidebar-bottom{display:none}.sidebar nav{display:flex;gap:8px}.sidebar nav button{padding:10px;font-size:11px;flex:1;justify-content:center}.sidebar nav button span{font-size:15px}.sidebar nav small{display:none}main{margin:0;width:100%;padding:0 22px}.topbar{height:60px;font-size:8px}.page-head{padding:30px 0 26px;align-items:flex-start}.page-head h1{letter-spacing:-1px}.page-head p{font-size:12px}.topics-layout{grid-template-columns:1fr}.topic-list{grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.topic-card{padding:15px 12px}.topic-number,.card-arrow{display:none}.topic-card h2{font-size:15px;letter-spacing:-.2px;padding:0}.topic-card .mini-label{font-size:7px;letter-spacing:.4px}.topic-card p{font-size:10px}.topic-meta{display:block;margin-top:12px}.topic-meta>span:last-child{display:block;margin-top:4px;font-size:8px}.views{font-size:12px}.topic-list .info-note{grid-column:1/-1;padding:10px 3px}.source-panel{padding:23px}.source-panel .media img{height:200px}.source-extract{max-height:none}.editor-layout{grid-template-columns:1fr}.question-list{display:flex;overflow:auto;padding-bottom:8px}.question-card{min-width:220px;max-width:220px}.question-list .info-note{display:none}.compact h1{font-size:30px}.page-head.compact{flex-direction:column;gap:20px}.metrics{grid-template-columns:1fr}.metrics>div{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:5px}.metrics strong{text-align:right;grid-row:1/3;grid-column:2;margin:0}.metrics p{font-size:10px}.adapt-rule{padding:23px;gap:15px}.adapt-rule .spark{font-size:35px}.adapt-rule h2{font-size:20px}.events{padding:22px 18px}.page-head:has([data-act=reset]){flex-direction:column;gap:20px}footer{font-size:9px;margin-top:30px}.player-header{padding:20px}.player-main{padding:30px 22px}.play-question h1{font-size:28px}.player-header .text-button{font-size:10px}.player-main .eyebrow{line-height:1.7}.play-options button{font-size:13px;padding:14px}.result-screen h1{font-size:34px}.feedback-card h1{font-size:34px}}@media(max-width:420px){main{padding:0 16px}.topic-list{grid-template-columns:1fr}.topic-card{padding:16px;display:block}.topic-card h2{font-size:19px}.topic-card p{font-size:11px}.topic-meta{display:flex;align-items:center;gap:10px}.topic-meta>span:last-child{display:inline;font-size:9px;margin:0}.topic-card .mini-label{font-size:8px}.toolbar-actions{gap:9px}.toolbar-actions .button{font-size:10px;padding:10px 12px}.sidebar nav button{font-size:10px;gap:5px}.sidebar nav button span{display:none}.source-links{gap:12px;font-size:9px}.answers-heading>span{font-size:9px}.pack-art{min-width:92px;padding:20px}.pack-art>span{font-size:62px}.pack-card{gap:15px}.pack-content{padding-right:15px}.pack-content h2{font-size:19px}h1{font-size:34px}.player-main{padding:25px 16px}.play-progress{font-size:9px}.player-shell footer{flex-direction:column}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}
EOF
go test ./...
go vet ./...
node --check web/app.js
````


## 8. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
p=Path('sources.go');s=p.read_text();s=s.replace('out = append(out, asTopic(s, a.Views, a.Rank, "2026-12-06", "snapshot"))','t := asTopic(s, a.Views, a.Rank, "2026-12-06", "snapshot")\n\t\t\t\tt.Image = "/portrait-" + s.ID + ".jpg"\n\t\t\t\tout = append(out, t)');p.write_text(s)
p=Path('main.go');s=p.read_text().replace('Title: q.Title,','Title: q.Title,')
# Show the topic in the dedicated player as well as in the editor.
s=s.replace('s := &Session{ID:', 'topicTitle := ""\n\t\t\tfor _, p := range st.Packs { for _, quiz := range p.Quizzes { if quiz.ID == q.ID { topicTitle = p.Topic.Title } } }\n\t\t\ts := &Session{ID:').replace('Title: q.Title, Version:', 'Title: q.Title + " · " + topicTitle, Version:')
p.write_text(s)
p=Path('generate.go');s=p.read_text().replace('"Детали биографии"','"Связи и детали"')
pos=s.index('\n}\n\nfunc shuffle')
s=s[:pos]+'''
 {"P136", "Жанр", "Какой жанр указан в Wikidata?", 2, []option{{"Q157443", "комедия"}, {"Q471839", "научная фантастика"}, {"Q130232", "драма"}, {"Q200092", "фильм ужасов"}, {"Q93204", "документальный фильм"}}},
 {"P364", "Язык оригинала", "Какой язык оригинала указан в Wikidata?", 2, []option{{"Q1860", "английский"}, {"Q150", "французский"}, {"Q188", "немецкий"}, {"Q7737", "русский"}, {"Q5287", "японский"}}},
 {"P86", "Композитор", "Кто указан как композитор?", 3, []option{{"Q76364", "Ханс Циммер"}, {"Q131285", "Джон Уильямс"}, {"Q229219", "Дэнни Эльфман"}, {"Q38337", "Эннио Морриконе"}}},''' +s[pos:]
p.write_text(s)
PY
python3 - <<'PY'
import json,subprocess
for s in json.load(open('data/summaries.json')):
 subprocess.run(['curl','--fail','-sSL','--max-time','30',s['thumbnail']['source'],'-o','web/portrait-'+s['wikibase_item']+'.jpg'],check=True)
PY
gofmt -w *.go
GOCACHE=/tmp/quiz-go-cache go test ./...
GOCACHE=/tmp/quiz-go-cache go vet ./...
````


## 9. Создание или правка файлов

````sh
cat > main_test.go <<'EOF'
package main

import (
 "bytes"
 "context"
 "encoding/json"
 "io"
 "net/http"
 "net/http/httptest"
 "os"
 "path/filepath"
 "sync"
 "testing"
)
func setup(t *testing.T)(*App,string){t.Helper();path:=filepath.Join(t.TempDir(),"state.json");st,err:=newStore(path);if err!=nil{t.Fatal(err)};return &App{st,Sources{http.DefaultClient}},path}
func request(t *testing.T,a *App,method,path string,body any)map[string]any{t.Helper();b,_:=json.Marshal(body);w:=httptest.NewRecorder();a.routes().ServeHTTP(w,httptest.NewRequest(method,path,bytes.NewReader(b)));if w.Code>=400{t.Fatalf("%s %s: %d %s",method,path,w.Code,w.Body.String())};var out map[string]any;if err:=json.Unmarshal(w.Body.Bytes(),&out);err!=nil{t.Fatal(err)};return out}
func generateFixture(t *testing.T,a *App)Pack{t.Helper();out:=request(t,a,"POST","/api/generate",map[string]string{"topicId":a.store.state.Topics[0].ID});b,_:=json.Marshal(out);var p Pack;_ = json.Unmarshal(b,&p);return p}
func TestFiveQuizzesAndPlayableMechanics(t *testing.T){
 a,_:=setup(t);p:=generateFixture(t,a);if len(p.Quizzes)!=5{t.Fatal("expected exactly five quizzes")};seen:=map[string]bool{};imageSeen:=false
 for _,q:=range p.Quizzes{if q.Status!="draft"||len(q.Questions)<4{t.Fatal("invalid generated quiz")};seen[q.Title]=true
  for _,x:=range q.Questions{if err:=validateQuestion(x);err!=nil{t.Fatal(err)};if x.Evidence.URL==""||x.Evidence.Value==""{t.Fatal("lost provenance")};if x.Kind=="image"{imageSeen=true}}
  session:=request(t,a,"POST","/api/quizzes/"+q.ID+"/start",nil)
  for i:=0;i<4;i++{current:=session["current"].(map[string]any);if _,ok:=current["correct"];ok{t.Fatal("answer leaked in active question")};id:=current["id"].(string);correct:=-1;for _,x:=range q.Questions{if x.ID==id{correct=x.Correct}};session=request(t,a,"POST","/api/sessions/"+session["id"].(string)+"/answer",map[string]any{"questionId":id,"choice":correct})}
  if session["score"]!=float64(4)||session["finished"]!=true{t.Fatal("scoring failed",session)}
 }
 if len(seen)!=5||!imageSeen{t.Fatal("missing variety")}
}
func TestEditingReadinessVersionAndRestart(t *testing.T){
 a,path:=setup(t);p:=generateFixture(t,a);q:=p.Quizzes[0];x:=q.Questions[0]
 request(t,a,"POST","/api/quizzes/"+q.ID+"/ready",nil)
 old:=request(t,a,"POST","/api/quizzes/"+q.ID+"/start",nil)
 request(t,a,"PUT","/api/quizzes/"+q.ID+"/questions/"+x.ID,map[string]any{"prompt":"Отредактированный вопрос для проверки сохранения?","options":x.Options,"correct":x.Correct,"version":1})
 got,_:=findQuiz(&a.store.state,q.ID);if got.Status!="draft"||got.Version!=2||!got.Questions[0].Edited{t.Fatal("edit did not invalidate readiness")};if got.Questions[0].Evidence!=x.Evidence{t.Fatal("editor changed source evidence")}
 if a.store.state.Sessions[old["id"].(string)].Bank[0].Prompt!=x.Prompt{t.Fatal("running session changed retroactively")}
 newer:=request(t,a,"POST","/api/quizzes/"+q.ID+"/start",nil);if newer["version"]!=float64(2){t.Fatal("new version not used")};if a.store.state.Sessions[newer["id"].(string)].Bank[0].Prompt==x.Prompt{t.Fatal("edit absent in next session")}
 restarted,err:=newStore(path);if err!=nil{t.Fatal(err)};restored,_:=findQuiz(&restarted.state,q.ID);if restored.Questions[0].Prompt!=got.Questions[0].Prompt{t.Fatal("edit not persisted")}
 w:=httptest.NewRecorder();b,_:=json.Marshal(map[string]any{"prompt":x.Prompt,"options":x.Options,"correct":0,"version":1});a.routes().ServeHTTP(w,httptest.NewRequest("PUT","/api/quizzes/"+q.ID+"/questions/"+x.ID,bytes.NewReader(b)));if w.Code!=400{t.Fatal("stale edit accepted")}
}
func TestAdaptationReplayResetAndPersistence(t *testing.T){
 a,path:=setup(t);p:=generateFixture(t,a);q:=p.Quizzes[0];s:=request(t,a,"POST","/api/quizzes/"+q.ID+"/start",nil);current:=s["current"].(map[string]any);id:=current["id"].(string);var x Question;for _,v:=range q.Questions{if v.ID==id{x=v}}
 payload:=map[string]any{"questionId":id,"choice":(x.Correct+1)%len(x.Options)};endpoint:="/api/sessions/"+s["id"].(string)+"/answer"
 request(t,a,"POST",endpoint,payload);request(t,a,"POST",endpoint,payload)
 if a.store.state.Adaptation.Count!=1{t.Fatal("duplicate answer learned twice")};if a.store.state.Adaptation.Ability<.449||a.store.state.Adaptation.Ability>.451{t.Fatal("wrong EWMA")}
 restarted,err:=newStore(path);if err!=nil{t.Fatal(err)};if restarted.state.Adaptation.Count!=1{t.Fatal("learning lost after restart")}
 request(t,a,"POST","/api/adaptation/reset",nil);if a.store.state.Adaptation.Ability!=.6||len(a.store.state.Packs)!=1{t.Fatal("reset erased content or didn't reset ability")}
 if target(.3)!=1||target(.6)!=2||target(.8)!=3{t.Fatal("thresholds")}
 // Route changes with the same bank when the target changes.
 bank:=[]Question{{ID:"easy",Difficulty:1},{ID:"hard",Difficulty:3},{ID:"medium",Difficulty:2}};sess:=&Session{Bank:bank}
 if chooseNext(sess,.3)!="easy"||chooseNext(sess,.8)!="hard"{t.Fatal("adaptation has no actual effect")}
}
func TestConcurrentDuplicateAnswer(t *testing.T){a,_:=setup(t);p:=generateFixture(t,a);q:=p.Quizzes[0];s:=request(t,a,"POST","/api/quizzes/"+q.ID+"/start",nil);id:=s["current"].(map[string]any)["id"].(string);b,_:=json.Marshal(map[string]any{"questionId":id,"choice":0});handler:=a.routes();var wg sync.WaitGroup;for i:=0;i<5;i++{wg.Add(1);go func(){defer wg.Done();w:=httptest.NewRecorder();handler.ServeHTTP(w,httptest.NewRequest("POST","/api/sessions/"+s["id"].(string)+"/answer",bytes.NewReader(b)));if w.Code!=200{t.Errorf("duplicate should be idempotent: %d",w.Code)}}()};wg.Wait();if a.store.state.Adaptation.Count!=1{t.Fatal("race counted duplicate")}}
type roundTrip func(*http.Request)(*http.Response,error)
func(f roundTrip)RoundTrip(r *http.Request)(*http.Response,error){return f(r)}
func TestSourceFailureDoesNotCreatePartialPack(t *testing.T){a,_:=setup(t);a.sources.Client=&http.Client{Transport:roundTrip(func(r *http.Request)(*http.Response,error){return &http.Response{StatusCode:503,Body:io.NopCloser(bytes.NewBufferString("unavailable")),Header:http.Header{}},nil})};topic:=a.store.state.Topics[0];topic.Mode="live";_,err:=a.sources.generate(context.Background(),topic,a.store.state.Topics);if err==nil{t.Fatal("failure hidden")};if len(a.store.state.Packs)!=0{t.Fatal("partial pack")};generateFixture(t,a)}
func TestFailedSaveRollsBackMutation(t *testing.T){a,_:=setup(t);file:=filepath.Join(t.TempDir(),"file");if err:=os.WriteFile(file,[]byte("x"),0600);err!=nil{t.Fatal(err)};a.store.path=filepath.Join(file,"state.json");err:=a.store.transaction(func(s *State)error{s.Adaptation.Ability=.99;return nil});if err==nil||a.store.state.Adaptation.Ability!=.6{t.Fatal("mutation survived failed save")}}
func TestCrossOriginWriteAndInvalidAnswer(t *testing.T){a,_:=setup(t);w:=httptest.NewRecorder();r:=httptest.NewRequest("POST","/api/adaptation/reset",nil);r.Header.Set("Origin","https://untrusted.example");a.routes().ServeHTTP(w,r);if w.Code!=403{t.Fatal("cross-origin write accepted")};p:=generateFixture(t,a);s:=request(t,a,"POST","/api/quizzes/"+p.Quizzes[0].ID+"/start",nil);b,_:=json.Marshal(map[string]any{"questionId":"fabricated","choice":999});w=httptest.NewRecorder();a.routes().ServeHTTP(w,httptest.NewRequest("POST","/api/sessions/"+s["id"].(string)+"/answer",bytes.NewReader(b)));if w.Code!=400||a.store.state.Adaptation.Count!=0{t.Fatal("invalid answer changed learning")}}
EOF
gofmt -w *.go
GOCACHE=/tmp/quiz-go-cache go test -race ./...
GOCACHE=/tmp/quiz-go-cache go vet ./...
node --check web/app.js
````


## 10. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
p=Path('generate.go');s=p.read_text();s=s.replace('"math/rand"','"math/rand"\n "sort"')
s=s.replace('''		for k := 0; k < len(bank); k++ {
			b := bank[(k+n)%len(bank)]''','''		// Each editorial angle gets a different subset, not merely shuffled options.
		pool := append([]Question{}, bank...)
		sort.SliceStable(pool, func(i, j int) bool {
			if n == 0 { return pool[i].Difficulty < pool[j].Difficulty }
			if n == 1 { return pool[i].Difficulty > pool[j].Difficulty }
			return stableSeed(title+pool[i].ID) < stableSeed(title+pool[j].ID)
		})
		limit := 5
		if n == 2 || n == 4 { limit = 6 }
		if n == 3 { limit = 4 }
		if len(pool) < limit { limit = len(pool) }
		for k, b := range pool[:limit] {''')
s=s.replace('valid := k%2 == 0','valid := (k+n)%3 != 0')
s=s.replace('// Every bank is distinct in ordering, wording or mechanics. Facts stay unchanged.','// Banks may share facts, but subsets and mechanics differ. Facts stay unchanged.')
p.write_text(s)
p=Path('web/app.js');s=p.read_text();s=s.replace('async function run(label,fn){if(busy)return;busy=true;','''function clearOperationError(){document.getElementById('operation-error')?.remove();}
function operationError(label,fn,message){
 clearOperationError();const box=document.createElement('section');box.id='operation-error';box.setAttribute('role','alert');
 box.innerHTML=`<b>Не завершено: ${esc(label)}</b><p>${esc(message)}</p><div><button class="button secondary" id="retry-operation">Повторить</button><button class="text-button" id="dismiss-operation">Закрыть</button></div>`;
 document.body.append(box);box.querySelector('#retry-operation').onclick=()=>run(label,fn);box.querySelector('#dismiss-operation').onclick=clearOperationError;
}
async function run(label,fn){if(busy)return;clearOperationError();busy=true;''')
s=s.replace('catch(e){toast(e.message,true);}finally','catch(e){operationError(label,fn,e.message);}finally')
p.write_text(s)
p=Path('web/style.css');s=p.read_text()+'''\n#operation-error{position:fixed;right:24px;bottom:24px;z-index:45;max-width:480px;background:#fff8f1;border:1px solid #d0a58c;border-radius:15px;padding:23px;box-shadow:0 10px 40px #0002;color:#76472e}#operation-error>b{font-size:14px;line-height:1.6}#operation-error p{font-size:12px;margin:10px 0 18px}#operation-error>div{display:flex;gap:20px}@media(max-width:550px){#operation-error{right:14px;left:14px;bottom:14px;padding:18px}}\n''';p.write_text(s)
PY
gofmt -w generate.go
GOCACHE=/tmp/quiz-go-cache go test -race ./...
GOCACHE=/tmp/quiz-go-cache go vet ./...
node --check web/app.js
````


## 11. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
import json
credits=json.loads(Path('data/media-credits.json').read_text())
lines=['# Источники и атрибуция\n','Срез получен 8 декабря 2026 года. Рейтинг — за 6 декабря 2026 года.\n','## Данные\n','- `data/top.json`: реальный ответ Wikimedia Analytics, en.wikipedia/all-access/2026/12/06.\n- `data/summaries.json`: Wikipedia REST summary для Amanda Seyfried, Michael Caine, Ansel Adams.\n- `data/Q*.json`: сохранённые Wikidata EntityData; `data/labels.json`: подписи первых поддерживаемых значений.\n','Wikidata — CC0. Тексты Wikipedia — CC BY-SA 4.0; авторы и история изменений доступны на странице соответствующей статьи. Выдержки сохранены без перевода и редактирования.\n','## Фотографии\n']
for c in credits:
 lines.append(f"### {c['title']}\n\nЛокальный файл: `{c['file']}`.\n\nАвтор: {c['author']}.\n\n[Исходная страница файла]({c['source']}) · [{c['license']}]({c['licenseURL']}).\n\nКопия thumbnail без дополнительной обработки. Credit: {c['credit']}.\n")
lines.append('## Живые источники\n\nПри обновлении новые источники отображаются напрямую в редакторе. Ссылка на Wikimedia Commons позволяет проверить автора и лицензию перед использованием. Если API вернул изображение из локального Wikipedia (не Commons), автоматически подтверждённой свободной лицензии у него нет; для публичного использования необходима отдельная проверка.\n')
Path('docs/SOURCES.md').write_text('\n'.join(lines))
p=Path('web/app.js');s=p.read_text();s=s.replace("if(act==='refresh'){const date=$('#feed-date').value;await run('Загружаем рейтинг и материалы Wikimedia',async()=>{await api", "if(act==='refresh'){await run('Загружаем рейтинг и материалы Wikimedia',async()=>{const date=$('#feed-date').value;await api");p.write_text(s)
PY
GOCACHE=/tmp/quiz-go-cache go test -race ./...
GOCACHE=/tmp/quiz-go-cache go vet ./...
node --check web/app.js
wc -l docs/AI_IMPLEMENTATION_LOG.md
rg -n 'gho_|token|password|918|daniil.isaverdov|Каренович|\.codex/' docs/AI* || true
````


## 12. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
p=Path('model.go');s=p.read_text().replace('`json:"time"\n "unicode/utf8"`','`json:"time"`');p.write_text(s)
p=Path('sources.go');s=p.read_text();start=s.index('func imagePage(');end=s.index('\nfunc asTopic',start)
s=s[:start]+'''func imagePage(s Summary) string {
 u, err := url.Parse(s.OriginalImage.Source)
 if err != nil { return s.ContentURLs.Desktop.Page }
 parts := strings.Split(u.Path, "/")
 if len(parts) < 2 { return s.ContentURLs.Desktop.Page }
 filename := parts[len(parts)-1]
 if strings.Contains(u.Path, "/thumb/") && len(parts)>2 { filename = parts[len(parts)-2] }
 host := "commons.wikimedia.org"
 if strings.Contains(u.Path, "/wikipedia/en/") { host = "en.wikipedia.org" }
 return "https://" + host + "/wiki/File:" + filename
}
''' + s[end:]
s=s.replace('t.Image = "/portrait-" + s.ID + ".jpg"','t.Image = "/portrait-" + s.ID + ".jpg"\n if s.ID=="Q123351" { t.Image="/portrait-"+s.ID+".png" }');p.write_text(s)
p=Path('main.go');s=p.read_text().replace("img-src 'self' https://upload.wikimedia.org;", "img-src 'self' https://upload.wikimedia.org https://thumb.wikimedia.org;");p.write_text(s)
p=Path('web/portrait-Q123351.jpg');p.rename(p.with_suffix('.png'))
p=Path('web/app.js');s=p.read_text();s=s.replace("if(act==='refresh'){const date=$('#feed-date').value;await run('Загружаем рейтинг и материалы Wikimedia',async()=>{await api", "if(act==='refresh'){await run('Загружаем рейтинг и материалы Wikimedia',async()=>{const date=$('#feed-date').value;await api");p.write_text(s)
PY
python3 - <<'PY'
import json,urllib.parse,subprocess,pathlib,re
ss=json.load(open('data/summaries.json'));rows=[]
for s in ss:
 u=urllib.parse.urlparse(s['originalimage']['source']);parts=u.path.split('/');filename=parts[-2] if '/thumb/' in u.path else parts[-1]
 title='File:'+urllib.parse.unquote(filename)
 query=urllib.parse.urlencode(dict(action='query',format='json',prop='imageinfo',iiprop='extmetadata',redirects='1',titles=title))
 b=subprocess.check_output(['curl','--fail','-sSL','--max-time','25','-A','QuizFoundry/1.0 educational-prototype','https://commons.wikimedia.org/w/api.php?'+query])
 data=json.loads(b);e=next(iter(data['query']['pages'].values()))['imageinfo'][0]['extmetadata']
 clean=lambda k:re.sub('<[^>]+>','',e.get(k,{}).get('value',''))
 ext='.png' if s['wikibase_item']=='Q123351' else '.jpg'
 rows.append(dict(file='web/portrait-'+s['wikibase_item']+ext,title=s['title'],source='https://commons.wikimedia.org/wiki/'+urllib.parse.quote(title,safe=':'),author=clean('Artist'),license=clean('LicenseShortName'),licenseURL=clean('LicenseUrl'),credit=clean('Credit')))
pathlib.Path('data/media-credits.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
lines=['# Источники и атрибуция\n','Срез получен 8 декабря 2026 года. Рейтинг — за 6 декабря 2026 года.\n','## Данные\n','- `data/top.json`: реальный ответ Wikimedia Analytics, en.wikipedia/all-access/2026/12/06.\n- `data/summaries.json`: Wikipedia REST summary для Amanda Seyfried, Michael Caine, Ansel Adams.\n- `data/Q*.json`: сохранённые Wikidata EntityData; `data/labels.json`: подписи поддерживаемых значений.\n','Wikidata — CC0. Тексты Wikipedia — CC BY-SA 4.0; авторы и история изменений доступны на странице соответствующей статьи. Выдержки сохранены без перевода и редактирования.\n','## Фотографии\n']
for c in rows:
 lines.append(f"### {c['title']}\n\nЛокальный файл: `{c['file']}`.\n\nАвтор: {c['author']}.\n\n[Исходная страница файла]({c['source']}) · [{c['license']}]({c['licenseURL']}).\n\nКопия thumbnail без дополнительной обработки. Credit: {c['credit']}.\n")
lines.append('## Живые источники\n\nСтраница файла позволяет проверить автора и лицензию. Если изображение загружено в локальный раздел Wikipedia, а не Commons, свободная лицензия автоматически не подтверждается; перед публичным использованием требуется проверка.\n')
pathlib.Path('docs/SOURCES.md').write_text('\n'.join(lines));print([(r['title'],r['license']) for r in rows])
PY
gofmt -w *.go
GOCACHE=/tmp/quiz-go-cache go test -race ./...
GOCACHE=/tmp/quiz-go-cache go vet ./...
node --check web/app.js
````


## 13. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
p=Path('scripts/capture_sources.py');s=p.read_text();s=s.replace("(ROOT/'summaries.json').write_text(json.dumps(ss,ensure_ascii=False,indent=2))", """(ROOT/'summaries.json').write_text(json.dumps(ss,ensure_ascii=False,indent=2))
 for summary in ss:
  ext='.png' if summary['wikibase_item']=='Q123351' else '.jpg'
  dest=ROOT.parent/'web'/('portrait-'+summary['wikibase_item']+ext)
  subprocess.run(['curl','--fail','-sSL','--max-time','30',summary['thumbnail']['source'],'-o',str(dest)],check=True)""")
p.write_text(s)
PY
cat > docs/VALIDATION.md <<'EOF'
# Проверка прототипа

8 декабря 2026 года. Локально: macOS / Go 1.27.1. Модуль совместим с Go 1.23+.

## Автоматические проверки

- `go test -race ./...` — успешно.
- `go vet ./...` — успешно.
- `node --check web/app.js` — успешно.

Сквозные тесты используют HTTP router и реальный JSON-файл в отдельной временной папке. Проверяются: пять генерируемых викторин, прохождение каждой, результат 4/4 при верных ответах, отсутствие правильного ответа в активном игровом вопросе, ссылки на источники, редакторская правка и смена версии, сброс готовности, стабильность уже начатой сессии, восстановление правок и адаптации после перезапуска, расчёт EWMA, фактическая смена выбора вопроса, сброс только адаптации, идемпотентные и конкурентные повторы ответа, отказ источника и повтор с доступным источником, ошибка записи и откат, невалидные ответы, запрет межсайтовой записи, правильная ссылка на оригинальный файл для thumbnail.

Внешний API в unit-тестах не вызывается. Реальный рейтинг и материалы отдельно получены через Wikimedia API, а исходные ответы сохранены в `data/`.

## Наблюдавшийся браузерный сценарий

- Выбор Amanda Seyfried из реального сохранённого рейтинга.
- Генерация пяти черновиков, просмотр разных вкладок и источников вопросов.
- Визуальный раунд: изображение → верный ответ → средний вопрос → верный ответ → сложный вопрос → ошибка → средний вопрос → верный ответ.
- Результат **3/4**, разбор и журнал сигналов: 60% → 70% → 77,5% → 58,1% → 68,6%.
- Правка вопроса о годе рождения: «В каком году родилась Аманда Сейфрид?», сохранение версии 2 и отдельное подтверждение готовности.
- Узкий экран **390×844**: навигация, обзор тем и редактор; горизонтального переполнения страницы нет (измеренная ширина документа 375 px при viewport 390 px, с учётом scrollbar), вкладки и банк имеют собственную прокрутку.
- Обновление реального рейтинга за 2026-12-06: загружены восемь тем, в интерфейсе режим обозначен как данные API.

Скриншоты: `docs/screenshots/`. Старый демонстрационный набор сохраняет версию исходной генерации; новые наборы используют уточнённые подборки фактов. Автоматические проверки относятся к текущему коду.

Удалённый CI настроен; его успешность следует проверять по реальному запуску после push, а не выводить из локального результата.
EOF
cat > docs/SUBMISSION.md <<'EOF'
# Текст для сдачи

Выполнил второй кейс — «Фабрика опросников».

Прототип получает популярные темы и реальные материалы Wikimedia, создаёт пять викторин с разными подборками и механиками, позволяет редактировать вопросы и отмечать готовность. Есть отдельный игровой экран с результатом и прозрачная адаптация сложности по ответам. У каждого вопроса можно проверить источник факта.

Для проверки нужны только Go 1.23+ и браузер. Платных API и ключей нет; приложен реальный демо-срез, который работает без сети. Генератор в runtime использует структурированные факты и шаблоны; Codex применял при реализации и проверке, история приложена.

В README — запуск, сценарий проверки, архитектура, правила адаптации, данные, ограничения и ссылки на скриншоты. Автоматические тесты, race detector, go vet и проверка синтаксиса JS прошли локально.

Ссылку на репозиторий добавить после публикации. Форму работодателя автоматически не отправляли.
EOF
GOCACHE=/tmp/quiz-go-cache go test -race ./... && GOCACHE=/tmp/quiz-go-cache go vet ./... && node --check web/app.js
python3 - <<'PY'
from pathlib import Path
import re
files=[p for p in Path('.').rglob('*') if p.is_file() and 'var' not in p.parts and p.suffix in {'.go','.js','.md','.py','.json','.yml'}]
findings=[]
for p in files:
 s=p.read_text()
 for label,pattern in [('github-token',r'gh[pousr]_[A-Za-z0-9]{20,}'),('private-key',r'BEGIN (?:RSA |OPENSSH )?PRIVATE KEY'),('private-email',r'daniil\.isaverdov@gmail\.com'),('private-phone',r'918[ -]?766')]:
  if re.search(pattern,s):findings.append((str(p),label))
print('Sensitive-content scan:',findings)
PY
````


## 14. Создание или правка файлов

````sh
python3 - <<'PY'
from pathlib import Path
p=Path('docs/SUBMISSION.md');s=p.read_text().replace('Ссылку на репозиторий добавить после публикации. Форму работодателя автоматически не отправляли.','Репозиторий: https://github.com/mrDisa/quiz-factory\n\nФорму работодателя автоматически не отправляли.');p.write_text(s)
PY
node --check web/app.js
GOCACHE=/tmp/quiz-go-cache go test -race ./... && GOCACHE=/tmp/quiz-go-cache go vet ./...
git add web docs/SUBMISSION.md
git commit -m 'Format frontend sources and add submission repository link'
git push
````
