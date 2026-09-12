import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { extractDocxText, extractPdfText, extractResumeText } from "@/lib/resume-text";

function makePdf(text: string) {
  const safe = text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  const content = `BT /F1 12 Tf 72 700 Td (${safe}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(body.length);
    body += obj;
  }
  const xrefStart = body.length;
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  for (let i = 1; i <= 5; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += xref;
  body += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}

async function makeDocx(paragraphs: string[]) {
  const zip = new JSZip();
  const body = paragraphs
    .map(
      (p) =>
        `<w:p><w:r><w:t xml:space="preserve">${p
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")}</w:t></w:r></w:p>`
    )
    .join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
}

describe("resume text extraction", () => {
  it("reads paragraphs from a .docx zip", async () => {
    const buffer = await makeDocx([
      "Jane Doe",
      "jane@example.com",
      "Skills",
      "TypeScript, React",
    ]);
    const text = await extractDocxText(buffer);
    expect(text).toMatch(/Jane Doe/);
    expect(text).toMatch(/jane@example.com/);
    expect(text).toMatch(/TypeScript/);
  });

  it("extractResumeText routes docx buffers", async () => {
    const buffer = await makeDocx(["hello-docx"]);
    await expect(extractResumeText("docx", buffer)).resolves.toMatch(/hello-docx/);
  });

  it("reads text from a simple PDF", async () => {
    const buffer = makePdf("Jane Doe jane@example.com");
    const text = await extractPdfText(buffer);
    expect(text.toLowerCase()).toMatch(/jane/);
    expect(text.toLowerCase()).toMatch(/example\.com/);
  });
});
