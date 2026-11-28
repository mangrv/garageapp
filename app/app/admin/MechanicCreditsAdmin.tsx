"use client";

import { useEffect, useState } from "react";

type Row = {
  id: string; email: string; name: string | null; balance: number | null; used: number;
  grants: { delta: number; note: string | null; createdAt: string }[];
};

/** Admin: see Mechanic check balances and grant extra checks (never bypasses AI fair-use limits). */
export default function MechanicCreditsAdmin() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  async function load(query = q) {
    const res = await fetch(`/api/admin/mechanic-credits?q=${encodeURIComponent(query)}`);
    if (res.ok) setRows((await res.json()).users);
  }
  useEffect(() => { load(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function grant(u: Row) {
    setMsg(null);
    const n = parseInt(amount[u.id] || "", 10);
    if (!n) return;
    const res = await fetch("/api/admin/mechanic-credits", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, amount: n, note: note[u.id] || null }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(`${u.email}: ${data.error || "failed"}`); return; }
    setMsg(`${u.email}: ${n > 0 ? "+" : ""}${n} → ${data.balance} checks`);
    setAmount((a) => ({ ...a, [u.id]: "" }));
    setNote((a) => ({ ...a, [u.id]: "" }));
    load();
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 mt-6 space-y-3">
      <div>
        <div className="text-sm font-bold text-white">Mechanic checks</div>
        <p className="text-xs text-gray-500 mt-0.5">Each account gets free checks on first use. Grant more to testers or friends; use a negative number to remove. Grants never bypass AI usage limits.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or name"
          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600" />
        <button className="px-4 rounded-lg text-sm font-semibold bg-gray-800 border border-gray-700 text-gray-300">Search</button>
      </form>
      {msg && <p className="text-xs text-gray-300 bg-gray-800 rounded-lg px-3 py-2">{msg}</p>}
      <ul className="divide-y divide-gray-800">
        {rows.map((u) => (
          <li key={u.id} className="py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{u.name || u.email}</div>
                <div className="text-xs text-gray-500 truncate">{u.email}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-bold text-white tabular">{u.balance ?? "—"}</div>
                <div className="text-[11px] text-gray-500">{u.balance === null ? "not started" : `left · ${u.used} used`}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <input inputMode="numeric" value={amount[u.id] || ""} onChange={(e) => setAmount((a) => ({ ...a, [u.id]: e.target.value.replace(/[^0-9-]/g, "") }))}
                placeholder="+5" aria-label={`Checks to grant to ${u.email}`} className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-sm text-white tabular" />
              <input value={note[u.id] || ""} onChange={(e) => setNote((a) => ({ ...a, [u.id]: e.target.value }))} maxLength={200}
                placeholder="Note (e.g. beta tester)" aria-label={`Note for ${u.email}`} className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-sm text-white" />
              <button type="button" onClick={() => grant(u)} className="px-3 rounded-lg text-xs font-semibold bg-amber-500 text-on-accent">Grant</button>
            </div>
            {u.grants.length > 0 && (
              <p className="text-[11px] text-gray-500">Recent grants: {u.grants.map((g) => `${g.delta > 0 ? "+" : ""}${g.delta}${g.note ? ` (${g.note})` : ""}`).join(", ")}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
