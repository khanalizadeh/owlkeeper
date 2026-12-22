// Shared by the editor, background script, and Duolingo content scripts.
const studyLanguages = Object.freeze({ fr: "French", es: "Spanish", de: "German" });

function studyLanguage(code) {
  return Object.hasOwn(studyLanguages, code) ? code : "fr";
}
