import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "sample-resume.pdf");

function pdfString(text) {
  return `(${text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
}

function wrap(text, width) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const summary = wrap(
  "Full-stack engineer with eight years of experience building web applications for hiring teams. Comfortable with TypeScript, React, and Postgres in production.",
  88
);

const experience = [
  "Acme Corp - Senior Software Engineer (2022-present)",
  "Led the careers site rebuild. Shipped application tracking internals used by 40 recruiters.",
  "Northwind Labs - Software Engineer (2018-2022)",
  "Built APIs and dashboards for inventory and billing.",
];

const ops = [];
function tf(font, size) {
  ops.push(`/${font} ${size} Tf`);
}
function td(x, y) {
  ops.push(`${x} ${y} Td`);
}
function tj(text) {
  ops.push(`${pdfString(text)} Tj`);
}

tf("F2", 20);
td(72, 720);
tj("Jane Marie Doe");
tf("F1", 12);
td(0, -18);
tj("Software Engineer");
td(0, -16);
tj("Seattle, WA");
td(0, -16);
tj("jane.doe@example.com  |  +1 (206) 555-0100");
td(0, -14);
tj("https://www.linkedin.com/in/janedoe");
td(0, -14);
tj("https://github.com/janedoe");

tf("F2", 13);
td(0, -28);
tj("Summary");
tf("F1", 11);
for (const line of summary) {
  td(0, -15);
  tj(line);
}

tf("F2", 13);
td(0, -24);
tj("Skills");
tf("F1", 11);
td(0, -15);
tj("TypeScript, React, Node.js, PostgreSQL, Prisma");

tf("F2", 13);
td(0, -24);
tj("Experience");
tf("F1", 11);
for (const line of experience) {
  td(0, -15);
  tj(line);
}

const content = `BT\n${ops.join("\n")}\nET`;
const objects = [
  "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
  "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
  "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
  `4 0 obj\n<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream\nendobj\n`,
  "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
];

let body = "%PDF-1.4\n";
const offsets = [0];
for (const obj of objects) {
  offsets.push(body.length);
  body += obj;
}
const xrefStart = body.length;
let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (let i = 1; i <= objects.length; i++) {
  xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
}
body += xref;
body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, body);
console.log(OUT);
