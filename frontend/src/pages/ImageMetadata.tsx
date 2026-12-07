import React, { useCallback, useState } from "react";
import { Check, Copy, Download, Info } from "lucide-react";
import ToolPageTemplate from "../components/ToolPageTemplate";
import {
  toastDismiss,
  toastError,
  toastLoading,
  toastSuccess,
} from "../utils/toast";
import { downloadImage } from "../utils/browserImage";
import {
  ImageMetadata as ImageMetadataValues,
  readImageMetadata,
  stripImageMetadata,
} from "../utils/imageMetadata";

interface ToolContext {
  file: File | null;
  loading: boolean;
  setLoading: (loading: boolean) => void;
  addToHistory: (url: string, name: string) => void;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function ImageMetadata() {
  const [metadata, setMetadata] = useState<ImageMetadataValues | null>(null);
  const [embeddedMetadataCount, setEmbeddedMetadataCount] = useState(0);
  const [cleaningNotice, setCleaningNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const validateFile = useCallback(async (file: File) => {
    const hasImageMimeType = file.type.startsWith("image/");
    const hasImageExtension = /\.(avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i.test(
      file.name,
    );
    if (hasImageMimeType || hasImageExtension) {
      return {
        isValid: true,
        message: `File "${file.name}" selected (${(file.size / 1024).toFixed(1)} KB)`,
      };
    }
    return {
      isValid: false,
      message: "Please select a supported image file.",
    };
  }, []);

  const handleClear = () => {
    setMetadata(null);
    setEmbeddedMetadataCount(0);
    setCleaningNotice(null);
    setCopiedKey(null);
  };

  const handleViewMetadata = async ({ file, setLoading, addToHistory }: ToolContext) => {
    setMetadata(null);
    setEmbeddedMetadataCount(0);
    setCleaningNotice(null);
    const loadingId = toastLoading("Reading image metadata...");

    try {
      if (!file) throw new Error("Please select an image file first.");
      const result = await readImageMetadata(file);
      setMetadata(result.metadata);
      setEmbeddedMetadataCount(result.embeddedMetadataCount);
      toastSuccess("Image metadata loaded locally.");

      const metadataBlob = new Blob(
        [JSON.stringify(result.metadata, null, 2)],
        { type: "application/json" },
      );
      const metadataUrl = URL.createObjectURL(metadataBlob);
      addToHistory(
        metadataUrl,
        `${file.name.replace(/\.[^.]+$/, "")}_metadata.json`,
      );
    } catch (error) {
      toastError(getErrorMessage(error, "Failed to read image metadata."));
    } finally {
      toastDismiss(loadingId);
      setLoading(false);
    }
  };

  const handleMetadataDownload = async (
    file: File | null,
    setLoading: (loading: boolean) => void,
    addToHistory: (url: string, name: string) => void,
    suffix: "stripped" | "privacy_cleaned",
  ) => {
    if (!file) {
      toastError("Please select an image file first.");
      return;
    }

    setLoading(true);
    const loadingId = toastLoading("Removing embedded image metadata...");
    try {
      const cleanedBlob = await stripImageMetadata(file);
      const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
      const downloadName = `${baseName}_${suffix}.png`;
      const downloadUrl = downloadImage(cleanedBlob, downloadName);
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      addToHistory(URL.createObjectURL(cleanedBlob), downloadName);

      setMetadata(null);
      setEmbeddedMetadataCount(0);
      setCleaningNotice(
        `${downloadName} was created as a PNG. EXIF, GPS, XMP, IPTC, timestamp, resolution, and unknown ancillary metadata chunks were removed. Color and transparency information needed to display the image was preserved.`,
      );
      toastSuccess("Metadata removed and the cleaned PNG downloaded.");
    } catch (error) {
      toastError(getErrorMessage(error, "Failed to remove image metadata."));
    } finally {
      toastDismiss(loadingId);
      setLoading(false);
    }
  };

  const copyToClipboard = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(`${key}: ${value}`);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch (error) {
      toastError(getErrorMessage(error, "Could not copy metadata."));
    }
  };

  const extraContent = ({ file, loading, setLoading, addToHistory }: ToolContext) => {
    if (!metadata) {
      if (!cleaningNotice) return null;
      return (
        <p
          role="status"
          aria-live="polite"
          className="mt-6 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900"
        >
          {cleaningNotice}
        </p>
      );
    }

    const keys = Object.keys(metadata);
    return (
      <section
        aria-labelledby="image-metadata-heading"
        className="mt-8 w-full animate-in fade-in slide-in-from-top-4 duration-500 text-left"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2
            id="image-metadata-heading"
            className="text-lg font-semibold text-[#1a1a2e]"
          >
            Image Metadata
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                handleMetadataDownload(file, setLoading, addToHistory, "stripped")
              }
              disabled={loading || !file}
              className="flex cursor-pointer items-center gap-2 rounded-lg bg-gradient-to-r from-red-500 to-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-red-600 hover:to-rose-700 disabled:cursor-not-allowed disabled:from-gray-300 disabled:to-gray-400"
            >
              <Download size={16} aria-hidden="true" />
              Strip Metadata &amp; Download
            </button>
            <button
              type="button"
              onClick={() =>
                handleMetadataDownload(
                  file,
                  setLoading,
                  addToHistory,
                  "privacy_cleaned",
                )
              }
              disabled={loading || !file}
              className="flex cursor-pointer items-center gap-2 rounded-lg bg-gradient-to-r from-green-500 to-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-all hover:from-green-600 hover:to-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={16} aria-hidden="true" />
              One-Click Clean
            </button>
          </div>
        </div>

        {embeddedMetadataCount === 0 && (
          <p className="mb-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
            No embedded metadata tags were found. Basic file properties are
            listed below.
          </p>
        )}

        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <div className="max-h-[350px] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th
                    scope="col"
                    className="w-1/3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-800"
                  >
                    Tag / Field
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-800"
                  >
                    Value
                  </th>
                  <th
                    scope="col"
                    className="w-16 px-4 py-3 text-center text-xs font-bold uppercase tracking-wider text-gray-800"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {keys.map((key) => (
                  <tr key={key} className="hover:bg-gray-50/50">
                    <th
                      scope="row"
                      className="break-all px-4 py-3 text-left font-mono text-xs font-semibold text-gray-600"
                    >
                      {key}
                    </th>
                    <td className="max-w-xs break-all px-4 py-3 font-mono text-xs text-gray-600">
                      {metadata[key]}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(key, metadata[key])}
                        aria-label={`Copy ${key}`}
                        title="Copy tag and value"
                        className="cursor-pointer rounded-lg p-1.5 text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-600"
                      >
                        {copiedKey === key ? (
                          <Check
                            size={14}
                            className="text-green-500"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  };

  return (
    <ToolPageTemplate
      title="Metadata Viewer"
      accept="image/*,.heic,.heif"
      validateFile={validateFile}
      onSubmit={handleViewMetadata}
      onClear={handleClear}
      submitButtonText="View Metadata"
      loadingButtonText="Reading Metadata..."
      extraContent={extraContent}
      showSubmitButton={!metadata}
      maxWidthClass="max-w-[800px]"
      inputId="metadata-input"
      defaultIcon={<Info className="h-16 w-16" />}
      defaultText="Choose image file or drag & drop here"
      supportText="View EXIF/GPS from HEIC/HEIF and other images. Clean supported still HEIC/HEIF, JPEG, PNG, or WebP images locally to PNG. Image sequences are rejected to prevent frame loss."
    />
  );
}
