import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import PdfCompress from "../pages/PdfCompress";
import { HistoryProvider } from "../context/HistoryContext";

const { compressPdfToTargetSize, downloadBlob } = vi.hoisted(() => ({
  compressPdfToTargetSize: vi.fn(),
  downloadBlob: vi.fn(() => "blob:compressed"),
}));

vi.mock("../utils/browserPdf", () => ({
  compressPdfToTargetSize,
  downloadBlob,
}));
vi.mock("../utils/toast", () => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastLoading: vi.fn(() => "toast-id"),
  toastDismiss: vi.fn(),
  parseApiError: vi.fn(async () => "Request failed"),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <HistoryProvider>
        <PdfCompress />
      </HistoryProvider>
    </MemoryRouter>,
  );

const selectPdf = async () => {
  await waitFor(() =>
    expect(document.querySelector('input[type="file"]')).toBeInTheDocument(),
  );
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File([new Uint8Array(200 * 1024)], "report.pdf", {
    type: "application/pdf",
  });
  fireEvent.change(input, { target: { files: [file] } });
  return file;
};

describe("PDF compressor target size", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    compressPdfToTargetSize.mockResolvedValue({
      blob: new Blob(["compressed"], { type: "application/pdf" }),
      targetReached: true,
    });
  });

  it("uses the selected target size and reports when the target is reached", async () => {
    renderPage();
    const file = await selectPdf();
    const slider = await screen.findByRole("slider", {
      name: "Expected output size",
    });

    expect(screen.getByText("150 KB")).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: /compress pdf/i }));

    await waitFor(() =>
      expect(compressPdfToTargetSize).toHaveBeenCalledWith(file, 80 * 1024),
    );
    expect(
      await screen.findByText("The selected target was reached."),
    ).toBeInTheDocument();
  });
});
