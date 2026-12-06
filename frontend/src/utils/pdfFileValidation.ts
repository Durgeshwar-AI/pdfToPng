const MAX_PDF_SIZE = 50 * 1024 * 1024;

export async function validateBrowserPdf(file: File): Promise<{
  isValid: boolean;
  message: string;
}> {
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    return { isValid: false, message: "Please select a PDF file." };
  }
  if (file.size === 0) {
    return { isValid: false, message: "The selected PDF is empty." };
  }
  if (file.size > MAX_PDF_SIZE) {
    return {
      isValid: false,
      message: "Please select a PDF up to 50 MB.",
    };
  }

  return {
    isValid: true,
    message: `File "${file.name}" selected (${(file.size / 1024).toFixed(1)} KB)`,
  };
}
