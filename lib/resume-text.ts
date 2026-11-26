import JSZip from "jszip";
import { extractLinks, extractText, getDocumentProxy } from "unpdf";
import type { ResumeKind } from "@/lib/resume-storage";

const EMPTY_PDF =
  "Couldn't read text from this PDF. Try a text-based PDF (not a scan).";
const EMPTY_DOCX =
  "Couldn't read text from this Word file. Try exporting again as .docx.";
const CORRUPT = "Could not read this file. Try re-uploading a PDF or .docx.";

export class ResumeTextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResumeTextError";
  }
}

function decodeXmlEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCharCode(Number.parseInt(n, 16))
    );
}

function collapseBlankLines(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function docxXmlToText(xml: string) {
  const withBreaks = xml
    .replace(/<w:tab\b[^/]*\/>/gi, "\t")
    .replace(/<w:br\b[^/]*\/>/gi, "\n")
    .replace(/<\/w:p>/gi, "\n")
    .replace(/<\/w:tr>/gi, "\n");
  const stripped = withBreaks.replace(/<[^>]+>/g, "");
  return collapseBlankLines(decodeXmlEntities(stripped));
}

const MAX_DOCX_XML_BYTES = 10 * 1024 * 1024; // 10 MB decompressed XML cap (zip-bomb protection)

async function readZipEntryWithLimit(
  file: JSZip.JSZipObject,
  maxBytes: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = file.nodeStream("nodebuffer");
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      stream.pause();
      if ("destroy" in stream && typeof stream.destroy === "function") {
        (stream as NodeJS.ReadableStream & { destroy: () => void }).destroy();
      }
      reject(err);
    };

    stream.on("data", (chunk: Buffer | Uint8Array) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        fail(new ResumeTextError(CORRUPT));
        return;
      }
      chunks.push(buf);
    });

    stream.on("error", () => fail(new ResumeTextError(CORRUPT)));
    stream.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total).toString("utf8"));
    });
  });
}

export async function extractDocxText(buffer: Buffer) {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ResumeTextError(CORRUPT);
  }

  const file = zip.file("word/document.xml");
  if (!file) {
    throw new ResumeTextError(CORRUPT);
  }

  const xml = await readZipEntryWithLimit(file, MAX_DOCX_XML_BYTES);
  const text = docxXmlToText(xml);
  if (!text) {
    throw new ResumeTextError(EMPTY_DOCX);
  }
  return text;
}

export async function extractPdfText(buffer: Buffer) {
  try {
    const bytes = new Uint8Array(buffer);
    const pdf = await getDocumentProxy(bytes);
    const extracted = await extractText(pdf, { mergePages: true });
    const body = Array.isArray(extracted.text)
      ? extracted.text.join("\n")
      : extracted.text;
    let links = "";
    try {
      const found = await extractLinks(pdf);
      if (found.links?.length) {
        links = `\n${found.links.join("\n")}`;
      }
    } catch {
      // Text heuristics still run without annotation URLs.
    }
    const text = collapseBlankLines(`${body ?? ""}${links}`);
    if (!text) {
      throw new ResumeTextError(EMPTY_PDF);
    }
    return text;
  } catch (error) {
    if (error instanceof ResumeTextError) throw error;
    throw new ResumeTextError(CORRUPT);
  }
}

export async function extractResumeText(kind: ResumeKind, buffer: Buffer) {
  if (kind === "docx") return extractDocxText(buffer);
  return extractPdfText(buffer);
}
