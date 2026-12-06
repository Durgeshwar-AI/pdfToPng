import {
  BorderStyle,
  Document,
  PageBreak,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

export type PdfTextPage = string[][];

export interface PdfTextRun {
  text: string;
  fontSize: number;
  fontFamily?: string;
  bold: boolean;
  italics: boolean;
}

export interface PdfTextCell {
  x: number;
  runs: PdfTextRun[];
}

export interface PdfTextLine {
  y: number;
  fontSize: number;
  cells: PdfTextCell[];
}

export type PdfLayoutPage = PdfTextLine[];

interface PositionedText extends PdfTextRun {
  x: number;
  y: number;
  width: number;
}

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  fontName?: string;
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

function buildLayoutLines(
  items: readonly unknown[],
  styles: Record<string, { fontFamily?: string }>,
): PdfLayoutPage {
  const positionedItems: PositionedText[] = items
    .filter(isPdfTextItem)
    .map((item) => {
      const fontName = item.fontName ?? "";
      const fontFamily = styles[fontName]?.fontFamily;
      const fontTraits = `${fontName} ${fontFamily ?? ""}`;
      const fontSize =
        Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0) ||
        Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0);

      return {
        text: item.str.trim(),
        x: item.transform[4] ?? 0,
        y: item.transform[5] ?? 0,
        width: item.width,
        fontSize: Math.max(1, fontSize),
        fontFamily,
        bold: /(bold|black|heavy|demi|semibold)/i.test(fontTraits),
        italics: /(italic|oblique)/i.test(fontTraits),
      };
    })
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

  return lines.map(({ y, items: lineItems }) => {
    const cells: PdfTextCell[] = [];
    let previousItem: PositionedText | undefined;

    for (const item of lineItems.sort((left, right) => left.x - right.x)) {
      const gap = previousItem
        ? item.x - previousItem.x - previousItem.width
        : 0;
      const columnGap = Math.max(14, item.fontSize * 1.4);
      if (!previousItem || gap > columnGap) {
        cells.push({
          x: item.x,
          runs: [{ ...item, text: item.text }],
        });
      } else {
        const space =
          gap > Math.max(1, item.fontSize * 0.15) ? " " : "";
        cells[cells.length - 1].runs.push({
          ...item,
          text: `${space}${item.text}`,
        });
      }
      previousItem = item;
    }

    const fontSize = lineItems[0]?.fontSize ?? 12;
    return { y, fontSize, cells };
  });
}

function getCellText(cell: PdfTextCell): string {
  return cell.runs.map((run) => run.text).join("").trim();
}

function getLineCells(line: PdfTextLine): string[] {
  return line.cells.map(getCellText).filter(Boolean);
}

async function extractPdfLayoutPages(file: File): Promise<PdfLayoutPage[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: await file.arrayBuffer(),
    verbosity: 0,
  });

  try {
    const pdf = await loadingTask.promise;
    const pages: PdfLayoutPage[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(buildLayoutLines(content.items, content.styles ?? {}));
      page.cleanup();
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

function ensureSelectableText(pages: PdfLayoutPage[]): void {
  if (!pages.some((page) => page.some((line) => getLineCells(line).length > 0))) {
    throw new Error(
      "No selectable text was found. Scanned PDFs are not supported.",
    );
  }
}

export async function readPdfLayoutPages(file: File): Promise<PdfLayoutPage[]> {
  const pages = await extractPdfLayoutPages(file);
  ensureSelectableText(pages);
  return pages;
}

export async function readPdfTextPages(file: File): Promise<PdfTextPage[]> {
  const pages = await readPdfLayoutPages(file);
  return pages.map((page) => page.map(getLineCells).filter((row) => row.length));
}

function makeDocxTextRuns(runs: PdfTextRun[]): TextRun[] {
  return runs.map(
    (run) =>
      new TextRun({
        text: run.text,
        font: run.fontFamily,
        size: Math.max(12, Math.round(run.fontSize * 2)),
        bold: run.bold || undefined,
        italics: run.italics || undefined,
      }),
  );
}

function makeDocxParagraph(line: PdfTextLine): Paragraph {
  const runs = line.cells.flatMap((cell, cellIndex) => [
    ...(cellIndex > 0 ? [new TextRun({ text: "    " })] : []),
    ...makeDocxTextRuns(cell.runs),
  ]);
  return new Paragraph({ children: runs, spacing: { after: 100 } });
}

function isAlignedWith(
  firstLine: PdfTextLine,
  candidate: PdfTextLine,
): boolean {
  return (
    candidate.cells.length === firstLine.cells.length &&
    candidate.cells.every(
      (cell, index) =>
        Math.abs(cell.x - firstLine.cells[index].x) <= 14,
    )
  );
}

function makeDocxTable(lines: PdfTextLine[]): Table {
  const columnCount = lines[0].cells.length;
  const border = { style: BorderStyle.SINGLE, size: 4, color: "D1D5DB" };
  const rows = lines.map(
    (line, rowIndex) =>
      new TableRow({
        tableHeader: rowIndex === 0,
        children: line.cells.map(
          (cell) =>
            new TableCell({
              width: {
                size: 100 / columnCount,
                type: WidthType.PERCENTAGE,
              },
              children: [
                new Paragraph({ children: makeDocxTextRuns(cell.runs) }),
              ],
            }),
        ),
      }),
  );

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: border,
      bottom: border,
      left: border,
      right: border,
      insideHorizontal: border,
      insideVertical: border,
    },
  });
}

export async function createDocxFromPdfPages(
  pages: PdfLayoutPage[],
): Promise<Blob> {
  const children: Array<Paragraph | Table> = [];

  pages.forEach((rows, pageIndex) => {
    if (pageIndex > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    let lineIndex = 0;
    while (lineIndex < rows.length) {
      const line = rows[lineIndex];
      if (line.cells.length < 2) {
        children.push(makeDocxParagraph(line));
        lineIndex += 1;
        continue;
      }

      let tableEnd = lineIndex + 1;
      while (
        tableEnd < rows.length &&
        isAlignedWith(line, rows[tableEnd]) &&
        rows[tableEnd - 1].y - rows[tableEnd].y <=
          Math.max(line.fontSize * 2.5, 24)
      ) {
        tableEnd += 1;
      }

      if (tableEnd - lineIndex > 1 || line.cells.length > 2) {
        children.push(makeDocxTable(rows.slice(lineIndex, tableEnd)));
        lineIndex = tableEnd;
      } else {
        children.push(makeDocxParagraph(line));
        lineIndex += 1;
      }
    }
  });

  const document = new Document({ sections: [{ children }] });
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
