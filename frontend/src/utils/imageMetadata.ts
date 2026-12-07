import exifr from "exifr";
import { getImageDimensions, renderImage } from "./browserImage";

export type ImageMetadata = Record<string, string>;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PRESERVED_PNG_CHUNKS = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "sRGB",
  "gAMA",
  "cHRM",
  "bKGD",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(value)
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    " ",
  );
}

function formatMetadataValue(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof ArrayBuffer) {
    return bytesToHex(new Uint8Array(value));
  }
  if (ArrayBuffer.isView(value)) {
    return bytesToHex(
      new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
    );
  }
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return String(value);

  return (
    JSON.stringify(
      value,
      (_key, nestedValue: unknown) => {
        if (typeof nestedValue === "bigint") return nestedValue.toString();
        if (nestedValue instanceof Date) return nestedValue.toISOString();
        if (nestedValue instanceof ArrayBuffer) {
          return bytesToHex(new Uint8Array(nestedValue));
        }
        if (ArrayBuffer.isView(nestedValue)) {
          return bytesToHex(
            new Uint8Array(
              nestedValue.buffer,
              nestedValue.byteOffset,
              nestedValue.byteLength,
            ),
          );
        }
        return nestedValue;
      },
      2,
    ) ?? String(value)
  );
}

function flattenMetadata(
  value: unknown,
  prefix = "",
  result: ImageMetadata = {},
): ImageMetadata {
  if (!isRecord(value)) return result;

  for (const [key, nestedValue] of Object.entries(value)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (isRecord(nestedValue)) {
      flattenMetadata(nestedValue, fullKey, result);
    } else {
      result[fullKey] = formatMetadataValue(nestedValue);
    }
  }
  return result;
}

export async function readImageMetadata(file: File): Promise<{
  metadata: ImageMetadata;
  embeddedMetadataCount: number;
}> {
  const [dimensionsResult, metadataResult] = await Promise.allSettled([
    getImageDimensions(file),
    exifr.parse(file, true),
  ]);
  if (metadataResult.status === "rejected") throw metadataResult.reason;

  const dimensions =
    dimensionsResult.status === "fulfilled" ? dimensionsResult.value : null;
  const embeddedMetadata = flattenMetadata(metadataResult.value);

  return {
    metadata: {
      FileName: file.name,
      FileType: file.type || "Unknown",
      FileSize: `${(file.size / 1024).toFixed(1)} KB`,
      ...(dimensions
        ? {
            Width: `${dimensions.width} px`,
            Height: `${dimensions.height} px`,
          }
        : {
            Dimensions:
              "Unavailable because this browser could not decode the image.",
          }),
      FileLastModified: new Date(file.lastModified).toISOString(),
      ...embeddedMetadata,
    },
    embeddedMetadataCount: Object.keys(embeddedMetadata).length,
  };
}

function imageFormat(file: File): "jpeg" | "png" | "webp" | null {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type === "image/jpeg" || type === "image/jpg" || /\.(jpe?g)$/.test(name)) {
    return "jpeg";
  }
  if (type === "image/png" || name.endsWith(".png")) return "png";
  if (type === "image/webp" || name.endsWith(".webp")) return "webp";
  return null;
}

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
  );
}

function hasPngAnimation(bytes: Uint8Array): boolean {
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(
      bytes.buffer,
      bytes.byteOffset + offset,
      4,
    ).getUint32(0);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const nextOffset = offset + length + 12;
    if (nextOffset > bytes.length) {
      throw new Error("The PNG file contains an invalid chunk length.");
    }
    if (type === "acTL") return true;
    if (type === "IEND") return false;
    offset = nextOffset;
  }
  throw new Error("The PNG file is incomplete.");
}

function hasWebpAnimation(bytes: Uint8Array): boolean {
  if (
    bytes.length < 12 ||
    String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
    String.fromCharCode(...bytes.subarray(8, 12)) !== "WEBP"
  ) {
    throw new Error("The WebP file has an invalid container header.");
  }

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const length = new DataView(
      bytes.buffer,
      bytes.byteOffset + offset + 4,
      4,
    ).getUint32(0, true);
    const nextOffset = offset + 8 + length + (length % 2);
    if (nextOffset > bytes.length) {
      throw new Error("The WebP file contains an invalid chunk length.");
    }
    if (type === "ANIM" || type === "ANMF") return true;
    offset = nextOffset;
  }
  return false;
}

export async function removePngMetadataChunks(blob: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!isPng(bytes)) {
    throw new Error("The browser did not produce a valid PNG image.");
  }

  const chunks: Uint8Array[] = [bytes.subarray(0, PNG_SIGNATURE.length)];
  let offset = PNG_SIGNATURE.length;
  let foundEnd = false;

  while (offset + 12 <= bytes.length) {
    const length = new DataView(
      bytes.buffer,
      bytes.byteOffset + offset,
      4,
    ).getUint32(0);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const nextOffset = offset + length + 12;
    if (nextOffset > bytes.length) {
      throw new Error("The PNG file contains an invalid chunk length.");
    }

    if (PRESERVED_PNG_CHUNKS.has(type)) {
      chunks.push(bytes.subarray(offset, nextOffset));
    }
    offset = nextOffset;

    if (type === "IEND") {
      foundEnd = true;
      break;
    }
  }

  if (!foundEnd) throw new Error("The PNG file is incomplete.");

  const output = new Uint8Array(
    chunks.reduce((total, chunk) => total + chunk.length, 0),
  );
  let outputOffset = 0;
  for (const chunk of chunks) {
    output.set(chunk, outputOffset);
    outputOffset += chunk.length;
  }
  return new Blob([output], { type: "image/png" });
}

function heifFormat(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    type === "image/heic" ||
    type === "image/heif" ||
    type === "image/heic-sequence" ||
    type === "image/heif-sequence" ||
    /\.(heic|heif)$/.test(name)
  );
}

function isHeifImageSequence(bytes: Uint8Array): boolean {
  if (
    bytes.length < 16 ||
    String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp"
  ) {
    throw new Error("The HEIC/HEIF file has an invalid container header.");
  }

  const boxLength = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint32(0);
  if (boxLength < 16 || boxLength > bytes.length) {
    throw new Error("The HEIC/HEIF file has an invalid container header.");
  }

  const sequenceBrands = new Set(["hevc", "hevx", "hevm", "hevs", "msf1"]);
  const majorBrand = String.fromCharCode(...bytes.subarray(8, 12));
  if (sequenceBrands.has(majorBrand)) return true;
  for (let offset = 16; offset + 4 <= boxLength; offset += 4) {
    const brand = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    if (sequenceBrands.has(brand)) return true;
  }
  return false;
}

async function convertHeifToPng(file: File): Promise<Blob> {
  const { default: heic2any } = await import("heic2any");
  const converted = await heic2any({ blob: file, toType: "image/png" });
  if (Array.isArray(converted)) {
    if (converted.length !== 1) {
      throw new Error(
        "Multi-image HEIC/HEIF files cannot be cleaned without losing images.",
      );
    }
    return converted[0];
  }
  return converted;
}

export async function stripImageMetadata(file: File): Promise<Blob> {
  if (heifFormat(file)) {
    const sourceBytes = new Uint8Array(await file.arrayBuffer());
    if (
      file.type.toLowerCase().endsWith("-sequence") ||
      isHeifImageSequence(sourceBytes)
    ) {
      throw new Error(
        "HEIC/HEIF image sequences cannot be cleaned without losing frames.",
      );
    }
    const converted = await convertHeifToPng(file);
    if (converted.type !== "image/png") {
      throw new Error("The browser could not convert this HEIC/HEIF image to PNG.");
    }
    return removePngMetadataChunks(converted);
  }

  const format = imageFormat(file);
  if (!format) {
    throw new Error(
      "Metadata cleaning supports JPEG, PNG, and WebP images only.",
    );
  }

  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  if (
    format === "png" &&
    (!isPng(sourceBytes) || hasPngAnimation(sourceBytes))
  ) {
    throw new Error(
      "Animated or invalid PNG images cannot be cleaned without losing frames.",
    );
  }
  if (format === "webp" && hasWebpAnimation(sourceBytes)) {
    throw new Error(
      "Animated WebP images cannot be cleaned without losing frames.",
    );
  }

  const dimensions = await getImageDimensions(file);
  const png = await renderImage(
    file,
    dimensions.width,
    dimensions.height,
    undefined,
    "image/png",
  );
  return removePngMetadataChunks(png);
}
