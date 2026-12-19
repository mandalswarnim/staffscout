"use client";
import { Button } from "@/components/ui/button.tsx";
import { useState } from "react";

// Connect this member's iMessage: get a one-time code and text it to the StaffScout number.
export default function LinkPhone({ linked }: { linked: boolean }) {
  const [code, setCode] = useState<{ code: string; number: string } | null>(null);
  const [isLinked, setLinked] = useState(linked);
  const [pending, setPending] = useState(false);
  async function morning(mode: "on" | "off") {
    setPending(true);
    const result = await fetch("/api/app/brain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "morning " + mode }),
    })
      .then((r) => r.json())
      .catch(() => null);
    setPending(false);
    setError(result?.reply || "Couldn’t change your morning message. Try again.");
  }
  const [error, setError] = useState("");

  async function getCode() {
    setError("");
    const r = await fetch("/api/app/link", { method: "POST" }).catch(() => null);
    if (r?.ok) setCode(await r.json());
    else setError("Couldn’t create a code. Try again.");
  }
  async function unlink() {
    const r = await fetch("/api/app/link", { method: "DELETE" }).catch(() => null);
    if (r?.ok) setLinked(false);
    else setError("Couldn’t disconnect. Try again.");
  }

  if (code) {
    const body = encodeURIComponent(`LINK ${code.code}`);
    return (
      <div className="space-y-3">
        <p>
          From the iPhone you’ll use, text this to{" "}
          <span className="font-semibold">{code.number || "the StaffScout number"}</span> within 15 minutes:
        </p>
        {error && <p role="alert">{error}</p>}
        <p className="rounded-lg bg-muted p-3 font-mono text-lg">LINK {code.code}</p>
        <div className="flex flex-wrap items-center gap-2">
          {code.number && (
            <Button asChild>
              <a href={`sms:${code.number}?&body=${body}`}>Open Messages</a>
            </Button>
          )}
          <Button type="button" variant="outline" onClick={getCode}>
            New code
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p>{isLinked ? "Your iMessage is connected." : "Not connected yet."}</p>
      <Button type="button" variant="outline" onClick={getCode}>
        {isLinked ? "Connect a different phone" : "Connect iMessage"}
      </Button>
      {isLinked && (
        <Button type="button" variant="outline" onClick={unlink}>
          Disconnect
        </Button>
      )}
      {isLinked && (
        <div className="flex w-full flex-wrap items-center gap-2">
          Morning message
          {(["on", "off"] as const).map((mode) => (
            <Button disabled={pending} variant="outline" key={mode} onClick={() => morning(mode)}>
              Turn {mode}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p className="text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
