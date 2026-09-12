import { ClerkSignInForm } from "@/components/clerk-auth-forms";

export default function SignInPage() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <ClerkSignInForm />
    </div>
  );
}
