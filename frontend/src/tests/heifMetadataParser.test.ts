import { describe, expect, it } from "vitest";
import exifr from "exifr";

function makeMinimalHeic(): File {
  const bytes = new Uint8Array(32);
  const view = new DataView(bytes.buffer);

  view.setUint32(0, 20);
  bytes.set(new TextEncoder().encode("ftyp"), 4);
  bytes.set(new TextEncoder().encode("mif1"), 8);
  bytes.set(new TextEncoder().encode("heic"), 16);
  view.setUint32(20, 12);
  bytes.set(new TextEncoder().encode("meta"), 24);

  return new File([bytes.buffer], "camera.heic", { type: "image/heic" });
}

describe("HEIC metadata parser", () => {
  it("recognizes HEIC containers in the browser parser", async () => {
    await expect(exifr.parse(makeMinimalHeic(), true)).resolves.toBeUndefined();
  });
});
