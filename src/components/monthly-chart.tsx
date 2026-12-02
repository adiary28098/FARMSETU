"use client";

import { inr } from "@/lib/money";

export type MonthlyPoint = { label: string; amountPaise: number };

export function MonthlyChart({ title, points }: { title: string; points: MonthlyPoint[] }) {
  const maximum = Math.max(0, ...points.map(point => point.amountPaise));
  return <section className="section">
    <h2>{title}</h2>
    {!maximum
      ? <div className="empty">There is no paid activity to chart yet.</div>
      : <div role="img" aria-label={`${title}, monthly values in rupees`} style={{ display: "grid", gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`, alignItems: "end", gap: 8, minHeight: 190, padding: "20px 10px", background: "#fff", border: "1px solid var(--line)" }}>
          {points.map(point => <div key={point.label} title={`${point.label}: ${inr(point.amountPaise)}`} style={{ display: "flex", flexDirection: "column", justifyContent: "end", alignItems: "center", height: 150, gap: 6 }}>
            <small style={{ fontSize: 10, color: "var(--muted)", textAlign: "center" }}>{point.amountPaise ? inr(point.amountPaise) : ""}</small>
            <div style={{ width: "min(100%, 30px)", height: `${maximum ? Math.max(point.amountPaise ? 4 : 0, point.amountPaise / maximum * 100) : 0}%`, background: "var(--leaf)", borderRadius: "4px 4px 0 0" }} />
            <small style={{ fontSize: 11, color: "var(--muted)" }}>{point.label}</small>
          </div>)}
        </div>}
    <small>Last 12 months, based on paid marketplace orders.</small>
  </section>;
}
