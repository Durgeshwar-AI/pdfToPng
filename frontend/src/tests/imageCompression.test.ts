import { beforeEach, describe, expect, it, vi } from "vitest";

const { getImageDimensions, renderImage } = vi.hoisted(() => ({
  getImageDimensions: vi.fn(),
  renderImage: vi.fn(),
}));

vi.mock("../utils/browserImage", () => ({
  getImageDimensions,
  renderImage,
}));

import { compressImageToTargetSize } from "../utils/imageCompression";

describe("compressImageToTargetSize", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getImageDimensions.mockResolvedValue({ width: 100, height: 100 });
    renderImage.mockImplementation(
      async (_file, width, height, _draw, _mimeType, quality) =>
        new Blob([new Uint8Array(Math.round(width * height * quality))]),
    );
  });

  it("lowers lossy encoding quality to meet the requested size", async () => {
    const result = await compressImageToTargetSize(
      new File(["image"], "photo.jpg", { type: "image/jpeg" }),
      "image/jpeg",
      5000,
    );

    expect(result.size).toBeLessThanOrEqual(5000);
    expect(renderImage).toHaveBeenCalledWith(
      expect.any(File),
      100,
      100,
      undefined,
      "image/jpeg",
      expect.any(Number),
    );
  });

  it("reduces dimensions to approach the target for PNG", async () => {
    const result = await compressImageToTargetSize(
      new File(["image"], "photo.png", { type: "image/png" }),
      "image/png",
      2500,
    );

    expect(result.size).toBeLessThanOrEqual(2500);
    expect(renderImage.mock.calls.some(([, width, height]) => width < 100 || height < 100)).toBe(true);
  });

  it("rejects a non-positive target size", async () => {
    await expect(
      compressImageToTargetSize(
        new File(["image"], "photo.jpg", { type: "image/jpeg" }),
        "image/jpeg",
        0,
      ),
    ).rejects.toThrow("Enter a target size greater than zero.");
  });
});
