// Writes a PDF file from drawing instructions. A4, Helvetica, text and lines only.
import { plain, textWidth } from "./pdf-text.js";

const esc = (s) => plain(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const num = (n) => (Math.round(n * 100) / 100).toString();

export class Page {
  constructor() {
    this.ops = [];
  }

  text(x, y, s, size = 11, bold = false, align = "left") {
    const w = textWidth(s, size, bold);
    const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    this.ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${num(left)} ${num(y)} Td (${esc(s)}) Tj ET`);
  }

  line(x1, y1, x2, y2, width = 0.6) {
    this.ops.push(`${width} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
  }

  stream() {
    return this.ops.join("\n");
  }
}

export function assemble(streams, width, height) {
  const objects = [];
  const add = (body) => objects.push(body);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids = [];
  for (const s of streams) {
    const contentId = add(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    kids.push(pageId);
  }
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`;

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
