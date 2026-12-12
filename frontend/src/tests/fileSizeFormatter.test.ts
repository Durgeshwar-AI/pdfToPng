import { describe, expect, it } from "vitest";
import {
  calculateSavedPercentage,
  formatFileSize,
} from "../utils/fileSizeFormatter";

describe("file size comparison formatting", () => {
  it("formats a larger compressed result as a negative saved size", () => {
    expect(formatFileSize(121.6 * 1024 - 152.8 * 1024)).toBe("-31.2 KB");
    expect(
      calculateSavedPercentage(121.6 * 1024, 152.8 * 1024).toFixed(1),
    ).toBe("-25.7");
  });
});
