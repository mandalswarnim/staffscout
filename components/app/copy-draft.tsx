"use client";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

// Current and legacy replies wrap the draft in quotes. Ignore everything after
// the closing quote, including the recipient, phone number and sending advice.
export function CopyDraft({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  const body = /^(?:New )?draft for [^\n]+:\r?\n\r?\n"([\s\S]+?)"(?=\r?\n\r?\n|$)/i.exec(text)?.[1];
  if (!body?.trim()) return null;

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 whitespace-normal">
      <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => copy(body)}>
        {state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
        {state === "copied" ? "Copied" : "Copy draft"}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {state === "failed" && "Select the draft and copy it manually."}
        {state === "copied" && <span className="sr-only">Draft copied</span>}
      </span>
    </div>
  );
}
