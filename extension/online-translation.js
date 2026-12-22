const endpoint = "https://api.mymemory.translated.net/get";
const maximumBytes = 500;

export async function translateToEnglish(text, language) {
  if (new TextEncoder().encode(text).length > maximumBytes) {
    throw new Error("MyMemory accepts up to 500 bytes per request. Try a shorter passage.");
  }
  const allowed = await browser.permissions.request({ data_collection: ["websiteContent"] });
  if (!allowed) throw new Error("Online translation needs permission to send the source text to MyMemory.");

  const url = new URL(endpoint);
  url.search = new URLSearchParams({ q: text, langpair: `${studyLanguage(language)}|en` });
  let response;
  let data;
  try {
    response = await fetch(url, {
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 429) data = await response.json();
  } catch {
    throw new Error("Couldn’t reach MyMemory or read its answer. Try again later.");
  }

  const translatedText = data?.responseData?.translatedText;
  const translation = typeof translatedText === "string" ? translatedText.trim() : "";
  if (response.status === 429 || Number(data?.responseStatus) === 429
    || data?.quotaFinished === true || /^mymemory warning/i.test(translation)) {
    throw new Error("MyMemory’s free limit was reached. Try again later.");
  }
  if (!response.ok || Number(data?.responseStatus) !== 200 || !translation) {
    throw new Error("MyMemory couldn’t translate this text. Try a shorter passage.");
  }

  // Decode entities in a detached text-only control.
  const decoded = document.createElement("textarea");
  decoded.innerHTML = translation.replaceAll("<", "&lt;");
  return decoded.value;
}
