import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";

import ImageCompress from "../pages/ImageCompress";
import { HistoryProvider } from "../context/HistoryContext";

vi.mock("../utils/toast", () => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastLoading: vi.fn(() => "toast-id"),
  toastDismiss: vi.fn(),
  parseApiError: vi.fn(async () => "Request failed"),
}));

const { compressImageToTargetSize, downloadImage } = vi.hoisted(() => ({
  compressImageToTargetSize: vi.fn(),
  downloadImage: vi.fn(() => "blob:compressed"),
}));

vi.mock("../utils/imageCompression", () => ({
  compressImageToTargetSize,
}));
vi.mock("../utils/browserImage", () => ({
  downloadImage,
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <HistoryProvider>
        <ImageCompress />
      </HistoryProvider>
    </MemoryRouter>
  );

// The upload area is lazy loaded, so the file input only exists once the
// Suspense boundary has resolved.
const selectImage = async () => {
  await waitFor(() =>
    expect(document.querySelector('input[type="file"]')).toBeInTheDocument()
  );

  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File([new Uint8Array(200 * 1024)], "photo.png", {
    type: "image/png",
  });

  fireEvent.change(input, { target: { files: [file] } });

  return await screen.findByRole("button", { name: "WebP" });
};

describe("Image compress output format", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    compressImageToTargetSize.mockResolvedValue(
      new Blob(["compressed"], { type: "image/png" }),
    );
  });

  it("offers output formats and an expected-size slider", async () => {
    renderPage();
    await selectImage();

    for (const label of ["Original", "JPEG", "WebP", "PNG"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }

    expect(screen.getByRole("button", { name: "Original" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(
      screen.getByRole("slider", { name: "Expected output size" }),
    ).toBeInTheDocument();
    expect(screen.getByText("150 KB")).toBeInTheDocument();
  });

  it("uses the selected target size and output format", async () => {
    renderPage();
    const webpButton = await selectImage();

    fireEvent.click(webpButton);
    expect(webpButton).toHaveAttribute("aria-pressed", "true");
    const targetSlider = screen.getByRole("slider", {
      name: "Expected output size",
    });
    fireEvent.change(targetSlider, { target: { value: "80" } });

    fireEvent.click(screen.getByRole("button", { name: /compress image/i }));

    await waitFor(() =>
      expect(compressImageToTargetSize).toHaveBeenCalledWith(
        expect.objectContaining({ name: "photo.png" }),
        "image/webp",
        80 * 1024,
      ),
    );
  });
});
