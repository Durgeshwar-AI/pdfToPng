import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  parse: vi.fn(),
  getImageDimensions: vi.fn(),
  renderImage: vi.fn(),
  convertHeic: vi.fn(),
}));

vi.mock("exifr", () => ({
  default: { parse: mocks.parse },
}));

vi.mock("../utils/browserImage", () => ({
  getImageDimensions: mocks.getImageDimensions,
  renderImage: mocks.renderImage,
}));

vi.mock("heic2any", () => ({
  default: mocks.convertHeic,
}));

import {
  readImageMetadata,
  removePngMetadataChunks,
  stripImageMetadata,
} from "../utils/imageMetadata";

const pngSignature = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function makeChunk(type: string, data = new Uint8Array()): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  new DataView(chunk.buffer).setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  return chunk;
}

function makePng(...chunks: Uint8Array[]): Blob {
  const length =
    pngSignature.length + chunks.reduce((total, chunk) => total + chunk.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  bytes.set(pngSignature, offset);
  offset += pngSignature.length;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new Blob([bytes.buffer], { type: "image/png" });
}

function readPngChunkTypes(bytes: Uint8Array): string[] {
  const types: string[] = [];
  let offset = pngSignature.length;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4)
      .getUint32(0);
    types.push(
      String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)),
    );
    offset += length + 12;
  }
  return types;
}

function makeHeif(...brands: string[]): File {
  const boxLength = 16 + brands.length * 4;
  const bytes = new Uint8Array(boxLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, boxLength);
  bytes.set(new TextEncoder().encode("ftyp"), 4);
  bytes.set(new TextEncoder().encode("heic"), 8);
  brands.forEach((brand, index) => {
    bytes.set(new TextEncoder().encode(brand), 16 + index * 4);
  });
  return new File([bytes.buffer], "camera.heic", { type: "image/heic" });
}

describe("image metadata utilities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts nested EXIF tags and reports all parser fields", async () => {
    const file = new File(["image"], "photo.jpg", {
      type: "image/jpeg",
      lastModified: Date.parse("2024-01-02T03:04:05.000Z"),
    });
    mocks.getImageDimensions.mockResolvedValue({ width: 640, height: 480 });
    mocks.parse.mockResolvedValue({
      Make: "Canon",
      GPS: { Latitude: 45.5, Longitude: -73.6 },
      CapturedAt: new Date("2024-01-02T03:04:05.000Z"),
      Header: new Uint8Array([0x0a, 0xff]),
    });

    const result = await readImageMetadata(file);

    expect(mocks.parse).toHaveBeenCalledWith(file, true);
    expect(result.metadata["GPS.Latitude"]).toBe("45.5");
    expect(result.metadata["GPS.Longitude"]).toBe("-73.6");
    expect(result.metadata.CapturedAt).toBe("2024-01-02T03:04:05.000Z");
    expect(result.metadata.Header).toBe("0a ff");
    expect(result.metadata.Make).toBe("Canon");
    expect(result.embeddedMetadataCount).toBe(5);
  });

  it("still displays parsed tags when the browser cannot decode dimensions", async () => {
    const file = new File(["image"], "photo.heic", { type: "image/heic" });
    mocks.getImageDimensions.mockRejectedValue(
      new Error("Could not read the image in your browser."),
    );
    mocks.parse.mockResolvedValue({ Make: "Camera brand" });

    const result = await readImageMetadata(file);

    expect(result.metadata.Dimensions).toContain(
      "this browser could not decode the image",
    );
    expect(result.metadata.Make).toBe("Camera brand");
  });

  it("converts HEIC to a sanitized PNG for metadata removal", async () => {
    const file = makeHeif("mif1");
    mocks.convertHeic.mockResolvedValue(
      makePng(
        makeChunk("IHDR", new Uint8Array(13)),
        makeChunk("eXIf", new Uint8Array([1])),
        makeChunk("IDAT", new Uint8Array([2])),
        makeChunk("IEND"),
      ),
    );

    const cleaned = await stripImageMetadata(file);

    expect(mocks.convertHeic).toHaveBeenCalledWith({
      blob: file,
      toType: "image/png",
    });
    expect(
      readPngChunkTypes(new Uint8Array(await cleaned.arrayBuffer())),
    ).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  it("rejects HEIC sequences instead of silently dropping frames", async () => {
    const file = makeHeif("mif1", "msf1");

    await expect(stripImageMetadata(file)).rejects.toThrow(
      "HEIC/HEIF image sequences cannot be cleaned without losing frames.",
    );
    expect(mocks.convertHeic).not.toHaveBeenCalled();
  });

  it("removes private and unknown ancillary PNG chunks but keeps image data", async () => {
    const source = makePng(
      makeChunk("IHDR", new Uint8Array(13)),
      makeChunk("eXIf", new Uint8Array([1, 2])),
      makeChunk("tEXt", new Uint8Array([3, 4])),
      makeChunk("vpAg", new Uint8Array([5])),
      makeChunk("tRNS", new Uint8Array([6])),
      makeChunk("IDAT", new Uint8Array([7, 8])),
      makeChunk("IEND"),
    );

    const cleaned = await removePngMetadataChunks(source);
    const types = readPngChunkTypes(new Uint8Array(await cleaned.arrayBuffer()));

    expect(cleaned.type).toBe("image/png");
    expect(types).toEqual(["IHDR", "tRNS", "IDAT", "IEND"]);
  });

  it("converts cleanable images to a metadata-stripped PNG", async () => {
    const file = new File(["source"], "photo.jpg", { type: "image/jpeg" });
    const renderedPng = makePng(
      makeChunk("IHDR", new Uint8Array(13)),
      makeChunk("eXIf", new Uint8Array([1])),
      makeChunk("IDAT", new Uint8Array([2])),
      makeChunk("IEND"),
    );
    mocks.getImageDimensions.mockResolvedValue({ width: 10, height: 20 });
    mocks.renderImage.mockResolvedValue(renderedPng);

    const cleaned = await stripImageMetadata(file);

    expect(mocks.renderImage).toHaveBeenCalledWith(
      file,
      10,
      20,
      undefined,
      "image/png",
    );
    expect(
      readPngChunkTypes(new Uint8Array(await cleaned.arrayBuffer())),
    ).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  it("rejects animated PNGs instead of flattening their frames", async () => {
    const animatedPng = makePng(
      makeChunk("IHDR", new Uint8Array(13)),
      makeChunk("acTL", new Uint8Array(8)),
      makeChunk("IEND"),
    );
    const file = new File([animatedPng], "animation.png", {
      type: "image/png",
    });

    await expect(stripImageMetadata(file)).rejects.toThrow(
      "Animated or invalid PNG images cannot be cleaned without losing frames.",
    );
    expect(mocks.renderImage).not.toHaveBeenCalled();
  });

  it("rejects animated WebP files instead of flattening their frames", async () => {
    const webp = new Uint8Array([
      ...new TextEncoder().encode("RIFF"),
      0,
      0,
      0,
      0,
      ...new TextEncoder().encode("WEBP"),
      ...new TextEncoder().encode("ANIM"),
      0,
      0,
      0,
      0,
    ]);
    const file = new File([webp], "animation.webp", { type: "image/webp" });

    await expect(stripImageMetadata(file)).rejects.toThrow(
      "Animated WebP images cannot be cleaned without losing frames.",
    );
    expect(mocks.renderImage).not.toHaveBeenCalled();
  });
});
