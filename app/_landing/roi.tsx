"use client";
import { useState } from "react";
import { PLAN } from "./plan.ts";

// Year-one maths an owner can check: what the clients they win would bill, against the plan's cost.
export default function Roi() {
  const [clients, setClients] = useState(1);
  const [monthly, setMonthly] = useState(8000);
  const yearCost = PLAN.price * 12;
  const yearRevenue = clients * monthly * 12;
  const multiple = Math.floor(yearRevenue / yearCost);
  const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;
  return (
    <div className="roi">
      <h3 className="roi__h">Do the maths with your own numbers</h3>
      <label className="roi__field">
        <span>New clients won in a year <b>{clients}</b></span>
        <input type="range" min={1} max={10} step={1} value={clients} onChange={(e) => setClients(Number(e.target.value))} />
      </label>
      <label className="roi__field">
        <span>What one client bills a month <b>{gbp(monthly)}</b></span>
        <input type="range" min={1000} max={20000} step={500} value={monthly} onChange={(e) => setMonthly(Number(e.target.value))} />
      </label>
      <div className="roi__out" aria-live="polite">
        <div>
          <span>Billings from those clients, per year</span>
          <b>{gbp(yearRevenue)}</b>
        </div>
        <div>
          <span>StaffScout, per year</span>
          <b>{gbp(yearCost)}</b>
        </div>
        <p className="roi__x"><span>{multiple}×</span> what it costs</p>
      </div>
      <p className="roi__fine">Billings, before your own staff costs. Our first agency&rsquo;s clients bill around £8k a month each.</p>
    </div>
  );
}
