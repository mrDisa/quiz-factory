"""Export only visible messages about this task, never internal reasoning or past job chats.
Usage: python3 scripts/export_ai_history.py /path/to/session.jsonl
"""
import json,re,sys,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
parts=['# История работы с AI\n\nЭкспорт видимых сообщений текущего задания из Codex. '+
       'Порядок хронологический. Внутренние рассуждения, системные инструкции, прежняя '+
       'переписка о поиске работы и личные данные не включены. Служебные вызовы и ответы '+
       'инструментов не включены; поэтому это частичная история, а не полный экспорт. '+
       'Исходный код и проверки находятся в репозитории.\n']
started=False
for line in open(sys.argv[1]):
 row=json.loads(line);p=row.get('payload',{})
 if row.get('type')!='response_item' or p.get('type')!='message':continue
 role=p.get('role')
 if role not in ('user','assistant'):continue
 text='\n'.join(c.get('text','') for c in p.get('content',[]))
 if role=='user' and 'Давай второе задание выберем' in text:
  started=True;text='сделаем?\n\nДавай второе задание выберем'
 if not started:continue
 if role=='user' and ('environment_context' in text or 'send_user_message' in text):continue
 if role=='assistant' and text.startswith('::browser-complete'):continue
 text=re.sub(r'/(?:Users|var/folders|private/var)/[^\s"<>]+','[локальный путь]',text)
 if text.strip():parts.append(f"\n## {len(parts)}. {'Пользователь' if role=='user' else 'Codex'}\n\n{text}\n")
(root/'docs/AI_HISTORY.md').write_text('\n'.join(parts))
print('Exported',len(parts)-1,'visible messages')

# Code-writing tool calls are assistant output too; keep those verbatim, without unrelated reads.
started=False
blocks=['# Код, созданный с AI\n\nДополнение к AI_HISTORY.md: реальные вызовы создания и правок файлов, в порядке выполнения. '
        'Служебные результаты и внутренние рассуждения не включены. Пути к рабочей папке заменены.\n']
for line in open(sys.argv[1]):
 row=json.loads(line);p=row.get('payload',{})
 if p.get('role')=='user' and 'Давай второе задание выберем' in str(p):started=True
 if not started or row.get('type')!='response_item':continue
 if p.get('type')=='custom_tool_call' and p.get('name')=='exec':
  code=p.get('input','')
  if ('cat >' in code or '.write_text(' in code) and 'export_ai_history.py' not in code and 'rollout-' not in code:
   commands=re.findall(r'cmd:\s*("(?:\\.|[^"\\])*")',code)
   if commands:
    code='\n\n'.join(json.loads(c) for c in commands)
   code=code.replace('/Users/disa/Documents/Codex/2026-12-07/new-chat','[workspace]')
   code=re.sub(r'/(?:Users/disa|var/folders|private/var)/[^\s\"<>]+','[локальный путь]',code)
   blocks.append(f"\n## {len(blocks)}. Создание или правка файлов\n\n````sh\n{code}\n````\n")
(root/'docs/AI_IMPLEMENTATION_LOG.md').write_text('\n'.join(blocks))
print('Exported',len(blocks)-1,'implementation calls')
