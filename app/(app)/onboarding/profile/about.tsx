"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { STAFF, supplies } from "@/lib/profile.ts";

export default function About({ name, senderName, next }: { name: string; senderName: string; next: "/dashboard" | "/settings/billing" }) {
  const [agency, setAgency] = useState(name);
  const [sender, setSender] = useState(senderName);
  const [staff, setStaff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!staff.length) return setError("Choose at least one kind of staff.");
    setBusy(true);
    setError("");
    const r = await fetch("/api/app/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: agency, senderName: sender, pitch: supplies(staff) }),
    }).catch(() => null);
    if (r?.ok) return window.location.assign(next);
    setBusy(false);
    setError("We couldn't save that. Check your internet and try again.");
  }

  return (
    <form className="grid gap-5" onSubmit={save}>
      <div className="grid gap-2">
        <Label htmlFor="agency">Your agency&rsquo;s name</Label>
        <Input id="agency" autoComplete="organization" required maxLength={80} value={agency} onChange={(e) => setAgency(e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="sender">Your name</Label>
        <Input id="sender" autoComplete="name" required maxLength={60} value={sender} onChange={(e) => setSender(e.target.value)} />
      </div>
      <fieldset className="grid gap-1">
        <legend className="mb-2 text-sm font-medium">Which staff do you supply?</legend>
        {STAFF.map((s) => (
          <Label key={s} className="min-h-11 font-normal md:min-h-8">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={staff.includes(s)}
              onChange={(e) => setStaff(e.target.checked ? [...staff, s] : staff.filter((x) => x !== s))}
            />
            {s}
          </Label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : next === "/dashboard" ? "Show me venues" : "Continue"}</Button>
    </form>
  );
}
