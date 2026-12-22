const ankiOrigin = "http://127.0.0.1/*";
const ankiEndpoint = "http://127.0.0.1:8765/";
const modelName = "Owlkeeper";
const fields = ["Owlkeeper ID", "Front", "Back", "Context"];
const ankiPermission = { origins: [ankiOrigin], data_collection: ["websiteContent"] };
let connectionKey = "";

class AnkiResponseError extends Error {}

async function request(action, params = {}, timeout = 8000) {
  let response;
  try {
    response = await fetch(ankiEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: 6, params, ...(connectionKey && { key: connectionKey }) }),
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new Error("Couldn’t reach AnkiConnect. Keep Anki Desktop open with the add-on enabled.");
  }
  if (!response.ok) throw new Error(`AnkiConnect returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (!payload || !Object.hasOwn(payload, "error") || !Object.hasOwn(payload, "result")) {
    throw new Error("AnkiConnect returned an unexpected response.");
  }
  if (payload.error !== null) throw new AnkiResponseError(String(payload.error));
  return payload.result;
}

export async function connectToAnki(key, onAuthorize) {
  connectionKey = "";
  const granted = await browser.permissions.request(ankiPermission);
  if (!granted) throw new Error("Allow Firefox to connect to local AnkiConnect and send the selected cards.");
  onAuthorize();
  const permission = await request("requestPermission", {}, 60000);
  if (permission?.permission !== "granted") throw new Error("Allow Owlkeeper in Anki when AnkiConnect asks.");
  if (typeof permission.version !== "number" || permission.version < 6) {
    throw new Error("Update AnkiConnect to API version 6 or newer.");
  }
  if (permission.requireApiKey && !key) throw new Error("AnkiConnect requires an API key. Enter it under AnkiConnect settings.");
  if (permission.requireApiKey) connectionKey = key;
  const decks = await request("deckNames");
  if (!Array.isArray(decks) || !decks.every((name) => typeof name === "string")) {
    throw new Error("AnkiConnect returned an invalid deck list.");
  }
  return decks.sort((first, second) => first.localeCompare(second));
}

async function ensureModel() {
  const names = await request("modelNames");
  if (!names.includes(modelName)) {
    try {
      await request("createModel", {
        modelName,
        inOrderFields: fields,
        cardTemplates: [{
          Name: "Study card",
          Front: "{{Front}}",
          Back: '{{FrontSide}}<hr id="answer">{{Back}}{{#Context}}<div class="context">{{Context}}</div>{{/Context}}',
        }],
        css: ".card { font: 20px/1.5 sans-serif; text-align: center; } .context { margin-top: 1.25em; font-size: .82em; }",
        isCloze: false,
      });
    } catch (error) {
      if (!(error instanceof AnkiResponseError) || !(await request("modelNames")).includes(modelName)) throw error;
    }
  }
  const actual = await request("modelFieldNames", { modelName });
  if (!Array.isArray(actual) || actual.join("\n") !== fields.join("\n")) {
    throw new Error("The existing Owlkeeper note type has different fields. Rename it in Anki and retry.");
  }
}

function html(value) {
  return (value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");
}

function toNote(key, card, deckName, reversed) {
  const language = studyLanguage(card.language);
  const context = [
    card.context?.en && `<div><b>English</b><br>${html(card.context.en)}</div>`,
    (card.context?.target || card.context?.fr)
      && `<div><b>${studyLanguages[language]}</b><br>${html(card.context.target || card.context.fr)}</div>`,
  ].filter(Boolean).join("");
  return {
    deckName,
    modelName,
    fields: {
      "Owlkeeper ID": `${key}:${reversed ? "reverse" : "forward"}`,
      Front: html(reversed ? card.answer : card.cue),
      Back: html(reversed ? card.cue : card.answer),
      Context: context,
    },
    tags: ["owlkeeper", `owlkeeper::${language}`],
    options: { allowDuplicate: false, duplicateScope: "deck" },
  };
}

export async function exportCards(cards, deckName, reversed) {
  if (!await browser.permissions.contains(ankiPermission)) {
    throw new Error("Select Load decks to restore Owlkeeper’s access to AnkiConnect.");
  }
  await ensureModel();
  const report = { added: 0, duplicates: 0, errors: [], unconfirmed: 0 };
  for (const [index, [key, card]] of cards.entries()) {
    try {
      const id = await request("addNote", { note: toNote(key, card, deckName, reversed) });
      if (!Number.isSafeInteger(id)) throw new Error("AnkiConnect did not confirm the note ID.");
      report.added += 1;
    } catch (error) {
      if (!(error instanceof AnkiResponseError)) {
        report.unconfirmed = cards.length - index;
        report.errors.push(error.message);
        break;
      }
      if (/\bduplicate\b/i.test(error.message)) report.duplicates += 1;
      else report.errors.push(`${card.cue}: ${error.message}`);
    }
  }
  return report;
}
