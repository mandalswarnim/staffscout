"use client";
import { useState } from "react";
import { PLAN } from "./plan.ts";

// The maths as a sentence the reader can change.
const CLIENTS = [1, 2, 3, 5, 10];
const MONTHLY = [2000, 4000, 6000, 8000, 12000, 20000];
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;

export default function Roi() {
  const [clients, setClients] = useState(1);
  const [monthly, setMonthly] = useState(8000);
  const yearCost = PLAN.price * 12;
  const billings = clients * monthly * 12;
  return (
    <p className="roi" aria-live="polite">
      If StaffScout helps you win{" "}
      <select aria-label="Clients won in a year" value={clients} onChange={(e) => setClients(Number(e.target.value))}>
        {CLIENTS.map((n) => <option key={n} value={n}>{n} new client{n > 1 ? "s" : ""}</option>)}
      </select>{" "}
      a year, each billing{" "}
      <select aria-label="What one client bills a month" value={monthly} onChange={(e) => setMonthly(Number(e.target.value))}>
        {MONTHLY.map((n) => <option key={n} value={n}>{gbp(n)}</option>)}
      </select>{" "}
      a month, that&rsquo;s <b className="fig">{gbp(billings)}</b> a year in billings, against <b className="fig">{gbp(yearCost)}</b> for StaffScout.
    </p>
  );
}
