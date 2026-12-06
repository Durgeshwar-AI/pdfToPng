import { Document, PageBreak, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

export type PdfTextPage = string[][];

interface PositionedText {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  if (typeof item !== "object" || item === null) return false;
  const candidate = item as Partial<PdfTextItem>;
  return (
    typeof candidate.str === "string" &&
    Array.isArray(candidate.transform) &&
    typeof candidate.width === "number"
  );
}

function buildRows(items: readonly unknown[]): PdfTextPage {
  const positionedItems: PositionedText[] = items
    .filter(isPdfTextItem)
    .map((item) => ({
      text: item.str.trim(),
      x: item.transform[4] ?? 0,
      y: item.transform[5] ?? 0,
      width: item.width,
      fontSize: Math.max(
        1,
        Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0),
      ),
    }))
    .filter((item) => item.text.length > 0)
    .sort((left, right) => right.y - left.y || left.x - right.x);

  const lines: Array<{ y: number; items: PositionedText[] }> = [];
  for (const item of positionedItems) {
    const line = lines[lines.length - 1];
    if (!line || Math.abs(line.y - item.y) > 3) {
      lines.push({ y: item.y, items: [item] });
    } else {
      line.items.push(item);
      line.y = (line.y * (line.items.length - 1) + item.y) / line.items.length;
    }
  }

  return lines.map(({ items: lineItems }) => {
    const cells = [""];
    let previousItem: PositionedText | undefined;

    for (const item of lineItems.sort((left, right) => left.x - right.x)) {
      const gap = previousItem
        ? item.x - previousItem.x - previousItem.width
        : 0;
      const columnGap = Math.max(14, item.fontSize * 1.4);
      if (previousItem && gap > columnGap) {
        cells.push(item.text);
      } else {
        const space = previousItem && gap > Math.max(1, item.fontSize * 0.15)
          ? " "
          : "";
        cells[cells.length - 1] += `${space}${item.text}`;
      }
      previousItem = item;
    }

    return cells.map((cell) => cell.trim()).filter(Boolean);
  }).filter((row) => row.length > 0);
}

export async function readPdfTextPages(file: File): Promise<PdfTextPage[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: await file.arrayBuffer(),
    verbosity: 0,
  });

  try {
    const pdf = await loadingTask.promise;
    const pages: PdfTextPage[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(buildRows(content.items));
      page.cleanup();
    }

    if (!pages.some((page) => page.length > 0)) {
      throw new Error(
        "No selectable text was found. Scanned PDFs are not supported.",
      );
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

export async function createDocxFromPdfPages(
  pages: PdfTextPage[],
): Promise<Blob> {
  const paragraphs: Paragraph[] = [];

  pages.forEach((rows, pageIndex) => {
    if (pageIndex > 0) {
      paragraphs.push(new Paragraph({ children: [new PageBreak()] }));
    }
    rows.forEach((row) => {
      paragraphs.push(new Paragraph({ text: row.join("    ") }));
    });
  });

  const document = new Document({ sections: [{ children: paragraphs }] });
  return Packer.toBlob(document);
}

function escapeXml(value: string): string {
  const xmlSafeValue = Array.from(value)
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return (
        codePoint === 0x9 ||
        codePoint === 0xa ||
        codePoint === 0xd ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 &&
          codePoint <= 0x10ffff &&
          codePoint % 0x10000 < 0xfffe)
      );
    })
    .join("");

  return xmlSafeValue
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(columnIndex: number): string {
  let name = "";
  let index = columnIndex;
  while (index > 0) {
    const remainder = (index - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    index = Math.floor((index - 1) / 26);
  }
  return name;
}

function makeWorksheet(rows: PdfTextPage): string {
  const rowXml = rows
    .map((row, rowIndex) => {
      if (row.length > 16384) {
        throw new Error("A PDF row exceeds Excel's 16,384-column limit.");
      }

      const cellXml = row
        .map((cell, cellIndex) => {
          const reference = `${columnName(cellIndex + 1)}${rowIndex + 1}`;
          return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cellXml}</row>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`;
}

export async function createXlsxFromPdfPages(
  pages: PdfTextPage[],
): Promise<Blob> {
  const populatedPages = pages
    .map((rows, pageIndex) => ({ rows, pageIndex }))
    .filter(({ rows }) => rows.length > 0);
  if (populatedPages.length === 0) {
    throw new Error("No selectable text was found in the PDF.");
  }

  const zip = new JSZip();
  const sheetContentTypes = populatedPages
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetContentTypes}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );

  const sheets = populatedPages
    .map(
      ({ pageIndex }, index) =>
        `<sheet name="Page ${pageIndex + 1}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join("");
  const workbookRelationships = populatedPages
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join("");
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRelationships}</Relationships>`,
  );

  populatedPages.forEach(({ rows }, index) => {
    if (rows.length > 1048576) {
      throw new Error("A PDF page exceeds Excel's 1,048,576-row limit.");
    }
    zip.file(`xl/worksheets/sheet${index + 1}.xml`, makeWorksheet(rows));
  });

  return zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
