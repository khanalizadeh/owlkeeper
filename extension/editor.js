import { updateAnkiExport } from "./anki-export.js";
import { loadFreeDict } from "./freedict.js";
import { translateToEnglish } from "./online-translation.js";
import { parseTranscript } from "./transcript.js";

const storage = browser.storage.local;
const capture = document.querySelector("#capture");
const inbox = document.querySelector("#inbox");
const kept = document.querySelector("#kept");
const cards = document.querySelector("#cards");
const pairs = document.querySelector("#pairs");
const status = document.querySelector("#status");
const template = document.querySelector("#pair-template");
const manual = document.querySelector("#manual");
const languageSelect = document.querySelector("#study-language");
const transcriptTools = document.querySelector("#transcript-tools");
const transcriptForm = document.querySelector("#transcript");
const transcriptStatus = document.querySelector("#transcript-status");
const transcriptId = new URLSearchParams(location.search).get("transcript");
const extractDialog = document.querySelector("#extract-dialog");
const extractForm = document.querySelector("#extract-card");
const extractStatus = document.querySelector("#extract-status");
const extractSuggestions = document.querySelector("#extract-suggestions");
const findCue = document.querySelector("#find-cue");
const closeExtract = document.querySelector("#close-extract");
const saveCard = extractForm.querySelector('[type="submit"]');
const cardTemplate = document.querySelector("#card-template");
const dictionaryFile = document.querySelector("#dictionary");
const dictionaryStatus = document.querySelector("#dictionary-status");
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
let view = "inbox";
let currentLanguage = "fr";
let extractLanguage = "fr";
let importLanguage;
const dictionaries = new Map();
let refreshId = 0;

function show(message, error = false) {
  status.textContent = message;
  status.dataset.error = error;
}

function parseDictionary(input) {
  return input.replace(/^\uFEFF/, "").split(/\r?\n/).flatMap((line) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return [];
    const [en, target, extra] = line.split("\t");
    if (!en.trim() || !target?.trim() || extra !== undefined) {
      throw new Error("Use one English and one study language entry per line, separated by a tab.");
    }
    return [[en.trim(), target.trim()]];
  });
}

function normalize(value) {
  return value.trim().normalize("NFC").toLowerCase().replaceAll("’", "'")
    .replace(/[.!?]+$/, "").trim().replace(/\s+/g, " ");
}

async function dictionaryFor(language) {
  const key = `dictionary:${language}`;
  const saved = await storage.get([key, "dictionary"]);
  const imported = saved[key] || (language === "fr" ? saved.dictionary : null);
  if (imported) return { entries: imported, imported: true };
  if (language === "fr") {
    if (!dictionaries.has(language)) {
      dictionaries.set(language, loadFreeDict().catch((error) => {
        dictionaries.delete(language);
        throw error;
      }));
    }
    return { entries: await dictionaries.get(language), imported: false };
  }
  return { entries: [], imported: false };
}

async function setLanguage(language) {
  currentLanguage = language;
  languageSelect.value = language;
  document.querySelector("#manual-language").textContent = studyLanguages[language];
  manual.elements.target.lang = language;
  dictionaryStatus.dataset.error = false;
  try {
    const { entries, imported } = await dictionaryFor(language);
    if (language !== currentLanguage) return;
    dictionaryStatus.textContent = imported ? `${entries.length.toLocaleString()} imported entries for ${studyLanguages[language]}.`
      : entries.length ? "Using FreeDict French–English." : `Import a ${studyLanguages[language]} dictionary for offline lookup.`;
  } catch (error) {
    if (language !== currentLanguage) return;
    dictionaryStatus.textContent = error.message;
    dictionaryStatus.dataset.error = true;
  }
}

function suggest(form, language) {
  const { en, target } = form.elements;
  const results = form.querySelector(".suggestions");
  results.replaceChildren();

  if (Boolean(en.value.trim()) === Boolean(target.value.trim())) {
    results.textContent = "Fill in one language and leave the other blank for lookup.";
    return;
  }
  const sourceIndex = en.value.trim() ? 0 : 1;
  const source = sourceIndex === 0 ? en : target;
  const destination = sourceIndex === 0 ? target : en;
  void showDictionaryMatches(source, sourceIndex, destination, results, language);
}

async function showDictionaryMatches(source, sourceIndex, target, results, language) {
  results.replaceChildren();
  const entry = source.value;
  let dictionary;
  try {
    ({ entries: dictionary } = await dictionaryFor(language));
  } catch (error) {
    results.textContent = error.message;
    return;
  }
  if (source.value !== entry || (source.form === extractForm && extractLanguage !== language)) return;
  if (!dictionary.length) {
    results.textContent = `Import a ${studyLanguages[language]} dictionary or use Translate online for English.`;
    return;
  }
  const normalized = normalize(entry);
  const matches = new Set(dictionary.filter((row) => normalize(row[sourceIndex]) === normalized)
    .map((row) => row[1 - sourceIndex]));
  if (!matches.size) {
    results.textContent = "No exact dictionary match. You can enter a translation or look up a shorter phrase.";
    return;
  }

  const label = document.createElement("p");
  label.textContent = "Offline dictionary suggestions";
  results.append(label);
  for (const match of [...matches].slice(0, 10)) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "secondary";
    option.textContent = match;
    option.addEventListener("click", () => {
      target.value = match;
      target.dispatchEvent(new Event("input", { bubbles: true }));
      results.replaceChildren();
      target.focus();
    });
    results.append(option);
  }
}

function bindOnlineTranslation(form, sourceField, english, getLanguage) {
  const button = form.querySelector(".translate-online");
  const results = form.querySelector(".suggestions");
  const dialog = form.closest("dialog");
  let request = 0;
  const update = () => { button.hidden = !sourceField.value.trim() || Boolean(english.value.trim()); };
  form.addEventListener("input", update);
  dialog?.addEventListener("close", () => {
    request += 1;
    button.disabled = false;
  });
  button.addEventListener("click", async () => {
    const source = sourceField.value.trim();
    const language = getLanguage();
    if (!source || english.value.trim()) return;

    const current = ++request;
    const stillCurrent = () => form.isConnected && (!dialog || dialog.open) && current === request
      && sourceField.value.trim() === source && getLanguage() === language && !english.value.trim();
    button.disabled = true;
    results.textContent = "Translating with MyMemory…";
    try {
      const translation = await translateToEnglish(source, language);
      if (stillCurrent()) {
        english.value = translation;
        results.textContent = "English filled by MyMemory. You can edit it before saving.";
      }
    } catch (error) {
      if (stillCurrent()) results.textContent = error.message;
    } finally {
      if (current === request) {
        if (results.textContent === "Translating with MyMemory…") results.replaceChildren();
        button.disabled = false;
        update();
      }
    }
  });
  update();
  return update;
}

function renderPair(key, pair) {
  const form = template.content.firstElementChild.cloneNode(true);
  const { en, target, notes } = form.elements;
  const language = studyLanguage(pair.language);
  form.querySelector(".pair-language").textContent = studyLanguages[language];
  target.lang = language;
  const originalIsEnglish = pair.originalLanguage === "en";
  // When the page supplies no language cue, propose French for the original.
  en.value = pair.en ?? (originalIsEnglish ? pair.original : pair.translation) ?? "";
  target.value = pair.target ?? pair.fr ?? (originalIsEnglish ? pair.translation : pair.original) ?? "";
  const updateOnlineTranslation = bindOnlineTranslation(form, target, en, () => language);
  notes.value = pair.notes || "";
  form.querySelector(".source").textContent = pair.original && !pair.originalLanguage && !pair.kept
    ? `${pair.source} · Check the language order` : pair.source;
  form.querySelector(".suggest").addEventListener("click", () => suggest(form, language));
  form.querySelector(".extract").addEventListener("click", () => {
    extractForm.reset();
    extractForm.elements.sourceEn.value = en.value.trim();
    extractForm.elements.sourceTarget.value = target.value.trim();
    extractLanguage = language;
    document.querySelector("#extract-source-language").textContent = `${studyLanguages[language]} source`;
    document.querySelector("#extract-answer-language").textContent = `${studyLanguages[language]} answer`;
    extractForm.elements.sourceTarget.lang = language;
    extractForm.elements.answer.lang = language;
    findCue.hidden = Boolean(en.value.trim()) || !target.value.trim();
    extractSuggestions.replaceChildren();
    updateExtractTranslation();
    extractStatus.textContent = "";
    extractDialog.showModal();
  });
  form.querySelector(".swap").addEventListener("click", () => {
    [en.value, target.value] = [target.value, en.value];
    updateOnlineTranslation();
    form.querySelector(".suggestions").replaceChildren();
  });
  form.querySelector(".remove").addEventListener("click", async () => {
    if (pair.kept && !window.confirm("Remove this kept pair?")) return;
    try {
      await storage.remove(key);
      form.remove();
      removeEmptyGroup();
      show("Pair discarded.");
    } catch (error) {
      show(error.message, true);
    }
  });

  const save = form.querySelector('[type="submit"]');
  if (pair.kept) save.textContent = "Save changes";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!en.value.trim() || !target.value.trim()) {
      show("Enter both languages before keeping a pair.", true);
      return;
    }
    save.disabled = true;
    try {
      await storage.set({
        [key]: { ...pair, language, en: en.value.trim(), target: target.value.trim(), notes: notes.value.trim(), kept: true },
      });
      if (!pair.kept) {
        form.remove();
        removeEmptyGroup();
      }
      show(pair.kept ? "Changes saved." : "Pair moved to Kept.");
    } catch (error) {
      show(error.message, true);
    } finally {
      save.disabled = false;
    }
  });
  return form;
}

function removeEmptyGroup() {
  for (const group of pairs.querySelectorAll(".lesson")) {
    if (!group.querySelector("form")) group.remove();
  }
  if (!pairs.querySelector("form")) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = view === "kept" ? "No kept pairs yet." : "No pairs to review. Try a Duolingo translation exercise or add a pair.";
    pairs.replaceChildren(empty);
  }
}

function renderCards(stored) {
  const entries = Object.entries(stored)
    .filter(([key]) => key.startsWith("card:"))
    .sort(([, first], [, second]) => second.createdAt - first.createdAt);
  const selections = [];
  for (const [key, card] of entries) {
    const article = cardTemplate.content.firstElementChild.cloneNode(true);
    const language = studyLanguage(card.language);
    const checkbox = article.querySelector(".select-card");
    checkbox.value = key;
    checkbox.setAttribute("aria-label", `Select ${card.cue} for export`);
    article.querySelector(".cue").textContent = card.cue;
    article.querySelector(".card-language").textContent = `${studyLanguages[language]} answer`;
    const answerField = article.querySelector(".answer");
    answerField.textContent = card.answer;
    answerField.lang = language;
    article.querySelector(".source-en").textContent = card.context?.en || "";
    const source = article.querySelector(".source-target");
    source.textContent = card.context?.target ?? card.context?.fr ?? "";
    source.lang = language;
    pairs.append(article);
    selections.push([key, card]);
  }
  updateAnkiExport(selections);
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No extracted cards yet. Open a pair and choose Extract card.";
    pairs.append(empty);
  }
}

async function refresh(nextView = view) {
  view = nextView;
  for (const button of [inbox, kept, cards]) {
    button.setAttribute("aria-pressed", String(button.id === view));
  }
  const requested = ++refreshId;
  try {
    const stored = await storage.get(null);
    if (requested !== refreshId) return;
    pairs.replaceChildren();
    if (view === "cards") {
      renderCards(stored);
      return;
    }
    updateAnkiExport();
    const entries = Object.entries(stored)
      .filter(([key, pair]) => key.startsWith("pair:") && Boolean(pair.kept) === (view === "kept"))
      .sort(([, first], [, second]) => second.createdAt - first.createdAt
        || (first.turn ?? 0) - (second.turn ?? 0));
    const groups = new Map();
    for (const [key, pair] of entries) {
      const groupKey = pair.transcript || pair.lesson;
      if (!groups.has(groupKey)) {
        const group = document.createElement("div");
        group.className = "lesson";
        const title = document.createElement("h2");
        title.textContent = pair.transcript
          ? `Listening transcript · ${dateFormat.format(pair.createdAt)}`
          : pair.lesson ? `Lesson · ${dateFormat.format(pair.lesson)}` : "Manual captures";
        group.append(title);
        pairs.append(group);
        groups.set(groupKey, group);
      }
      groups.get(groupKey).append(renderPair(key, pair));
    }
    removeEmptyGroup();
  } catch (error) {
    show(error.message, true);
  }
}

inbox.addEventListener("click", () => refresh("inbox"));
kept.addEventListener("click", () => refresh("kept"));
cards.addEventListener("click", () => refresh("cards"));
document.querySelector("#refresh").addEventListener("click", () => refresh());
closeExtract.addEventListener("click", () => extractDialog.close());
extractDialog.addEventListener("cancel", (event) => {
  if (saveCard.disabled) event.preventDefault();
});

const { sourceEn, sourceTarget, cue, answer } = extractForm.elements;
const updateExtractTranslation = bindOnlineTranslation(extractForm, answer, cue, () => extractLanguage);
for (const [source, field] of [[sourceEn, cue], [sourceTarget, answer]]) {
  source.addEventListener("select", () => {
    const selected = source.value.slice(source.selectionStart, source.selectionEnd).trim();
    if (selected) {
      field.value = selected;
      extractSuggestions.replaceChildren();
      updateExtractTranslation();
    }
  });
}
answer.addEventListener("input", () => extractSuggestions.replaceChildren());
findCue.addEventListener("click", () => {
  if (!answer.value.trim()) {
    extractSuggestions.textContent = "Highlight text in the study language or enter an answer first.";
    return;
  }
  void showDictionaryMatches(answer, 1, cue, extractSuggestions, extractLanguage);
});

extractForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveCard.disabled) return;
  const card = {
    cue: cue.value.trim(),
    answer: answer.value.trim(),
    language: extractLanguage,
    context: { en: sourceEn.value, target: sourceTarget.value },
    createdAt: Date.now(),
  };
  if (!card.cue || !card.answer) {
    extractStatus.textContent = `Enter an English cue and a ${studyLanguages[extractLanguage]} answer.`;
    extractStatus.dataset.error = true;
    return;
  }

  const controls = [sourceEn, sourceTarget, cue, answer, saveCard, closeExtract, findCue];
  for (const control of controls) control.disabled = true;
  extractStatus.dataset.error = false;
  try {
    await storage.set({ [`card:${crypto.randomUUID()}`]: card });
    cue.value = "";
    answer.value = "";
    updateExtractTranslation();
    extractSuggestions.replaceChildren();
    sourceEn.setSelectionRange(0, 0);
    sourceTarget.setSelectionRange(0, 0);
    extractStatus.textContent = "Saved to Cards. Highlight more text to extract another.";
  } catch (error) {
    extractStatus.textContent = error.message;
    extractStatus.dataset.error = true;
  } finally {
    for (const control of controls) control.disabled = false;
  }
});
capture.addEventListener("change", async () => {
  try {
    await storage.set({ captureEnabled: capture.checked });
  } catch (error) {
    capture.checked = !capture.checked;
    show(error.message, true);
  }
});

languageSelect.addEventListener("change", async () => {
  const previous = currentLanguage;
  const selected = studyLanguage(languageSelect.value);
  languageSelect.disabled = true;
  try {
    await storage.set({ captureLanguage: selected });
    await setLanguage(selected);
  } catch (error) {
    languageSelect.value = previous;
    show(error.message, true);
  } finally {
    languageSelect.disabled = false;
  }
});

manual.addEventListener("submit", async (event) => {
  event.preventDefault();
  const en = manual.elements.en.value.trim();
  const target = manual.elements.target.value.trim();
  if (!en && !target) {
    show("Enter a phrase in at least one language.", true);
    return;
  }
  const submit = manual.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await storage.set({
      [`pair:${crypto.randomUUID()}`]: { en, target, language: currentLanguage, source: "Manual entry", createdAt: Date.now() },
    });
    manual.reset();
    await refresh("inbox");
    show("Pair added to the inbox.");
  } catch (error) {
    show(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

transcriptForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = transcriptForm.querySelector('[type="submit"]');
  submit.disabled = true;
  transcriptStatus.dataset.error = false;
  try {
    const turns = parseTranscript(transcriptForm.elements.text.value);
    if (!turns.length) throw new Error("Paste at least one dialogue turn.");

    const transcript = crypto.randomUUID();
    const createdAt = Date.now();
    const language = importLanguage || currentLanguage;
    const entries = Object.fromEntries(turns.map(({ en, target, speaker }, index) => [
      `pair:${crypto.randomUUID()}`,
      {
        en, target, language, transcript, createdAt, turn: index + 1,
        source: speaker ? `Turn ${index + 1} · ${speaker}` : `Turn ${index + 1}`,
      },
    ]));
    await storage.set(entries);
    transcriptForm.reset();
    importLanguage = undefined;
    if (transcriptId) {
      history.replaceState(null, "", "editor.html");
      void browser.storage.session.remove(transcriptId);
    }
    await refresh("inbox");
    transcriptStatus.textContent = `${turns.length} dialogue ${turns.length === 1 ? "turn" : "turns"} added to the inbox.`;
  } catch (error) {
    transcriptStatus.textContent = error.message;
    transcriptStatus.dataset.error = true;
  } finally {
    submit.disabled = false;
  }
});

dictionaryFile.addEventListener("change", async () => {
  const file = dictionaryFile.files[0];
  if (!file) return;
  const language = currentLanguage;
  dictionaryFile.disabled = true;
  try {
    if (file.size > 2_000_000) throw new Error("Choose a TSV dictionary under 2 MB.");
    const imported = parseDictionary(await file.text());
    if (!imported.length) throw new Error("The TSV contains no dictionary entries.");
    await storage.set({ [`dictionary:${language}`]: imported });
    if (language === currentLanguage) await setLanguage(language);
  } catch (error) {
    dictionaryStatus.textContent = error.message;
    dictionaryStatus.dataset.error = true;
  } finally {
    dictionaryFile.value = "";
    dictionaryFile.disabled = false;
  }
});

try {
  const settings = await storage.get(["captureEnabled", "captureLanguage"]);
  capture.checked = settings.captureEnabled !== false;
  capture.disabled = false;
  await setLanguage(studyLanguage(settings.captureLanguage));
  languageSelect.disabled = false;
} catch (error) {
  show(error.message, true);
}
await refresh();
if (transcriptId) {
  transcriptTools.open = true;
  try {
    const draft = await browser.storage.session.get(transcriptId);
    const value = draft[transcriptId];
    transcriptForm.elements.text.value = typeof value === "string" ? value : value?.text || "";
    importLanguage = value?.language && studyLanguage(value.language);
    transcriptForm.elements.text.focus();
  } catch (error) {
    transcriptStatus.textContent = error.message;
    transcriptStatus.dataset.error = true;
  }
}
