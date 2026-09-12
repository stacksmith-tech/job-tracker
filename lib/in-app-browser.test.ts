import { afterEach, describe, expect, it, vi } from "vitest";
import { isInAppBrowser, shouldHideGoogleOauth } from "@/lib/in-app-browser";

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

  it("hides Google on iPhone even when the UA looks like Safari", () => {
    vi.stubGlobal("window", { safari: {} });
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    expect(isInAppBrowser()).toBe(false);
    expect(shouldHideGoogleOauth()).toBe(true);
  });
});
