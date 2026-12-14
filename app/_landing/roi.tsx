"use client";
import { useState } from "react";
import { PLAN } from "./plan.ts";

// Two sliders and the answer as a sentence: what the clients you win would bill in a year,
// against what StaffScout costs in a year.
const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;

export default function Roi() {
  const [clients, setClients] = useState(1);
  const [monthly, setMonthly] = useState(8000);
  const yearCost = PLAN.price * 12;
  const billings = clients * monthly * 12;
  const times = Math.floor(billings / yearCost);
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
        That&rsquo;s <b className="fig">{gbp(billings)}</b> a year in billings, against <b className="fig">{gbp(yearCost)}</b> a year for StaffScout: {times} times what it costs.
      </p>
      <p className="roi__fine">Billings, before your own staff costs.</p>
    </div>
  );
}
