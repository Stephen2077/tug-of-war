"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import confetti from "canvas-confetti";
import { supabase } from "@/lib/supabase";
import Leaderboard from "@/components/Leaderboard";

type Team = "red" | "blue";
type PresenceMeta = { user_id: string; team?: Team; online_at: string };
const PULL = 4;
const LIMIT = 100;

export default function TugGame() {
  // pos < 0 = rope pulled toward red (left); pos > 0 = toward blue (right)
  const [pos, setPos] = useState(0);
  const [winner, setWinner] = useState<Team | null>(null);
  const [online, setOnline] = useState(1);
  const [myTeam, setMyTeam] = useState<Team>("red");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const remoteWinRef = useRef(false);
  const userIdRef = useRef<string | null>(null);
  const tapsRef = useRef(0);
  const startRef = useRef(0);
  const [boardKey, setBoardKey] = useState(0);
  const live = online >= 2;

  const applyPull = useCallback((team: Team) => {
    setPos((p) => {
      const next = Math.max(-LIMIT, Math.min(LIMIT, p + (team === "red" ? -PULL : PULL)));
      if (next <= -LIMIT) setWinner((w) => w ?? "red");
      if (next >= LIMIT) setWinner((w) => w ?? "blue");
      return next;
    });
  }, []);

  const resetLocal = useCallback(() => {
    remoteWinRef.current = false;
    tapsRef.current = 0;
    startRef.current = 0;
    setPos(0);
    setWinner(null);
  }, []);

  // Realtime: anonymous auth + presence teams + broadcast pulls.
  useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    (async () => {
      const { data: sess } = await sb.auth.getSession();
      let userId = sess.session?.user.id;
      if (!userId) {
        const { data, error } = await sb.auth.signInAnonymously();
        if (error || !data.user) {
          console.warn("anonymous sign-in failed, staying single-player", error);
          return;
        }
        userId = data.user.id;
      }
      if (cancelled) return;
      const me = userId;
      userIdRef.current = me;
      const onlineAt = new Date().toISOString();

      channel = sb.channel("tug-room", {
        config: { presence: { key: me }, broadcast: { self: false } },
      });
      channelRef.current = channel;

      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel!.presenceState<PresenceMeta>();
          const byUser = new Map<string, PresenceMeta>();
          for (const metas of Object.values(state)) {
            for (const m of metas) if (!byUser.has(m.user_id)) byUser.set(m.user_id, m);
          }
          const users = [...byUser.values()].sort(
            (a, b) => a.online_at.localeCompare(b.online_at) || a.user_id.localeCompare(b.user_id),
          );
          setOnline(Math.max(1, users.length));
          const idx = users.findIndex((u) => u.user_id === me);
          const team: Team = idx >= 0 && idx % 2 === 1 ? "blue" : "red";
          setMyTeam((prev) => {
            if (prev !== team) void channel!.track({ user_id: me, team, online_at: onlineAt });
            return team;
          });
        })
        .on("broadcast", { event: "pull" }, ({ payload }) => {
          if (payload?.team === "red" || payload?.team === "blue") applyPull(payload.team);
        })
        .on("broadcast", { event: "win" }, ({ payload }) => {
          if (payload?.team === "red" || payload?.team === "blue") {
            remoteWinRef.current = true;
            setWinner((w) => w ?? payload.team);
          }
        })
        .on("broadcast", { event: "reset" }, () => resetLocal())
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel!.track({ user_id: me, team: "red", online_at: onlineAt });
          }
        });
    })();

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (channel) void sb.removeChannel(channel);
    };
  }, [applyPull, resetLocal]);

  // Switching between CPU and live mode starts a fresh match.
  const [prevLive, setPrevLive] = useState(live);
  if (prevLive !== live) {
    setPrevLive(live);
    setPos(0);
    setWinner(null);
  }

  // Cinematic fullscreen confetti in the winning team's colors.
  useEffect(() => {
    if (!winner) return;
    const colors = winner === "red" ? ["#ef4444", "#fca5a5", "#fde047"] : ["#3b82f6", "#93c5fd", "#fde047"];
    confetti({ particleCount: 180, spread: 100, startVelocity: 55, origin: { y: 0.6 }, colors, zIndex: 50 });
    const timers = [250, 500, 800, 1100].map((t, i) =>
      setTimeout(() => {
        confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors, zIndex: 50 });
        confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors, zIndex: 50 });
        if (i === 3) confetti({ particleCount: 220, spread: 160, startVelocity: 45, origin: { y: 0.3 }, colors, scalar: 1.3, zIndex: 50 });
      }, t),
    );
    return () => timers.forEach(clearTimeout);
  }, [winner]);

  // Record this player's own match row, then refresh the leaderboard.
  useEffect(() => {
    const sb = supabase;
    if (!winner || !sb || !userIdRef.current) return;
    const duration = startRef.current ? Date.now() - startRef.current : 0;
    void sb
      .from("matches")
      .insert({ winner, mode: live ? "live" : "cpu", taps: tapsRef.current, duration_ms: duration })
      .then(({ error }) => {
        if (error) console.warn("match not saved", error.message);
        setBoardKey((k) => k + 1);
      });
  }, [winner, live]);

  // Announce a locally detected win to the room.
  useEffect(() => {
    if (!winner || !live || remoteWinRef.current) return;
    void channelRef.current?.send({ type: "broadcast", event: "win", payload: { team: winner } });
  }, [winner, live]);

  // CPU (blue): pulls at a random 5-8 taps/sec, only in single-player.
  useEffect(() => {
    if (winner || live) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      applyPull("blue");
      timer = setTimeout(tick, 1000 / (5 + Math.random() * 3));
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [winner, live, applyPull]);

  const onTap = () => {
    if (winner) return;
    if (!startRef.current) startRef.current = Date.now();
    tapsRef.current += 1;
    applyPull(myTeam);
    if (live) {
      void channelRef.current?.send({ type: "broadcast", event: "pull", payload: { team: myTeam } });
    }
  };

  const reset = () => {
    resetLocal();
    if (live) void channelRef.current?.send({ type: "broadcast", event: "reset", payload: {} });
  };

  const markerLeft = 50 + pos / 2; // percent

  return (
    <main className="min-h-dvh bg-zinc-950 text-white select-none">
      <div className="flex h-dvh flex-col">
      <header className="px-4 pt-3 text-center">
        <h1 className="text-xl font-black tracking-tight">Tug of War · 全场拔河</h1>
        <p className="mt-1 text-sm text-zinc-300">
          Tap as fast as you can to pull the rope to your side — first past the line wins!
        </p>
        <p className="text-sm text-zinc-400">狂点屏幕把绳子拉到你这边，先过线的赢</p>
        <p className="mt-1 text-xs font-semibold text-amber-300">
          {live ? `Live: ${online} players` : "vs CPU"} · online {online}
        </p>
      </header>

      <section className="relative mx-4 mt-3 h-28 shrink-0 overflow-hidden rounded-2xl">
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
        className={`m-4 flex min-h-48 flex-1 touch-manipulation flex-col items-center justify-center rounded-3xl text-3xl font-black active:scale-[0.98] ${
          myTeam === "red" ? "bg-red-600" : "bg-blue-600"
        }`}
        style={{ touchAction: "manipulation" }}
      >
        {winner ? `${winner.toUpperCase()} WINS!` : "TAP! 点!"}
        <span className="mt-2 text-base font-medium opacity-80">
          You are {myTeam.toUpperCase()} · {live ? "Live" : "vs CPU"}
        </span>
      </button>
      </div>

      <Leaderboard refreshKey={boardKey} />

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
