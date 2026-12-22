// Each line starts its own turn. An optional speaker label can be on the line above.
const speakerLabel = /^([\p{Lu}][\p{L}\p{M}.’'-]*(?: +[\p{L}\p{M}.’'-]+){0,2})\s*:\s*(.*)$/u;

export function parseTranscript(value) {
  const turns = [];
  let speaker = "";
  for (const raw of value.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const columns = raw.split("\t");
    if (columns.length > 2) throw new Error("Use one French line or one English–French tab-separated pair per turn.");
    const [left, right] = columns;
    const en = right === undefined ? "" : left.trim();
    let fr = (right ?? left).trim();
    const label = fr.match(speakerLabel);
    if (label) {
      speaker = label[1];
      fr = label[2].trim();
    }
    if (!fr && !en) continue;
    turns.push({ en, fr, ...(speaker ? { speaker } : {}) });
    speaker = "";
  }
  return turns;
}
