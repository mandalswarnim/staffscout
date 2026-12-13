import { SignUp } from "@clerk/nextjs";
export const metadata = { title: "Start your free trial: StaffScout" };
export default function Page() {
  return <main className="container center"><SignUp fallbackRedirectUrl="/onboarding" signInUrl="/sign-in" /></main>;
}
