import { afterEach, describe, expect, it, vi } from "vitest";
import { isInAppBrowser } from "@/lib/in-app-browser";

describe("isInAppBrowser", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is false when window is missing", () => {
    vi.stubGlobal("window", undefined);
    expect(isInAppBrowser()).toBe(false);
  });

  it("detects Twitter/X style user agents", () => {
    vi.stubGlobal("window", { safari: undefined });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 TwitterAndroid",
    });
    expect(isInAppBrowser()).toBe(true);
  });
});
