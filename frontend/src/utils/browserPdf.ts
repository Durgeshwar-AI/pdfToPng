import { PDFDocument } from "@cantoo/pdf-lib";

export async function encryptPdf(file: File, password: string): Promise<Blob> {
  const document = await PDFDocument.load(await file.arrayBuffer());
  document.encrypt({
    ownerPassword: password,
    userPassword: password,
    algorithm: "AES-256",
  });
  return new Blob([await document.save()], { type: "application/pdf" });
}

export async function decryptPdf(file: File, password: string): Promise<Blob> {
  const document = await PDFDocument.load(await file.arrayBuffer(), { password });
  return new Blob([await document.save()], { type: "application/pdf" });
}

export async function compressPdfToTargetSize(
  file: File,
  targetBytes: number,
): Promise<{ blob: Blob; targetReached: boolean }> {
  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("Enter a target size greater than zero.");
  }
  if (file.size <= targetBytes) {
    return { blob: file, targetReached: true };
  }

  const sourceBytes = await file.arrayBuffer();
  const candidates: Blob[] = [file];
  const saveOptions = [true, false];

  for (const useObjectStreams of saveOptions) {
    const document = await PDFDocument.load(sourceBytes.slice(0));
    try {
      const bytes = await document.save({
        useObjectStreams,
        addDefaultPage: false,
      });
      const candidate = new Blob([bytes], { type: "application/pdf" });
      if (candidate.size < file.size) candidates.push(candidate);
    } catch (error) {
      if (
        useObjectStreams &&
        error instanceof Error &&
        error.message.includes("PDF/A-1 forbids object and cross-reference streams.")
      ) {
        continue;
      }
      throw error;
    }
  }

  const withinTarget = candidates.filter(
    (candidate) => candidate.size <= targetBytes,
  );
  const bestCandidate = withinTarget.length
    ? withinTarget.reduce((best, candidate) =>
        candidate.size > best.size ? candidate : best,
      )
    : candidates.reduce((smallest, candidate) =>
        candidate.size < smallest.size ? candidate : smallest,
      );

  return {
    blob: bestCandidate,
    targetReached: bestCandidate.size <= targetBytes,
  };
}

export function downloadBlob(blob: Blob, downloadName: string): string {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = downloadName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return url;
}
