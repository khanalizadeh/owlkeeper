// Only inspect a rendered transcript surface, never the listening audio or lesson data.
const transcriptPanels = [
  '[data-test="transcript"]',
  '[data-test$="-transcript"]',
  '[data-test$="-transcript-content"]',
  '[data-test$="transcript-dialog"]',
  '[data-test$="transcript-modal"]',
  'dialog',
  '[role="dialog"]',
].join(", ");
const transcriptTurns = [
  '[data-test="transcript-turn"]',
  '[data-test$="-transcript-turn"]',
  '[data-test="transcript-line"]',
  '[data-test$="-transcript-line"]',
  '[data-test="transcript-segment"]',
  '[data-test$="-transcript-segment"]',
  '[data-test$="transcript-utterance"]',
  '[data-speaker]',
].join(", ");
const transcriptTitle = /^(?:(?:radio|lesson|story|audio|listening|episode) )?transcript(?:\s*[:–—].+)?$/i;
const transcriptHeading = 'h1, h2, h3, [role="heading"]';
const transcriptControl = 'button, a, [role="button"]';
// DuoRadioTranscript renders unlabelled divs, with one speech bubble per turn.
const radioTurn = ".gWHGI > .e4zf_";
const transcriptVisibility = { visibilityProperty: true };
const savedTranscripts = [];
let transcriptTimer;
let pendingTranscript;
let observedTranscript;
let transcriptWrites = Promise.resolve();
let transcriptOpening;
let transcriptCaptureEnabled = false;
let transcriptLanguage = "fr";
let transcriptResultOpened = false;
let transcriptResultReset;

function visibleTranscriptSurface(element) {
  return element.checkVisibility(transcriptVisibility)
    && !element.closest('[aria-hidden="true"], [hidden], [inert]');
}

function visibleTranscriptElement(element) {
  return visibleTranscriptSurface(element) && !element.closest('button, [role="button"]');
}

function transcriptText(element) {
  return element.innerText?.replace(/\s+/g, " ").trim() || "";
}

function findTranscriptPanel() {
  const radioBubble = [...document.querySelectorAll(radioTurn)].find(visibleTranscriptElement);
  if (radioBubble) return radioBubble.parentElement.parentElement;

  for (const panel of document.querySelectorAll(transcriptPanels)) {
    if (!visibleTranscriptElement(panel)) continue;
    if (!panel.matches('dialog, [role="dialog"]')
      || transcriptTitle.test(panel.getAttribute("aria-label") || "")
      || [...panel.querySelectorAll(transcriptHeading)].some((heading) => transcriptTitle.test(transcriptText(heading)))) {
      return panel;
    }
  }

  // Some lesson results show an inline transcript headed by a plain title.
  for (const heading of document.querySelectorAll(transcriptHeading)) {
    if (!visibleTranscriptElement(heading) || !transcriptTitle.test(transcriptText(heading))) continue;
    const region = heading.closest('section, [role="region"]');
    if (region) return region;
    const next = heading.nextElementSibling;
    if (next && visibleTranscriptElement(next) && next.querySelector('p, li, [lang]')) return next;
  }
  if (transcriptOpening && Date.now() < transcriptOpening.expiresAt) {
    const dialogs = [...document.querySelectorAll('dialog, [role="dialog"]')]
      .filter((dialog) => visibleTranscriptElement(dialog) && !transcriptOpening.previous.has(dialog));
    if (dialogs.length === 1) {
      transcriptOpening.panel = dialogs[0];
      return dialogs[0];
    }
  }
  if (transcriptOpening?.panel && visibleTranscriptElement(transcriptOpening.panel)) return transcriptOpening.panel;
  return null;
}

function isTranscriptControl(control) {
  return /^(?:view|show|read) transcript$/i.test(control.getAttribute("aria-label")?.trim() || transcriptText(control));
}

function findTranscriptControl() {
  return [...document.querySelectorAll(transcriptControl)].find((control) =>
    isTranscriptControl(control) && visibleTranscriptSurface(control));
}

document.addEventListener("click", (event) => {
  const control = event.target.closest?.(transcriptControl);
  if (control && isTranscriptControl(control)) {
    transcriptResultOpened = true;
    const previous = new Set([...document.querySelectorAll('dialog, [role="dialog"]')].filter(visibleTranscriptElement));
    transcriptOpening = { previous, expiresAt: Date.now() + 5000 };
  } else {
    saveTranscriptBeforeDismissal();
  }
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") saveTranscriptBeforeDismissal();
}, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) saveTranscriptBeforeDismissal();
});

function maybeOpenTranscript(panel) {
  if (!transcriptCaptureEnabled) return;
  const control = findTranscriptControl();
  if (control || panel) {
    clearTimeout(transcriptResultReset);
    transcriptResultReset = undefined;
  }
  if (panel) {
    transcriptResultOpened = true;
  } else if (control && !transcriptResultOpened
    && !control.matches(':disabled, [aria-disabled="true"]')) {
    control.click();
  } else if (!control && transcriptResultOpened && transcriptResultReset === undefined) {
    // Keep the result marked as opened while the transcript is loading or being dismissed.
    const delay = Math.max(750, (transcriptOpening?.expiresAt ?? 0) - Date.now());
    transcriptResultReset = setTimeout(() => {
      transcriptResultReset = undefined;
      if (!findTranscriptControl() && !findTranscriptPanel()) {
        transcriptResultOpened = false;
        transcriptOpening = undefined;
      }
    }, delay);
  }
}

function readTranscriptTurn(row) {
  const speakerNode = row.querySelector('[data-test="speaker"], [data-test$="-speaker"]');
  let speaker = row.getAttribute("data-speaker") || (speakerNode && transcriptText(speakerNode)) || "";
  const tagged = (code) => {
    const selector = `[lang|="${code}"]`;
    return [...row.querySelectorAll(selector)]
      .filter((element) => {
        const outer = element.parentElement.closest(selector);
        return visibleTranscriptElement(element) && (outer === row || !row.contains(outer))
          && (!speakerNode || !speakerNode.contains(element));
      })
      .map(transcriptText).join(" ").trim();
  };
  const targetText = row.querySelector('[data-test="transcript-text"], [data-test$="-transcript-text"]');
  const englishText = row.querySelector('[data-test="transcript-translation"], [data-test$="-transcript-translation"]');
  const studyText = tagged(transcriptLanguage) || (targetText && visibleTranscriptElement(targetText) ? transcriptText(targetText) : "");
  if (!studyText && row.lang && row.lang.toLowerCase().split("-")[0] !== transcriptLanguage) return null;
  const en = tagged("en") || (englishText && visibleTranscriptElement(englishText) ? transcriptText(englishText) : "");
  let target = studyText || (en ? "" : transcriptText(row));
  if (speakerNode && !studyText && target.startsWith(speaker)) {
    target = target.slice(speaker.length).replace(/^\s*:?\s*/, "");
  }
  const label = target.match(/^([\p{Lu}][\p{L}\p{M}.’'-]*(?: +[\p{L}\p{M}.’'-]+){0,2}):\s+(.+)$/u);
  if (!speaker && label) [, speaker, target] = label;
  if (!target || transcriptTitle.test(target) || /^(?:continue|done|close|back|view transcript|play audio)$/i.test(target)) return null;
  return { en, target, speaker };
}

function readVisibleTranscript(panel) {
  const radioBubbles = [...panel.querySelectorAll(`:scope > ${radioTurn}`)].filter(visibleTranscriptElement);
  if (radioBubbles.length) {
    return radioBubbles.map(transcriptText).filter(Boolean).map((target) => ({ en: "", target, speaker: "" }));
  }

  for (const selector of [transcriptTurns, 'p, li, [role="listitem"]', `[lang|="${transcriptLanguage}"]`, 'div:not(:has(div, p, ul, ol))']) {
    const rows = [...panel.querySelectorAll(selector)].filter((element) => visibleTranscriptElement(element)
      && !panel.contains(element.parentElement.closest(selector)));
    const turns = rows.map(readTranscriptTurn).filter(Boolean);
    if (turns.length) return turns;
  }
  return [];
}

async function saveVisibleTranscript(snapshot) {
  const matching = savedTranscripts.find((previous) => previous.path === snapshot.path && previous.language === snapshot.language
    && previous.lines.slice(0, snapshot.lines.length).every((line, index) => line === snapshot.lines[index]));
  if (matching && matching.lines.length >= snapshot.lines.length) return;
  try {
    const { captureEnabled } = await browser.storage.local.get("captureEnabled");
    if (captureEnabled === false) return;

    const group = matching || {
      path: snapshot.path, language: snapshot.language, lines: [], id: crypto.randomUUID(), createdAt: Date.now(),
    };
    const offset = group.lines.length;
    const entries = Object.fromEntries(snapshot.turns.slice(offset).map(({ en, target, speaker }, index) => {
      const turn = index + offset + 1;
      return [`pair:${crypto.randomUUID()}`, {
        en, target, language: group.language, transcript: group.id, createdAt: group.createdAt, turn,
        source: speaker ? `Turn ${turn} · ${speaker}` : `Turn ${turn}`,
      }];
    }));
    await browser.storage.local.set(entries);
    group.lines = snapshot.lines;
    if (!matching) savedTranscripts.push(group);
  } catch (error) {
    console.warn("Owlkeeper could not save the visible transcript", error);
  }
}

function flushPendingTranscript() {
  clearTimeout(transcriptTimer);
  const snapshot = pendingTranscript;
  pendingTranscript = undefined;
  if (snapshot) transcriptWrites = transcriptWrites.then(() => saveVisibleTranscript(snapshot));
}

function observeTranscript(panel) {
  const turns = panel ? readVisibleTranscript(panel) : [];
  if (!turns.length) {
    observedTranscript = undefined;
    flushPendingTranscript();
    return;
  }
  const lines = turns.map((turn) => JSON.stringify(turn));
  const path = location.pathname + location.search;
  const signature = JSON.stringify([path, transcriptLanguage, lines]);
  if (observedTranscript === signature) return;
  observedTranscript = signature;
  pendingTranscript = { path, language: transcriptLanguage, lines, turns };
  clearTimeout(transcriptTimer);
  // Allow the transcript to finish rendering before writing a batch of turns.
  transcriptTimer = setTimeout(flushPendingTranscript, 250);
}

function saveTranscriptBeforeDismissal() {
  if (!transcriptCaptureEnabled) return;
  observeTranscript(findTranscriptPanel());
  flushPendingTranscript();
}

function captureVisibleTranscript() {
  if (!transcriptCaptureEnabled) return;
  const panel = findTranscriptPanel();
  observeTranscript(panel);
  maybeOpenTranscript(panel);
}

browser.storage.local.get(["captureEnabled", "captureLanguage"]).then(({ captureEnabled, captureLanguage }) => {
  transcriptCaptureEnabled = captureEnabled !== false;
  transcriptLanguage = studyLanguage(captureLanguage);
  captureVisibleTranscript();
}).catch((error) => console.warn("Owlkeeper could not read transcript capture settings", error));

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || (!changes.captureEnabled && !changes.captureLanguage)) return;
  if (changes.captureEnabled) transcriptCaptureEnabled = changes.captureEnabled.newValue !== false;
  if (changes.captureLanguage) transcriptLanguage = studyLanguage(changes.captureLanguage.newValue);
  clearTimeout(transcriptTimer);
  pendingTranscript = undefined;
  observedTranscript = undefined;
  captureVisibleTranscript();
});
