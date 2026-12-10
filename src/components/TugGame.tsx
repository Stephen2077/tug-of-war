"use client";

import { useCallback, useEffect, useState } from "react";

type Team = "red" | "blue";
const PULL = 4;
const LIMIT = 100;

export default function TugGame() {
  // pos < 0 = rope pulled toward red (left); pos > 0 = toward blue (right)
  const [pos, setPos] = useState(0);
  const [winner, setWinner] = useState<Team | null>(null);
  const myTeam: Team = "red";

  const applyPull = useCallback((team: Team) => {
    setPos((p) => {
      const next = Math.max(-LIMIT, Math.min(LIMIT, p + (team === "red" ? -PULL : PULL)));
      if (next <= -LIMIT) setWinner((w) => w ?? "red");
      if (next >= LIMIT) setWinner((w) => w ?? "blue");
      return next;
    });
  }, []);

  // CPU (blue): pulls at a random 5-8 taps/sec while the match runs.
  useEffect(() => {
    if (winner) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      applyPull("blue");
      timer = setTimeout(tick, 1000 / (5 + Math.random() * 3));
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [winner, applyPull]);

  const onTap = () => {
    if (winner) return;
    applyPull(myTeam);
  };

  const reset = () => {
    setPos(0);
    setWinner(null);
  };

  const markerLeft = 50 + pos / 2; // percent

  return (
    <main className="flex h-dvh flex-col bg-zinc-950 text-white select-none">
      <header className="px-4 pt-3 text-center">
        <h1 className="text-xl font-black tracking-tight">Tug of War · 全场拔河</h1>
        <p className="mt-1 text-sm text-zinc-300">
          Tap as fast as you can to pull the rope to your side — first past the line wins!
        </p>
        <p className="text-sm text-zinc-400">狂点屏幕把绳子拉到你这边，先过线的赢</p>
      </header>

      <section className="relative mx-4 mt-4 h-28 overflow-hidden rounded-2xl">
        <div className="absolute inset-y-0 left-0 w-1/2 bg-red-600/30" />
        <div className="absolute inset-y-0 right-0 w-1/2 bg-blue-600/30" />
        <div className="absolute inset-y-0 left-0 w-[2%] bg-red-500" />
        <div className="absolute inset-y-0 right-0 w-[2%] bg-blue-500" />
        <div className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 bg-white/80" />
        <div className="absolute left-0 right-0 top-1/2 h-2 -translate-y-1/2 bg-amber-200/90" />
        <div
          className="absolute top-1/2 h-14 w-4 -translate-x-1/2 -translate-y-1/2 rounded bg-yellow-300 shadow-[0_0_16px_#fde047] transition-[left] duration-75"
          style={{ left: `${markerLeft}%` }}
        />
        <span className="absolute left-3 top-2 text-xs font-bold text-red-300">RED</span>
        <span className="absolute right-3 top-2 text-xs font-bold text-blue-300">BLUE</span>
      </section>

      <button
        type="button"
        onPointerDown={onTap}
        className={`m-4 flex flex-1 touch-manipulation flex-col items-center justify-center rounded-3xl text-3xl font-black active:scale-[0.98] ${
          myTeam === "red" ? "bg-red-600" : "bg-blue-600"
        }`}
        style={{ touchAction: "manipulation" }}
      >
        {winner ? `${winner.toUpperCase()} WINS!` : "TAP! 点!"}
        <span className="mt-2 text-base font-medium opacity-80">
          You are {myTeam.toUpperCase()} · vs CPU
        </span>
      </button>

      {winner && (
        <div className="fixed inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-black/70">
          <p className={`text-5xl font-black ${winner === "red" ? "text-red-400" : "text-blue-400"}`}>
            {winner.toUpperCase()} WINS!
          </p>
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-white px-8 py-4 text-xl font-bold text-black"
          >
            Play again / 再来一局
          </button>
        </div>
      )}
    </main>
  );
}
