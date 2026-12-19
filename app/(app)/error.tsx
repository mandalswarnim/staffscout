"use client";
import ErrorState from "@/components/app/error-state.tsx";
export default function PageError({ retry }: { retry: () => void }) {
  return (
    <div className="mx-auto max-w-xl p-6">
      <ErrorState what="this page" onRetry={retry} />
    </div>
  );
}
