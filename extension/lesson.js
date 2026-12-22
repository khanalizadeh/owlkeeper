// Read rendered exercises and their feedback after grading.
const translation = '[data-test~="challenge-translate"]';
const listening = '[data-test~="challenge-listen"], [data-test~="challenge-listenTap"]';
const answerToken = '[data-test="challenge-tap-token"], [data-test$="-challenge-tap-token"]';
const correctionLabels = new Set(["correct solution", "correct answer", "another correct solution"]);
const correctLabels = new Set(["correct!", "nice job!", "great job!", "excellent!", "well done!"]);
const text = (element) => element?.innerText?.replace(/\s+/g, " ").trim() || "";

let lesson;
let exercise;
let timer;

function language(element) {
  const tagged = element?.closest("[lang]");
  if (!tagged || tagged === document.documentElement || tagged === document.body) return "";
  const code = tagged.lang.toLowerCase().split("-")[0];
  return code === "en" || Object.hasOwn(studyLanguages, code) ? code : "";
}

function findPrompt(challenge) {
  const prompt = challenge.querySelector('[data-test="hint-sentence"]')
    || challenge.querySelector('[data-test="challenge-translate-prompt"]');
  if (text(prompt)) return prompt;

  // The hover targets can be empty overlays inside one language-tagged sentence.
  const hinted = challenge.querySelector('[data-test="hint-token"]')?.closest("[lang]");
  return hinted !== challenge && challenge.contains(hinted) ? hinted : null;
}

function readWordBank(challenge) {
  const bank = challenge.querySelector('[data-test="word-bank"]');
  const answer = challenge.querySelector('[data-test="word-bank-answer"], [data-test="challenge-answer"], .PcKtj, ._20X2X, ._2-F7v');
  let tokens = [];
  if (bank) {
    // Duolingo keeps a copy of each selected token in the bank.
    tokens = [...challenge.querySelectorAll(answerToken)].filter((token) => !bank.contains(token));
  } else if (answer) {
    tokens = [...answer.querySelectorAll(answerToken)];
  }
  const words = tokens.map((token) => {
    // Grading can temporarily hide the label while the tile animates.
    const label = token.querySelector('[data-test="challenge-tap-token-text"]')?.textContent?.trim();
    const test = token.getAttribute("data-test");
    const suffix = "-challenge-tap-token";
    return label || (test?.endsWith(suffix) ? test.slice(0, -suffix.length).trim() : text(token));
  });
  let value = "";
  if (words.length && words.every(Boolean)) {
    value = words.join(" ").replace(/\s+([,.!?])/g, "$1");
  } else if (answer && answer !== bank && !answer.contains(bank)) {
    value = text(answer);
  }
  return { value, lang: language(tokens[0] || answer) };
}

function readAnswer(feedback, challenge) {
  const label = [...feedback.querySelectorAll("h2, h3, strong, [data-test='blame-title']")]
    .find((element) => correctionLabels.has(text(element).toLowerCase().replace(/:$/, "")));
  const solution = feedback.querySelector('[data-test~="correct-solution"], [data-test~="blame-solution"]')
    || label?.nextElementSibling
    || (feedback.matches('[data-test~="blame-incorrect"]')
      ? feedback.querySelector("._1D3fo:last-child .WXwlk:last-child") : null);
  if (text(solution)) return { value: text(solution), lang: language(solution), source: "Duolingo correction" };

  const heading = feedback.querySelector("h2, h3, [data-test='blame-title']");
  const accepted = feedback.matches('[data-test~="blame-correct"], [data-test~="blame-success"]')
    || correctLabels.has(text(heading).toLowerCase());
  if (!accepted) return { value: "", lang: "", source: "Duolingo prompt" };

  const input = challenge.querySelector('[data-test="challenge-translate-input"], [data-test="challenge-text-input"]');
  const typed = input?.value?.trim();
  const { value, lang } = typed ? { value: typed, lang: language(input) } : readWordBank(challenge);
  return {
    value,
    lang,
    source: value ? "Accepted Duolingo answer" : "Duolingo prompt",
  };
}

async function capture() {
  if (!/^\/(lesson|practice)(\/|$)/.test(location.pathname)) {
    lesson = undefined;
    exercise = undefined;
    return;
  }
  const challenge = document.querySelector(`${translation}, ${listening}`);
  const isListening = challenge?.matches(listening);
  const prompt = challenge && !isListening ? findPrompt(challenge) : null;
  const original = text(prompt);
  if (!challenge || (!isListening && !original)) {
    exercise = undefined;
    return;
  }

  if (!lesson || lesson.path !== location.pathname) {
    lesson = { path: location.pathname, startedAt: Date.now(), captured: new Set() };
  }
  const result = document.querySelector('[data-test~="blame"]');
  const feedback = result || document.getElementById("session/PlayerFooter");
  if (!feedback || !feedback.getClientRects().length) {
    exercise = undefined;
    return;
  }
  if (exercise?.challenge === challenge && exercise.original === original) return;

  const current = { challenge, original };
  const answer = readAnswer(feedback, challenge);
  if ((!result && !answer.value) || (isListening && (!answer.value || answer.lang === "en"))) {
    exercise = undefined;
    return;
  }
  exercise = current;
  const currentLesson = lesson;
  const header = text(challenge.querySelector('[data-test="challenge-header"]'));
  const headerLanguage = Object.entries(studyLanguages).find(([, name]) =>
    new RegExp(`\\b(?:in|into) ${name}\\b`, "i").test(header))?.[0];
  const promptLanguage = language(prompt);
  const target = answer.lang || headerLanguage || (/\b(?:in|into) English\b/i.test(header) ? "en" : "");
  let signature;
  try {
    const { captureEnabled, captureLanguage } = await browser.storage.local.get(["captureEnabled", "captureLanguage"]);
    if (captureEnabled === false) return;
    const studyCode = [promptLanguage, target].find((code) => Object.hasOwn(studyLanguages, code))
      || studyLanguage(captureLanguage);
    const originalLanguage = promptLanguage || (target === "en" ? studyCode : target ? "en" : "");
    const pair = {
      original: isListening ? answer.value : original,
      translation: isListening ? "" : answer.value,
      originalLanguage: isListening ? studyCode : originalLanguage,
      language: studyCode,
      source: isListening ? "Listening transcription" : answer.source,
      lesson: currentLesson.startedAt,
      createdAt: Date.now(),
    };
    signature = JSON.stringify([pair.original, pair.translation, pair.originalLanguage, studyCode]);
    if (currentLesson.captured.has(signature)) return;
    currentLesson.captured.add(signature);
    await browser.storage.local.set({ [`pair:${crypto.randomUUID()}`]: pair });
  } catch (error) {
    if (signature) currentLesson.captured.delete(signature);
    if (exercise === current) exercise = undefined;
    console.warn("Owlkeeper could not save this exercise", error);
  }
}

const observer = new MutationObserver(() => {
  // Keep the first observation scheduled during bursts of DOM changes.
  if (timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    void capture();
    captureVisibleTranscript();
  }, 50);
});
observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true,
  attributeFilter: ["data-test", "hidden", "aria-hidden", "open", "class", "disabled", "aria-disabled"] });
void capture();
captureVisibleTranscript();

browser.runtime.onMessage.addListener((message) => {
  if (message === "owlkeeper-transcript-selection") {
    return Promise.resolve(window.getSelection()?.toString().trim() || "");
  }
});
