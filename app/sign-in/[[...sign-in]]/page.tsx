import { SignIn } from "@clerk/nextjs";
export const metadata = { title: "Sign in: StaffScout" };
export default function Page() {
  return <main className="container center"><SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" /></main>;
}
