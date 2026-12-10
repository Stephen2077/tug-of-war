"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Match = {
  id: string;
  winner: "red" | "blue" | null;
  mode: string | null;
  taps: number | null;
  duration_ms: number | null;
  created_at: string;
};

export default function Leaderboard({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<Match[] | null>(null);
  const [wins, setWins] = useState({ red: 0, blue: 0 });

  useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    let cancelled = false;
    (async () => {
      const [recent, red, blue] = await Promise.all([
        sb.from("matches").select("id,winner,mode,taps,duration_ms,created_at").order("created_at", { ascending: false }).limit(10),
        sb.from("matches").select("id", { count: "exact", head: true }).eq("winner", "red"),
        sb.from("matches").select("id", { count: "exact", head: true }).eq("winner", "blue"),
      ]);
      if (cancelled) return;
      if (recent.error) {
        setRows(null); // table missing or unreachable: hide quietly
        return;
      }
      setRows(recent.data as Match[]);
      setWins({ red: red.count ?? 0, blue: blue.count ?? 0 });
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!rows) return null;

  return (
    <section className="mx-4 mb-6 rounded-2xl bg-zinc-900 p-4 text-sm">
      <h2 className="mb-2 font-bold">Leaderboard / 排行榜</h2>
      <p className="mb-3">
        <span className="font-bold text-red-400">RED {wins.red}</span>
        <span className="mx-2 text-zinc-500">vs</span>
        <span className="font-bold text-blue-400">BLUE {wins.blue}</span>
        <span className="ml-2 text-zinc-500">total wins</span>
      </p>
      {rows.length === 0 ? (
        <p className="text-zinc-500">No matches yet — be the first!</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((m) => (
            <li key={m.id} className="flex justify-between text-zinc-300">
              <span className={m.winner === "red" ? "text-red-400" : "text-blue-400"}>
                {m.winner?.toUpperCase()} won
              </span>
              <span className="text-zinc-500">
                {m.mode} · {m.taps ?? 0} taps · {((m.duration_ms ?? 0) / 1000).toFixed(1)}s
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
