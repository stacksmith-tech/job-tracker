"use client";

import { useSyncExternalStore } from "react";
import { SignIn, SignUp } from "@clerk/nextjs";
import { isInAppBrowser } from "@/lib/in-app-browser";

const hideSocial = {
  elements: {
    socialButtonsRoot: "hidden",
    dividerRow: "hidden",
  },
};

function subscribe() {
  return () => {};
}

function useInAppBrowser() {
  return useSyncExternalStore(subscribe, isInAppBrowser, () => false);
}

function InAppNotice() {
  return (
    <p className="max-w-sm rounded-lg border bg-muted/40 px-3 py-2 text-center text-sm">
      Google sign-in does not work in this in-app browser. Use email below, or
      open this site in Safari or Chrome.
    </p>
  );
}

export function ClerkSignInForm() {
  const inApp = useInAppBrowser();

  return (
    <div className="flex flex-col items-center gap-4">
      {inApp ? <InAppNotice /> : null}
      <SignIn oauthFlow="redirect" appearance={inApp ? hideSocial : undefined} />
    </div>
  );
}

export function ClerkSignUpForm() {
  const inApp = useInAppBrowser();

  return (
    <div className="flex flex-col items-center gap-4">
      {inApp ? <InAppNotice /> : null}
      <SignUp oauthFlow="redirect" appearance={inApp ? hideSocial : undefined} />
    </div>
  );
}
