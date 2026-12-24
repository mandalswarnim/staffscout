"use client";
import { useState } from "react";
import { PLAN } from "./plan.ts";

// Two sliders and the answer as a sentence: what the clients you win would bill in a year,
// against what StaffScout costs in a year. The visitor's own figures, never a promise.
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;

export default function Roi() {
  const [clients, setClients] = useState(1);
  const [monthly, setMonthly] = useState(3000);
  const yearCost = PLAN.price * 12;
  const billings = clients * monthly * 12;
  return (
    <div className="roi">
      <label className="roi__field">
        <span>New clients you win in a year</span>
        <output className="fig">{clients}</output>
        <input type="range" min={1} max={10} step={1} value={clients} onChange={(e) => setClients(Number(e.target.value))} />
      </label>
      <label className="roi__field">
        <span>What one client bills a month</span>
        <output className="fig">{gbp(monthly)}</output>
        <input type="range" min={1000} max={20000} step={500} value={monthly} onChange={(e) => setMonthly(Number(e.target.value))} />
      </label>
      <p className="roi__out" aria-live="polite">
        On those figures, new clients would bill <b className="fig">{gbp(billings)}</b> a year. StaffScout costs <b className="fig">{gbp(yearCost)}</b> a year.
      </p>
      <p className="roi__fine">Your own figures, before your staff costs. An example, not a promise of results.</p>
    </div>
  );
}
