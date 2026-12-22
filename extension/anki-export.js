import { connectToAnki, exportCards } from "./anki.js";

const form = document.querySelector("#anki-export");
const { deck, direction, ankiKey } = form.elements;
const connect = document.querySelector("#anki-connect");
const selectAll = document.querySelector("#select-cards");
const status = document.querySelector("#anki-status");
const submit = form.querySelector('[type="submit"]');
const list = document.querySelector("#pairs");
let available = new Map();
let busy = false;

function cardCheckboxes() {
  return [...list.querySelectorAll(".select-card")];
}

function update() {
  const checkboxes = cardCheckboxes();
  for (const checkbox of checkboxes) checkbox.disabled = busy;
  connect.disabled = busy;
  selectAll.disabled = busy;
  selectAll.textContent = checkboxes.length && checkboxes.every((box) => box.checked) ? "Clear selection" : "Select all";
  deck.disabled = busy || deck.options.length < 2;
  direction.disabled = busy;
  ankiKey.disabled = busy;
  submit.disabled = deck.disabled || !deck.value || !checkboxes.some((box) => box.checked);
}

function show(message, error = false) {
  status.textContent = message;
  status.dataset.error = error;
}

export function updateAnkiExport(entries = []) {
  available = new Map(entries);
  form.hidden = !available.size;
  update();
}

list.addEventListener("change", (event) => {
  if (event.target.matches(".select-card")) update();
});
deck.addEventListener("change", update);
selectAll.addEventListener("click", () => {
  const checkboxes = cardCheckboxes();
  const select = checkboxes.some((box) => !box.checked);
  for (const checkbox of checkboxes) checkbox.checked = select;
  update();
});

connect.addEventListener("click", async () => {
  const previous = deck.value;
  busy = true;
  update();
  show("Connecting to AnkiConnect…");
  try {
    // Request Firefox permission directly from the click handler.
    const names = await connectToAnki(ankiKey.value, () => {
      show("Connecting. If Anki shows a permission prompt, approve Owlkeeper there.");
    });
    const { ankiDeck } = await browser.storage.local.get("ankiDeck");
    deck.replaceChildren(new Option("Choose a deck", ""), ...names.map((name) => new Option(name, name)));
    if (names.includes(previous || ankiDeck)) deck.value = previous || ankiDeck;
    show(names.length ? "Connected to Anki Desktop." : "Create a deck in Anki Desktop, then load decks again.");
  } catch (error) {
    deck.replaceChildren(new Option("Connect to Anki", ""));
    show(error.message, true);
  } finally {
    busy = false;
    update();
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const selected = cardCheckboxes().filter((box) => box.checked)
    .map((box) => [box.value, available.get(box.value)]).filter(([, card]) => card);
  const deckName = deck.value;
  if (!selected.length || !deckName) return;

  busy = true;
  update();
  show(`Exporting ${selected.length} ${selected.length === 1 ? "card" : "cards"} to ${deckName}…`);
  try {
    const report = await exportCards(selected, deckName, direction.value === "reverse");
    const details = [`Added ${report.added} to ${deckName}.`];
    if (report.duplicates) details.push(`${report.duplicates} already in that deck.`);
    const failed = report.errors.length - Number(Boolean(report.unconfirmed));
    if (failed) details.push(`${failed} failed.`);
    if (report.unconfirmed) details.push(`${report.unconfirmed} unconfirmed. You can retry the same selection.`);
    if (report.errors.length) details.push(report.errors[0]);
    show(details.join(" "), report.errors.length > 0);
    await browser.storage.local.set({ ankiDeck: deckName });
  } catch (error) {
    show(error.message, true);
  } finally {
    busy = false;
    update();
  }
});
