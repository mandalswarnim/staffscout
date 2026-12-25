"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

// Reminders are off until the member turns them on, one device at a time. The browser only asks for
// permission after they tap the button.

type Phone = "checking" | "off" | "on" | "blocked" | "install" | "unsupported";
const post = (body: object) =>
  fetch("/api/app/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok).catch(() => false);

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export default function Reminders({ pushKey, emailReady, dailyEmail, devices }: { pushKey: string; emailReady: boolean; dailyEmail: boolean; devices: string[] }) {
  const [phone, setPhone] = useState<Phone>("checking");
  const [email, setEmail] = useState(dailyEmail);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!pushKey) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      // iPhones only allow it once the site is on the home screen.
      setPhone(/iPhone|iPad/.test(navigator.userAgent) ? "install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") return setPhone("blocked");
    // On only if this device's address is one of this member's: someone else may have used the phone.
    void current().then((s) => setPhone(s && devices.includes(s.endpoint) ? "on" : "off")).catch(() => setPhone("off"));
  }, [pushKey, devices]);

  async function turnOn() {
    setBusy(true);
    setNote("");
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setPhone(Notification.permission === "denied" ? "blocked" : "off");
        return;
      }
      await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey) }));
      if (!(await post({ verb: "on", sub }))) throw new Error();
      setPhone("on");
      setNote("Done. You should see a test notification now.");
    } catch {
      setNote("We couldn't turn them on. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setNote("");
    const sub = await current().catch(() => null);
    const ok = !sub || (await post({ verb: "off", endpoint: sub.endpoint }));
    if (ok) {
      await sub?.unsubscribe().catch(() => false);
      setPhone("off");
    } else setNote("We couldn't turn them off. Try again in a moment.");
    setBusy(false);
  }

  async function toggleEmail(on: boolean) {
    setEmail(on);
    setNote("");
    if (await post({ verb: "email", on })) return;
    setEmail(!on);
    setNote("We couldn't save that. Try again in a moment.");
  }

  return (
    <div className="space-y-3">
      {pushKey && (
        <div className="space-y-2">
          {phone === "on" ? (
            <Button type="button" variant="outline" disabled={busy} onClick={turnOff}><BellOff /> Turn off on this device</Button>
          ) : phone === "off" || phone === "checking" ? (
            <Button type="button" disabled={busy || phone === "checking"} aria-busy={busy} onClick={turnOn}><Bell /> Turn on notifications</Button>
          ) : (
            <p>
              {phone === "install"
                ? "To get notifications on an iPhone, tap Share in Safari, choose Add to Home Screen, then open StaffScout from there and come back to this page."
                : phone === "blocked"
                  ? "Notifications are blocked for StaffScout. Allow them in your browser or phone settings, then reload this page."
                  : "This browser can't show notifications."}
            </p>
          )}
        </div>
      )}
      {emailReady && (
        <Label className="min-h-11 font-normal md:min-h-8">
          <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={email} onChange={(e) => void toggleEmail(e.target.checked)} />
          Email me as well
        </Label>
      )}
      <p role="status" className="text-muted-foreground empty:hidden">{note}</p>
    </div>
  );
}
