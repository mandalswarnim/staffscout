import { ViewTransition } from "react";
import DataCredit from "@/components/app/data-credit.tsx";

export default function PageTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition default="none" enter="page-in" exit="page-out" update="none">
      <div className="mx-auto w-full max-w-screen-2xl">
        {children}
        <DataCredit />
      </div>
    </ViewTransition>
  );
}
