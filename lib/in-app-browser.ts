/** Google OAuth forbids WebViews; X/Grok/Instagram strip the authorize query. */
export function isInAppBrowser() {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (
    /FBAN|FBAV|Instagram|Line\/|Twitter|Grok|LinkedInApp|Snapchat|MicroMessenger|TikTok|Bytedance|Pinterest|Discord/i.test(
      ua
    )
  ) {
    return true;
  }
  const isIOS = /iPhone|iPod|iPad/.test(ua);
  if (isIOS && !/CriOS|FxiOS|EdgiOS/.test(ua)) {
    return !("safari" in window);
  }
  return false;
}

/** Hide Google on phones too — XChat often looks like Safari to UA checks. */
export function shouldHideGoogleOauth() {
  if (typeof window === "undefined") return false;
  if (isInAppBrowser()) return true;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
}
