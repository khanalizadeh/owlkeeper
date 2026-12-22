import { loadFreeDict } from "./freedict.js";
import { translateFrench } from "./online-translation.js";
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
let dictionary = [];
let refreshId = 0;

function show(message, error = false) {
  status.textContent = message;
  status.dataset.error = error;
}

function parseDictionary(input) {
  return input.replace(/^\uFEFF/, "").split(/\r?\n/).flatMap((line) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return [];
    const [en, fr, extra] = line.split("\t");
    if (!en.trim() || !fr?.trim() || extra !== undefined) {
      throw new Error("Use one English entry and one French entry per line, separated by a tab.");
    }
    return [[en.trim(), fr.trim()]];
  });
}

function normalize(value) {
  return value.trim().normalize("NFC").toLowerCase().replaceAll("’", "'")
    .replace(/[.!?]+$/, "").trim().replace(/\s+/g, " ");
}

function suggest(form) {
  const { en, fr } = form.elements;
  const results = form.querySelector(".suggestions");
  results.replaceChildren();

  if ((!en.value.trim() && !fr.value.trim()) || (en.value.trim() && fr.value.trim())) {
    results.textContent = "Fill in one language and leave the other blank for lookup.";
    return;
  }
  const sourceIndex = en.value.trim() ? 0 : 1;
  const entry = sourceIndex === 0 ? en.value : fr.value;
  const target = sourceIndex === 0 ? fr : en;
  showDictionaryMatches(entry, sourceIndex, target, results);
}

function showDictionaryMatches(entry, sourceIndex, target, results) {
  results.replaceChildren();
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

function bindOnlineTranslation(form, french, english) {
  const button = form.querySelector(".translate-online");
  const results = form.querySelector(".suggestions");
  const dialog = form.closest("dialog");
  let request = 0;
  const update = () => { button.hidden = !french.value.trim() || Boolean(english.value.trim()); };
  form.addEventListener("input", update);
  dialog?.addEventListener("close", () => {
    request += 1;
    button.disabled = false;
  });
  button.addEventListener("click", async () => {
    const source = french.value.trim();
    if (!source || english.value.trim()) return;

    const current = ++request;
    const stillCurrent = () => form.isConnected && (!dialog || dialog.open) && current === request
      && french.value.trim() === source && !english.value.trim();
    button.disabled = true;
    results.textContent = "Translating with MyMemory…";
    try {
      const translation = await translateFrench(source);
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
  const { en, fr, notes } = form.elements;
  const originalIsEnglish = pair.originalLanguage === "en";
  // When the page supplies no language cue, propose French for the original.
  en.value = pair.en ?? (originalIsEnglish ? pair.original : pair.translation) ?? "";
  fr.value = pair.fr ?? (originalIsEnglish ? pair.translation : pair.original) ?? "";
  const updateOnlineTranslation = bindOnlineTranslation(form, fr, en);
  notes.value = pair.notes || "";
  form.querySelector(".source").textContent = pair.original && !pair.originalLanguage && !pair.kept
    ? `${pair.source} · Check the language order` : pair.source;
  form.querySelector(".suggest").addEventListener("click", () => suggest(form));
  form.querySelector(".extract").addEventListener("click", () => {
    extractForm.reset();
    extractForm.elements.sourceEn.value = en.value.trim();
    extractForm.elements.sourceFr.value = fr.value.trim();
    findCue.hidden = Boolean(en.value.trim()) || !fr.value.trim();
    extractSuggestions.replaceChildren();
    updateExtractTranslation();
    extractStatus.textContent = "";
    extractDialog.showModal();
  });
  form.querySelector(".swap").addEventListener("click", () => {
    [en.value, fr.value] = [fr.value, en.value];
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
    if (!en.value.trim() || !fr.value.trim()) {
      show("Enter both languages before keeping a pair.", true);
      return;
    }
    save.disabled = true;
    try {
      await storage.set({
        [key]: { ...pair, en: en.value.trim(), fr: fr.value.trim(), notes: notes.value.trim(), kept: true },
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
    .map(([, card]) => card)
    .sort((first, second) => second.createdAt - first.createdAt);
  for (const card of entries) {
    const article = cardTemplate.content.firstElementChild.cloneNode(true);
    article.querySelector(".cue").textContent = card.cue;
    article.querySelector(".answer").textContent = card.answer;
    article.querySelector(".source-en").textContent = card.context.en;
    article.querySelector(".source-fr").textContent = card.context.fr;
    pairs.append(article);
  }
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

const { sourceEn, sourceFr, cue, answer } = extractForm.elements;
const updateExtractTranslation = bindOnlineTranslation(extractForm, answer, cue);
for (const [source, field] of [[sourceEn, cue], [sourceFr, answer]]) {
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
    extractSuggestions.textContent = "Highlight a French phrase or enter a French answer first.";
    return;
  }
  showDictionaryMatches(answer.value, 1, cue, extractSuggestions);
});

extractForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveCard.disabled) return;
  const card = {
    cue: cue.value.trim(),
    answer: answer.value.trim(),
    context: { en: sourceEn.value, fr: sourceFr.value },
    createdAt: Date.now(),
  };
  if (!card.cue || !card.answer) {
    extractStatus.textContent = "Enter an English cue and a French answer.";
    extractStatus.dataset.error = true;
    return;
  }

  const controls = [sourceEn, sourceFr, cue, answer, saveCard, closeExtract, findCue];
  for (const control of controls) control.disabled = true;
  extractStatus.dataset.error = false;
  try {
    await storage.set({ [`card:${crypto.randomUUID()}`]: card });
    cue.value = "";
    answer.value = "";
    updateExtractTranslation();
    extractSuggestions.replaceChildren();
    sourceEn.setSelectionRange(0, 0);
    sourceFr.setSelectionRange(0, 0);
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

manual.addEventListener("submit", async (event) => {
  event.preventDefault();
  const en = manual.elements.en.value.trim();
  const fr = manual.elements.fr.value.trim();
  if (!en && !fr) {
    show("Enter a phrase in at least one language.", true);
    return;
  }
  const submit = manual.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await storage.set({
      [`pair:${crypto.randomUUID()}`]: { en, fr, source: "Manual entry", createdAt: Date.now() },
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
    const entries = Object.fromEntries(turns.map(({ en, fr, speaker }, index) => [
      `pair:${crypto.randomUUID()}`,
      {
        en, fr, transcript, createdAt, turn: index + 1,
        source: speaker ? `Turn ${index + 1} · ${speaker}` : `Turn ${index + 1}`,
      },
    ]));
    await storage.set(entries);
    transcriptForm.reset();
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
  dictionaryFile.disabled = true;
  try {
    if (file.size > 2_000_000) throw new Error("Choose a TSV dictionary under 2 MB.");
    const imported = parseDictionary(await file.text());
    if (!imported.length) throw new Error("The TSV contains no English–French entries.");
    await storage.set({ dictionary: imported });
    dictionary = imported;
    dictionaryStatus.textContent = `${imported.length.toLocaleString()} imported entries available offline.`;
    dictionaryStatus.dataset.error = false;
  } catch (error) {
    dictionaryStatus.textContent = error.message;
    dictionaryStatus.dataset.error = true;
  } finally {
    dictionaryFile.value = "";
    dictionaryFile.disabled = false;
  }
});

try {
  const settings = await storage.get(["captureEnabled", "dictionary"]);
  capture.checked = settings.captureEnabled !== false;
  capture.disabled = false;
  if (settings.dictionary) {
    dictionary = settings.dictionary;
    dictionaryStatus.textContent = `${dictionary.length.toLocaleString()} imported entries available offline.`;
  } else {
    try {
      dictionary = await loadFreeDict();
      dictionaryStatus.textContent = "Using FreeDict French–English.";
    } catch (error) {
      dictionaryStatus.textContent = error.message;
      dictionaryStatus.dataset.error = true;
    }
  }
} catch (error) {
  show(error.message, true);
}
await refresh();
if (transcriptId) {
  transcriptTools.open = true;
  try {
    const draft = await browser.storage.session.get(transcriptId);
    transcriptForm.elements.text.value = draft[transcriptId] || "";
    transcriptForm.elements.text.focus();
  } catch (error) {
    transcriptStatus.textContent = error.message;
    transcriptStatus.dataset.error = true;
  }
}
