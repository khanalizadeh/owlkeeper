export async function loadFreeDict() {
  const response = await fetch("dictionary/fra-eng.tei.gz");
  if (!response.ok) throw new Error("The included FreeDict dictionary could not be opened.");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const xml = new DOMParser().parseFromString(await new Response(stream).text(), "application/xml");
  const entries = xml.getElementsByTagNameNS("http://www.tei-c.org/ns/1.0", "entry");
  if (!entries.length) throw new Error("The included FreeDict dictionary contains no readable entries.");

  const text = (element) => element.textContent.replace(/\s+/g, " ").trim();
  const pairs = [];
  for (const entry of entries) {
    const french = [...entry.querySelectorAll(":scope > form > orth")].map(text).filter(Boolean);
    const english = [...entry.querySelectorAll(':scope > sense cit[type="trans"] > quote')].map(text).filter(Boolean);
    for (const fr of french) {
      for (const en of english) pairs.push([en, fr]);
    }
  }
  if (!pairs.length) throw new Error("The included FreeDict dictionary contains no usable translations.");
  return pairs;
}
