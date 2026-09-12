import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <SignIn oauthFlow="redirect" />
      <p className="max-w-sm text-center text-xs text-muted-foreground">
        Google sign-in does not work inside in-app browsers (X, Grok, Instagram).
        Open this page in Safari or Chrome.
      </p>
    </div>
  );
}
