const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const context = vm.createContext({
  document: { addEventListener() {} },
  sessionStorage: {
    getItem() {
      return null;
    },
    setItem() {},
  },
  render() {},
  toast() {},
});
vm.runInContext(fs.readFileSync("web/creation.js", "utf8"), context);
const questions = Array.from({ length: 4 }, (_, i) => ({
  prompt: `Какой ответ подходит к вопросу ${i + 1}?`,
  options: ["Неверный", "Верный", "Другой"],
  correct: 1,
}));
function load(text) {
  context.input = text;
  vm.runInContext("importOwnQuestions(input)", context);
  return JSON.parse(vm.runInContext("JSON.stringify(ownDraft)", context));
}
const draft = load(
  JSON.stringify({
    title: "Собственная тема",
    category: "other",
    source: "https://example.org/source",
    questions,
  }),
);
assert.equal(draft.title, "Собственная тема");
assert.equal(draft.category, "other");
assert.equal(draft.questions[0].answer, "Верный");
assert.deepEqual(draft.questions[0].wrong, ["Неверный", "Другой", ""]);
const before = JSON.stringify(draft);
assert.throws(
  () => load(JSON.stringify({ questions: questions.slice(0, 3) })),
  /от 4 до 12/,
);
assert.equal(vm.runInContext("JSON.stringify(ownDraft)", context), before);
assert.throws(
  () =>
    load(
      JSON.stringify({
        questions: questions.map((q) => ({ ...q, correct: 8 })),
      }),
    ),
  /индекс верного ответа/,
);
const text = Array.from(
  { length: 4 },
  (_, i) => `Вопрос ${i + 1}: какой ответ верный?\tПравильный\tНеправильный`,
).join("\n");
assert.equal(load(text).questions[3].answer, "Правильный");
const pipe = Array.from(
  { length: 4 },
  (_, i) => `Вопрос ${i + 1}: какой ответ верный? | Верный | Неверный`,
).join("\n");
assert.equal(load(pipe).questions.length, 4);
assert.equal(load(JSON.stringify(questions)).questions[0].answer, "Верный");
console.log(
  "Creation imports: JSON, TXT/TSV, answer mapping and invalid input passed.",
);
