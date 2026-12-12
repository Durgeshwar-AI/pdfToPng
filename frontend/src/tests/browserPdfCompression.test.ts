import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import { compressPdfToTargetSize } from "../utils/browserPdf";

describe("compressPdfToTargetSize", () => {
  it("preserves pages and reports when the target cannot be reached", async () => {
    const sourceDocument = await PDFDocument.create();
    sourceDocument.addPage();
    const sourceBytes = await sourceDocument.save({
      useObjectStreams: false,
      addDefaultPage: false,
    });
    const file = new File([sourceBytes], "sample.pdf", {
      type: "application/pdf",
    });

    const result = await compressPdfToTargetSize(file, 1);
    const outputDocument = await PDFDocument.load(
      await result.blob.arrayBuffer(),
    );

    expect(result.targetReached).toBe(false);
    expect(result.blob.size).toBeLessThanOrEqual(file.size);
    expect(outputDocument.getPageCount()).toBe(1);
  });

  it("rejects a non-positive target", async () => {
    await expect(
      compressPdfToTargetSize(new File(["pdf"], "sample.pdf"), 0),
    ).rejects.toThrow("Enter a target size greater than zero.");
  });
});
