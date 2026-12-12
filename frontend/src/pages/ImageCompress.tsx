import { useCallback, useState } from "react";
import ToolPageTemplate from "../components/ToolPageTemplate";
import { FileImage, HardDrive, Sliders } from "lucide-react";
import {
  formatFileSize,
  calculateSavedPercentage,
} from "../utils/fileSizeFormatter";
import { downloadImage } from "../utils/browserImage";
import { compressImageToTargetSize } from "../utils/imageCompression";
import { useHistory } from "../context/history-context";
import { toastSuccess } from "../utils/toast";

// "Original" keeps the uploaded format when the browser supports it.
const OUTPUT_FORMATS = [
  { value: "original", label: "Original", extension: null },
  { value: "jpeg", label: "JPEG", extension: "jpg" },
  { value: "webp", label: "WebP", extension: "webp" },
  { value: "png", label: "PNG", extension: "png" },
] as const;

type OutputFormat = (typeof OUTPUT_FORMATS)[number]["value"];

function ImageCompress() {
  const [targetSizeKB, setTargetSizeKB] = useState("100");
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("original");
  const [originalSize, setOriginalSize] = useState<number | null>(null);
  const [convertedSize, setConvertedSize] = useState<number | null>(null);
  const { addToHistory } = useHistory();
  const maxTargetSizeKB = Math.max(1, Math.ceil((originalSize ?? 1024) / 1024));

  const validateFile = useCallback(async (selectedFile: any) => {
    if (selectedFile && selectedFile.type.startsWith("image/")) {
      setOriginalSize(selectedFile.size);
      setConvertedSize(null);
      setTargetSizeKB(
        String(Math.max(1, Math.round((selectedFile.size * 0.75) / 1024))),
      );

      return {
        isValid: true,
        message: `File "${selectedFile.name}" selected (${(
          selectedFile.size / 1024
        ).toFixed(1)} KB)`,
      };
    }
    return {
      isValid: false,
      message:
        "Error: Please select an image file (PNG, JPG, JPEG, GIF, BMP, etc.)",
    };
  }, []);

  const onSubmit = async ({ file, setStatusMessage }) => {
    if (!file) throw new Error("Please select an image file first.");
    const targetKB = Number(targetSizeKB);
    if (!Number.isSafeInteger(targetKB) || targetKB <= 0) {
      throw new Error("Enter a target output size of at least 1 KB.");
    }

    setStatusMessage("Compressing image in your browser...");
    const mimeType = outputFormat === "original"
      ? (file.type === "image/webp" || file.type === "image/png" ? file.type : "image/jpeg")
      : `image/${outputFormat}`;
    const targetBytes = targetKB * 1024;
    const blob = await compressImageToTargetSize(file, mimeType, targetBytes);
    setConvertedSize(blob.size);
    const extension = outputFormat === "original"
      ? (mimeType === "image/webp" ? "webp" : mimeType === "image/png" ? "png" : "jpg")
      : OUTPUT_FORMATS.find((format) => format.value === outputFormat)?.extension || "jpg";
    const downloadName = file.name.replace(/\.[^.]+$/, `_compressed.${extension}`);
    const historyUrl = downloadImage(blob, downloadName);
    addToHistory({ fileName: file.name, conversionType: "Image Compressor", downloadUrl: historyUrl, downloadName });
    const resultMessage = `Image compressed to ${formatFileSize(blob.size)} (target ${formatFileSize(targetBytes)}).`;
    toastSuccess(
      blob.size > targetBytes
        ? `${resultMessage} The target could not be reached without further quality or dimension loss.`
        : resultMessage,
    );
  };

  const extraFields = ({ file }: { file: File | null }) => {
    if (!file) return null;

    return (
      <div className="w-full max-w-[500px] mb-8 p-6 bg-white rounded-xl shadow-sm border border-gray-100 text-left">
        <fieldset className="mb-6">
          <legend className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-3">
            <FileImage className="w-4 h-4 text-blue-500" />
            Output Format
          </legend>

          <div className="grid grid-cols-4 gap-2">
            {OUTPUT_FORMATS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={outputFormat === f.value}
                onClick={() => {
                  setOutputFormat(f.value);
                  // The previous result was produced in another format, so its
                  // size comparison no longer applies.
                  setConvertedSize(null);
                }}
                className={`p-2 rounded-lg text-[11px] font-bold transition-all border cursor-pointer ${
                  outputFormat === f.value
                    ? "bg-blue-50 border-blue-200 text-blue-600"
                    : "bg-gray-50 border-gray-100 text-gray-500 hover:border-gray-300"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mb-4">
          <div className="flex justify-between items-center mb-2">
            <label
              htmlFor="image-target-size"
              className="text-sm font-semibold text-gray-700 flex items-center gap-2"
            >
              <HardDrive className="w-4 h-4 text-blue-500" />
              Expected output size
            </label>
            <output
              htmlFor="image-target-size"
              className="text-sm font-bold text-blue-600"
            >
              {formatFileSize(Number(targetSizeKB) * 1024)}
            </output>
          </div>
          <input
            id="image-target-size"
            type="range"
            min="1"
            max={maxTargetSizeKB}
            step="1"
            value={Math.min(Number(targetSizeKB) || 1, maxTargetSizeKB)}
            aria-label="Expected output size"
            aria-valuetext={formatFileSize(Number(targetSizeKB) * 1024)}
            onChange={(event) => {
              setTargetSizeKB(event.target.value);
              setConvertedSize(null);
            }}
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between text-xs text-gray-500">
            <span>1 KB</span>
            <span>{formatFileSize(maxTargetSizeKB * 1024)}</span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            The final size is approximate. Dimensions are reduced only when
            needed to get closer to the target.
          </p>
        </div>

        {/* File Size Comparison Display */}
        {convertedSize && originalSize && (
          <div className="mt-6 pt-4 border-t border-gray-200">
            <h4 className="text-sm font-semibold text-gray-700 mb-3">
              📊 File Size Comparison
            </h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Original:</span>
                <span className="font-medium text-gray-700">
                  {formatFileSize(originalSize)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Compressed:</span>
                <span className="font-medium text-green-600">
                  {formatFileSize(convertedSize)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-100">
                <span className="text-gray-500">Saved:</span>
                <span
                  className={`font-bold ${
                    calculateSavedPercentage(originalSize, convertedSize) > 0
                      ? "text-green-600"
                      : "text-red-600"
                  }`}
                >
                  {formatFileSize(originalSize - convertedSize)}(
                  {calculateSavedPercentage(
                    originalSize,
                    convertedSize,
                  ).toFixed(1)}
                  %
                  {calculateSavedPercentage(originalSize, convertedSize) > 0
                    ? "↓"
                    : "↑"}
                  )
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Show message if converted but no display */}
        {!convertedSize && originalSize && (
          <div className="mt-6 pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500">
              Click "Compress Image" to see file size comparison.
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <ToolPageTemplate
      title="Image Compressor"
      description="Set a target output size and choose an image format"
      accept="image/*"
      validateFile={validateFile}
      onSubmit={onSubmit}
      submitButtonText="Compress Image"
      loadingButtonText="Compressing..."
      extraFields={extraFields}
      maxWidthClass="max-w-[700px]"
      defaultIcon={<Sliders className="w-16 h-16" />}
      defaultText="Upload image for compression"
      supportText="Choose an expected output size and compress your image in your browser"
      inputId="compress-input"
    />
  );
}

export default ImageCompress;
