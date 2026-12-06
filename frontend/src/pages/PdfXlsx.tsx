import { useCallback, type FormEvent } from "react";
import { useFileUpload } from "../hooks/useFileUpload";
import FileUploadArea from "../components/FileUploadArea";
import { FileSpreadsheet } from "lucide-react";
import {
  toastDismiss,
  toastError,
  toastLoading,
  toastSuccess,
} from "../utils/toast";
import { useHistory } from "../context/history-context";
import { validateBrowserPdf } from "../utils/pdfFileValidation";

function PdfXlsx() {
  const { addToHistory } = useHistory();
  const validateFile = useCallback(validateBrowserPdf, []);

  const {
    file,
    loading,
    setLoading,
    isDragging,
    fileInputRef,
    dropAreaRef,
    handleFileChange,
    handleClear,
    handleDragEnter,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleAreaClick,
    previewUrl,
  } = useFileUpload(validateFile);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      toastError("Please select a PDF file first.");
      return;
    }

    setLoading(true);
    const loadingId = toastLoading("Reading PDF and creating your Excel workbook...");
    try {
      const { createXlsxFromPdfPages, readPdfTextPages } = await import(
        "../utils/browserPdfConversions"
      );
      const { downloadDocument } = await import("../utils/browserDocuments");
      const pages = await readPdfTextPages(file);
      const blob = await createXlsxFromPdfPages(pages);
      const downloadName = file.name.replace(/\.pdf$/i, ".xlsx");
      const downloadUrl = downloadDocument(blob, downloadName);
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

      addToHistory({
        fileName: file.name,
        conversionType: "PDF to Excel",
        downloadUrl: URL.createObjectURL(blob),
        downloadName,
      });
      toastSuccess("Your Excel workbook has been downloaded!");
    } catch (error) {
      toastError(
        error instanceof Error ? error.message : "Failed to convert this PDF.",
      );
    } finally {
      toastDismiss(loadingId);
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[700px] mx-auto p-10 text-center flex flex-col justify-center items-center theme-panel rounded-2xl overflow-hidden">
      <h1 className="mb-10 text-[var(--color-app-text)] text-5xl font-bold tracking-tight relative inline-block after:content-[''] after:absolute after:w-[60px] after:h-1 after:bg-gradient-to-r after:from-[#4361ee] after:to-[#7209b7] after:-bottom-2.5 after:left-1/2 after:-translate-x-1/2 after:rounded-sm">
        PDF to Excel
      </h1>

      <p className="text-gray-800 text-sm mb-8 -mt-6">
        Extracts text and aligned table columns from text-based PDFs in your
        browser. Scanned PDFs are not supported; complex table alignment may
        vary.
      </p>

      <form onSubmit={handleSubmit} className="w-full flex flex-col items-center">
        <FileUploadArea
          file={file}
          isDragging={isDragging}
          fileInputRef={fileInputRef}
          dropAreaRef={dropAreaRef}
          handleFileChange={handleFileChange}
          handleClear={handleClear}
          handleDragEnter={handleDragEnter}
          handleDragOver={handleDragOver}
          handleDragLeave={handleDragLeave}
          handleDrop={handleDrop}
          handleAreaClick={handleAreaClick}
          accept=".pdf,application/pdf"
          inputId="pdf-xlsx-input"
          defaultIcon={<FileSpreadsheet className="w-16 h-16" />}
          defaultText="Select a PDF to convert"
          supportText="Text-based PDFs up to 50 MB; processed on your device"
          previewUrl={previewUrl}
        />

        <button
          type="submit"
          disabled={!file || loading}
          className="bg-gradient-to-r from-[#4361ee] to-[#3b82f6] text-white py-3.5 px-8 border-none rounded-lg cursor-pointer text-lg font-semibold transition-all duration-300 shadow-[0_4px_12px_rgba(59,130,246,0.25)] tracking-wide w-full max-w-[300px] mx-auto hover:enabled:-translate-y-0.5 hover:enabled:shadow-[0_6px_16px_rgba(59,130,246,0.35)] active:enabled:translate-y-0.5 disabled:from-[#cbd5e1] disabled:to-[#e2e8f0] disabled:text-[#94a3b8] disabled:cursor-not-allowed disabled:shadow-none"
        >
          {loading ? (
            <>
              <span className="inline-block w-5 h-5 border-[3px] border-[rgba(255,255,255,0.3)] rounded-full border-t-white animate-spin mr-2.5"></span>
              Converting...
            </>
          ) : (
            "Convert to Excel"
          )}
        </button>
      </form>
    </div>
  );
}

export default PdfXlsx;
