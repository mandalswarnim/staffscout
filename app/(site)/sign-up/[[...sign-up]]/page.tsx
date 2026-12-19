import { SignUp } from "@clerk/nextjs";
import AuthWait from "../../../auth-wait.tsx";
export const metadata = { title: "Start your free trial: StaffScout" };
export default function Page() {
  return (
    <main className="container center">
      <AuthWait what="sign-up" />
      <SignUp fallbackRedirectUrl="/onboarding" signInUrl="/sign-in" />
      <p className="note">By signing up you agree to the <a href="/terms" className="textlink">Terms</a> and <a href="/privacy" className="textlink">Privacy Policy</a>.</p>
    </main>
  );
}
