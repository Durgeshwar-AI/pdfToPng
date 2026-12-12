import { useCallback, useState } from "react";
import ToolPageTemplate from "../components/ToolPageTemplate";
import { FileText, HardDrive } from "lucide-react";
import { formatFileSize, calculateSavedPercentage } from "../utils/fileSizeFormatter";
import { compressPdfToTargetSize, downloadBlob } from "../utils/browserPdf";
import { useHistory } from "../context/history-context";
import { toastSuccess } from "../utils/toast";

function PdfCompress() {
  const [targetSizeKB, setTargetSizeKB] = useState("100");
  const [originalSize, setOriginalSize] = useState<number | null>(null);
  const [convertedSize, setConvertedSize] = useState<number | null>(null);
  const [targetReached, setTargetReached] = useState<boolean | null>(null);
  const { addToHistory } = useHistory();
  const maxTargetSizeKB = Math.max(1, Math.ceil((originalSize ?? 1024) / 1024));

  const validateFile = useCallback(async (selectedFile: any) => {
    if (selectedFile && selectedFile.type === "application/pdf") {
      setOriginalSize(selectedFile.size);
      setConvertedSize(null);
      setTargetReached(null);
      setTargetSizeKB(
        String(Math.max(1, Math.round((selectedFile.size * 0.75) / 1024))),
      );
      return {
        isValid: true,
        message: `File "${selectedFile.name}" selected (${(selectedFile.size / 1024).toFixed(1)} KB)`,
      };
    }
    return { isValid: false, message: "Error: Please select a PDF file" };
  }, []);

  const onSubmit = async ({ file, setStatusMessage }) => {
    if (!file) throw new Error("Please select a PDF file first.");
    const targetKB = Number(targetSizeKB);
    if (!Number.isSafeInteger(targetKB) || targetKB <= 0) {
      throw new Error("Enter a target output size of at least 1 KB.");
    }

    const targetBytes = targetKB * 1024;
    setStatusMessage("Compressing PDF in your browser...");
    const result = await compressPdfToTargetSize(file, targetBytes);
    const { blob } = result;
    setConvertedSize(blob.size);
    setTargetReached(result.targetReached);
    const downloadName = file.name.replace(/\.pdf$/i, "_compressed.pdf");
    const historyUrl = URL.createObjectURL(blob);
    downloadBlob(blob, downloadName);
    addToHistory({
      fileName: file.name,
      conversionType: "PDF Compressor",
      downloadUrl: historyUrl,
      downloadName,
    });
    toastSuccess(
      result.targetReached
        ? `PDF compressed to ${formatFileSize(blob.size)} (target ${formatFileSize(targetBytes)}).`
        : `The target could not be reached while preserving PDF content. Best size: ${formatFileSize(blob.size)} (target ${formatFileSize(targetBytes)}).`,
    );
  };

  const extraFields = ({ file }) => {
    if (!file) return null;

    return (
      <div className="w-full max-w-[500px] mb-8 p-6 bg-white rounded-xl shadow-sm border border-gray-100 text-left">
        <div className="mb-4">
          <div className="flex justify-between items-center mb-2">
            <label
              htmlFor="pdf-target-size"
              className="text-sm font-semibold text-gray-700 flex items-center gap-2"
            >
              <HardDrive className="w-4 h-4 text-blue-500" />
              Expected output size
            </label>
            <output
              htmlFor="pdf-target-size"
              className="text-sm font-bold text-blue-600"
            >
              {formatFileSize(Number(targetSizeKB) * 1024)}
            </output>
          </div>
          <input
            id="pdf-target-size"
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
              setTargetReached(null);
            }}
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          <div className="flex justify-between text-xs text-gray-500">
            <span>1 KB</span>
            <span>{formatFileSize(maxTargetSizeKB * 1024)}</span>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            PDF content stays intact. The target is best-effort because some
            files cannot be reduced to the selected size.
          </p>
        </div>

        {convertedSize && originalSize && (
          <div className="mt-6 pt-4 border-t border-gray-200">
            <h4 className="text-sm font-semibold text-gray-700 mb-3">📊 File Size Comparison</h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Original:</span>
                <span className="font-medium text-gray-700">{formatFileSize(originalSize)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Compressed:</span>
                <span className="font-medium text-green-600">{formatFileSize(convertedSize)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-100">
                <span className="text-gray-500">Saved:</span>
                <span className={`font-bold ${calculateSavedPercentage(originalSize, convertedSize) > 0 ? "text-green-600" : "text-red-600"}`}>
                  {formatFileSize(originalSize - convertedSize)} ({calculateSavedPercentage(originalSize, convertedSize).toFixed(1)}%
                  {calculateSavedPercentage(originalSize, convertedSize) > 0 ? "↓" : "↑"})
                </span>
              </div>
            </div>
            {targetReached !== null && (
              <p
                className={`mt-3 text-xs ${targetReached ? "text-green-600" : "text-amber-700"}`}
                role="status"
                aria-live="polite"
              >
                {targetReached
                  ? "The selected target was reached."
                  : "The selected target could not be reached without changing PDF content."}
              </p>
            )}
          </div>
        )}

        {!convertedSize && originalSize && (
          <div className="mt-6 pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500">Click "Compress PDF" to see file size comparison.</p>
          </div>
        )}
      </div>
    );
  };

  return (
    <ToolPageTemplate
      title="PDF Compressor"
      accept=".pdf,application/pdf"
      validateFile={validateFile}
      onSubmit={onSubmit}
      getDownloadFilename={(fileName) => fileName.replace(/\.pdf$/i, "_compressed.pdf")}
      submitButtonText="Compress PDF"
      loadingButtonText="Compressing..."
      extraFields={extraFields}
      maxWidthClass="max-w-[700px]"
      defaultIcon={<FileText className="w-16 h-16" />}
      defaultText="Upload a PDF to compress"
      supportText="Set an expected output size and preserve PDF content while compressing in your browser"
      inputId="pdf-compress-input"
    />
  );
}

export default PdfCompress;
