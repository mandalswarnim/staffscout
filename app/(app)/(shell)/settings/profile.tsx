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
}: {
  initial: Pick<Org, "name" | "senderName" | "pitch" | "proof" | "replyTo">;
  ro: boolean;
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
          <Label htmlFor="senderName">Name to sign messages with</Label>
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
          <small>Added to every message word for word. Only name clients you’re allowed to name.</small>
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
          <small>So we can reach you about your account. You send to venues from your own email, so their replies go there.</small>
        </Field>
        <div className="flex">
          <Button type="submit">Save</Button>
        </div>
      </fieldset>
    </form>
  );
}
