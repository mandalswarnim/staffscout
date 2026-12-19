import { SignIn } from "@clerk/nextjs";
import AuthWait from "../../../auth-wait.tsx";
export const metadata = { title: "Sign in: StaffScout" };
export default function Page() {
  return <main className="container center"><AuthWait what="sign-in" /><SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" /></main>;
}
