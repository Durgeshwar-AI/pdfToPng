import { getImageDimensions, renderImage } from "./browserImage";

const MIN_QUALITY = 0.05;
const MAX_QUALITY = 0.95;
const QUALITY_SEARCH_STEPS = 8;
const MAX_RESIZE_STEPS = 8;

export async function compressImageToTargetSize(
  file: File,
  mimeType: string,
  targetBytes: number,
): Promise<Blob> {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("Enter a target size greater than zero.");
  }

  const { width: originalWidth, height: originalHeight } =
    await getImageDimensions(file);
  const isLossy = mimeType === "image/jpeg" || mimeType === "image/webp";
  let width = originalWidth;
  let height = originalHeight;
  let smallestBlob: Blob | null = null;

  for (let resizeStep = 0; resizeStep <= MAX_RESIZE_STEPS; resizeStep += 1) {
    let bestFit: Blob | null = null;
    let bestFitQuality = -1;
    let smallestAtDimensions: Blob | null = null;

    const encode = async (quality: number) => {
      const blob = await renderImage(
        file,
        width,
        height,
        undefined,
        mimeType,
        quality,
      );
      if (!smallestAtDimensions || blob.size < smallestAtDimensions.size) {
        smallestAtDimensions = blob;
      }
      if (!smallestBlob || blob.size < smallestBlob.size) {
        smallestBlob = blob;
      }
      if (blob.size <= targetBytes && quality > bestFitQuality) {
        bestFit = blob;
        bestFitQuality = quality;
      }
      return blob;
    };

    if (isLossy) {
      const highestQualityBlob = await encode(MAX_QUALITY);
      if (highestQualityBlob.size <= targetBytes) return highestQualityBlob;

      let low = MIN_QUALITY;
      let high = MAX_QUALITY;
      for (let step = 0; step < QUALITY_SEARCH_STEPS; step += 1) {
        const quality = (low + high) / 2;
        const blob = await encode(quality);
        if (blob.size <= targetBytes) {
          low = quality;
        } else {
          high = quality;
        }
      }

      if (bestFit) return bestFit;
    } else {
      const blob = await encode(MAX_QUALITY);
      if (blob.size <= targetBytes) return blob;
    }

    if (!smallestAtDimensions) {
      throw new Error("Your browser could not create the compressed image.");
    }
    if (width === 1 && height === 1) break;

    const scale = Math.min(
      0.95,
      Math.sqrt(targetBytes / smallestAtDimensions.size) * 0.95,
    );
    const nextWidth = Math.max(1, Math.floor(width * scale));
    const nextHeight = Math.max(1, Math.floor(height * scale));
    if (nextWidth === width && nextHeight === height) {
      if (width >= height && width > 1) width -= 1;
      else if (height > 1) height -= 1;
      else break;
    } else {
      width = nextWidth;
      height = nextHeight;
    }
  }

  if (!smallestBlob) {
    throw new Error("Your browser could not create the compressed image.");
  }
  return smallestBlob;
}
