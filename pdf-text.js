// Text measuring for the Invoice PDF. The standard PDF fonts only cover Western letters,
// so macrons, emoji and other symbols are simplified before they are measured or written.
const WIDTHS = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD_EXTRA = 1.06;

export function plain(text) {
  return String(text ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7e]/g, "?");
}

export function textWidth(text, size, bold = false) {
  let units = 0;
  for (const ch of plain(text)) units += WIDTHS[ch.charCodeAt(0) - 32] ?? 556;
  return (units / 1000) * size * (bold ? BOLD_EXTRA : 1);
}

// Breaks text into lines no wider than maxWidth. A single word wider than that is cut.
export function wrap(text, size, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of plain(text).split(" ").filter(Boolean)) {
    let piece = word;
    while (textWidth(piece, size) > maxWidth && piece.length > 1) {
      let cut = piece.length - 1;
      while (cut > 1 && textWidth(piece.slice(0, cut), size) > maxWidth) cut -= 1;
      if (line) {
        lines.push(line);
        line = "";
      }
      lines.push(piece.slice(0, cut));
      piece = piece.slice(cut);
    }
    const next = line ? `${line} ${piece}` : piece;
    if (textWidth(next, size) <= maxWidth) {
      line = next;
    } else {
      lines.push(line);
      line = piece;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
