"use client";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Label } from "@/components/ui/label.tsx";

import { Field } from "@/components/ui/field.tsx";
import { useState } from "react";
import type { Org } from "@/lib/types.ts";
export default function Profile({
  initial,
  ro,
  sendingOff,
}: {
  initial: Pick<Org, "name" | "senderName" | "pitch" | "proof" | "replyTo" | "outreachLive">;
  ro: boolean;
  sendingOff: boolean;
}) {
  const [org, update] = useState(initial);
  return (
    <form className="grid gap-5" method="post" action="/api/app/profile">
      <fieldset disabled={ro} className="grid gap-5">
        <Field>
          <Label htmlFor="name">Agency name</Label>
          <Input
            type="text"
            id="name"
            name="name"
            value={org.name ?? ""}
            onChange={(e) => update({ ...org, name: e.target.value })}
            maxLength={80}
            required
          />
        </Field>
        <Field>
          <Label htmlFor="senderName">Name to sign pitches with</Label>
          <Input
            type="text"
            id="senderName"
            name="senderName"
            value={org.senderName ?? ""}
            onChange={(e) => update({ ...org, senderName: e.target.value })}
            maxLength={60}
            required
          />
        </Field>
        <Field>
          <Label htmlFor="pitch">What you supply</Label>
          <Textarea
            id="pitch"
            name="pitch"
            value={org.pitch ?? ""}
            onChange={(e) => update({ ...org, pitch: e.target.value })}
            maxLength={300}
            placeholder="London hospitality and security staffing: chefs, waitstaff, bartenders and SIA-licensed security, often within 24 hours."
          />
        </Field>
        <Field>
          <Label htmlFor="proof">Proof point (optional)</Label>
          <Input
            type="text"
            id="proof"
            name="proof"
            value={org.proof ?? ""}
            onChange={(e) => update({ ...org, proof: e.target.value })}
            maxLength={200}
          />
          <small>Added to every pitch word for word. Only name clients you’re allowed to name.</small>
        </Field>
        <Field>
          <Label htmlFor="replyTo">Agency email</Label>
          <Input
            type="email"
            id="replyTo"
            name="replyTo"
            value={org.replyTo ?? ""}
            onChange={(e) => update({ ...org, replyTo: e.target.value })}
            maxLength={200}
          />
          <small>Venue replies come here. Needed before any email goes to a venue.</small>
        </Field>
        <Label className="items-start leading-relaxed">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-primary"
            name="outreachLive"
            checked={org.outreachLive}
            onChange={(e) => update({ ...org, outreachLive: e.target.checked })}
          />
          <span>
            Send emails to venues. Every email says who it’s from and offers an opt-out. When someone replies
            “unsubscribe”, text “block their@email.com”. Untick for test mode: every email comes to your own inbox
            instead.
          </span>
        </Label>
        {sendingOff && (
          <p className="text-muted-foreground">
            Sending to venues is switched off for everyone at the moment, so every email comes to your own inbox, ticked
            or not. You can forward it to the venue yourself.
          </p>
        )}
        <div className="flex">
          <Button type="submit">Save</Button>
        </div>
      </fieldset>
    </form>
  );
}
