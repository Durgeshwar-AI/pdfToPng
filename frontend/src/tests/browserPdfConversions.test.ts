import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDocumentMock } = vi.hoisted(() => ({
  getDocumentMock: vi.fn(),
}));

vi.mock("pdfjs-dist/legacy/build/pdf", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: getDocumentMock,
}));

vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url", () => ({
  default: "mock-pdf-worker.js",
}));

import {
  createDocxFromPdfPages,
  createXlsxFromPdfPages,
  readPdfLayoutPages,
  readPdfTextPages,
} from "../utils/browserPdfConversions";
import { validateBrowserPdf } from "../utils/pdfFileValidation";

function createTextItem(
  str: string,
  x: number,
  y: number,
  width: number,
  fontName = "Arial",
) {
  return {
    str,
    width,
    fontName,
    transform: [10, 0, 0, 10, x, y],
  };
}

describe("browser PDF conversions", () => {
  beforeEach(() => {
    getDocumentMock.mockReset();
  });

  it("validates PDF type, size, and empty files before processing", async () => {
    await expect(
      validateBrowserPdf(new File(["pdf"], "report.pdf", { type: "" })),
    ).resolves.toMatchObject({ isValid: true });
    await expect(
      validateBrowserPdf(new File(["text"], "notes.txt", { type: "text/plain" })),
    ).resolves.toMatchObject({ isValid: false });
    await expect(
      validateBrowserPdf(new File([], "empty.pdf", { type: "application/pdf" })),
    ).resolves.toMatchObject({ isValid: false, message: "The selected PDF is empty." });
    const oversizedPdf = new File(["pdf"], "large.pdf", {
      type: "application/pdf",
    });
    Object.defineProperty(oversizedPdf, "size", {
      value: 50 * 1024 * 1024 + 1,
    });
    await expect(validateBrowserPdf(oversizedPdf)).resolves.toMatchObject({
      isValid: false,
      message: "Please select a PDF up to 50 MB.",
    });
  });

  it("reads text and separates aligned columns locally from each PDF page", async () => {
    const firstPage = {
      getTextContent: vi.fn().mockResolvedValue({
        items: [
          createTextItem("Name", 10, 100, 30),
          createTextItem("Score", 100, 100, 30),
          createTextItem("A&B", 10, 80, 20),
          createTextItem("9", 100, 80, 8),
        ],
      }),
      cleanup: vi.fn(),
    };
    const secondPage = {
      getTextContent: vi.fn().mockResolvedValue({
        items: [createTextItem("Next page", 10, 100, 60)],
      }),
      cleanup: vi.fn(),
    };
    const destroy = vi.fn().mockResolvedValue(undefined);
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: vi.fn()
          .mockResolvedValueOnce(firstPage)
          .mockResolvedValueOnce(secondPage),
      }),
      destroy,
    });

    const file = new File(["local pdf bytes"], "report.pdf", {
      type: "application/pdf",
    });
    const pages = await readPdfTextPages(file);

    expect(pages).toEqual([
      [["Name", "Score"], ["A&B", "9"]],
      [["Next page"]],
    ]);
    expect(getDocumentMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.any(ArrayBuffer) }),
    );
    expect(destroy).toHaveBeenCalledOnce();
    expect(firstPage.cleanup).toHaveBeenCalledOnce();
  });

  it("preserves aligned table rows, font emphasis, and page breaks in DOCX", async () => {
    const firstPage = {
      getTextContent: vi.fn().mockResolvedValue({
        items: [
          createTextItem("Name", 10, 100, 30, "Arial-Bold"),
          createTextItem("Score", 100, 100, 30, "Arial-Bold"),
          createTextItem("A&B", 10, 80, 20),
          createTextItem("9", 100, 80, 8),
        ],
        styles: {
          "Arial-Bold": { fontFamily: "Arial" },
          Arial: { fontFamily: "Arial" },
        },
      }),
      cleanup: vi.fn(),
    };
    const secondPage = {
      getTextContent: vi.fn().mockResolvedValue({
        items: [createTextItem("Next page", 10, 100, 60)],
        styles: { Arial: { fontFamily: "Arial" } },
      }),
      cleanup: vi.fn(),
    };
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: vi.fn()
          .mockResolvedValueOnce(firstPage)
          .mockResolvedValueOnce(secondPage),
      }),
      destroy: vi.fn().mockResolvedValue(undefined),
    });

    const pages = await readPdfLayoutPages(
      new File(["local pdf bytes"], "report.pdf", { type: "application/pdf" }),
    );
    const blob = await createDocxFromPdfPages(pages);
    const archive = await JSZip.loadAsync(blob);
    const documentXml = await archive.file("word/document.xml")?.async("text");

    expect(documentXml).toContain("Name");
    expect(documentXml).toContain("A&amp;B");
    expect(documentXml.match(/<w:tbl>/g)).toHaveLength(1);
    expect(documentXml).toContain("<w:b/>");
    expect(documentXml).toContain('w:type="page"');
  });

  it("creates a multi-sheet XLSX with escaped cell text", async () => {
    const blob = await createXlsxFromPdfPages([
      [["Name", "Score"], ["A&B", "9"]],
      [["Next page"]],
    ]);
    const archive = await JSZip.loadAsync(blob);
    const workbookXml = await archive.file("xl/workbook.xml")?.async("text");
    const firstSheetXml = await archive
      .file("xl/worksheets/sheet1.xml")
      ?.async("text");
    const secondSheetXml = await archive
      .file("xl/worksheets/sheet2.xml")
      ?.async("text");

    expect(workbookXml).toContain('name="Page 1"');
    expect(workbookXml).toContain('name="Page 2"');
    expect(firstSheetXml).toContain('r="B2"');
    expect(firstSheetXml).toContain("A&amp;B");
    expect(secondSheetXml).toContain("Next page");
  });
});
