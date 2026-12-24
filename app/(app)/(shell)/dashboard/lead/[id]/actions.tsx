"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import MessageSheet, { type Target } from "../../message-sheet.tsx";
import { moveTo } from "../../act.tsx";
import { telHref } from "../../format.ts";
import { Mail as IconMail, Phone as IconPhone } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import type { DashData, VenueRow } from "../../types.ts";

// The venue page's buttons: the same message sheet, call and "Not interested" as on Today.
type Props = {
  id: string;
  company: string;
  phone?: string;
  email?: string;
  status: VenueRow["status"];
  can: boolean;
  profile: DashData["profile"];
};

export default function Actions({ id, company, phone, email, status, can, profile }: Props) {
  const [open, setOpen] = useState<Target | null>(null);
  const [note, setNote] = useState("");
  const router = useRouter();
  if (!can)
    return (
      <p className="block text-sm text-muted-foreground">You need an active trial or plan to message and call venues.</p>
    );
  const done = status === "won" || status === "lost";
  // Messages go to venues not yet talking to you; once they reply, a call is the next step.
  const write = !!email && ["new", "drafted", "contacted"].includes(status);
  async function skip() {
    if (!(await moveTo(id, "lost"))) return setNote("Couldn’t move this venue. Try again.");
    setNote(`Moved ${company} to Not now.`);
    router.refresh();
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {write && (
          <Button type="button" onClick={() => setOpen({ id, company })}>
            <IconMail /> Send message
          </Button>
        )}
        {phone && (
          <Button asChild variant={write ? "outline" : "default"}>
            <a href={telHref(phone)}>
              <IconPhone /> Call {phone}
            </a>
          </Button>
        )}
        {!email && !done && (
          <p className="block text-sm text-muted-foreground">No email found. Calling is best.</p>
        )}
        {!done && (
          <Button type="button" variant="ghost" onClick={skip}>
            Not interested
          </Button>
        )}
      </div>
      {note && (
        <p className="block text-sm text-muted-foreground" role="status">
          {note}
        </p>
      )}
      <MessageSheet
        target={open}
        profile={profile}
        onClose={() => {
          setOpen(null);
          router.refresh();
        }}
      />
    </>
  );
}
