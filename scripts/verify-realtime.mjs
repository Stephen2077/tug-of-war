// Verifies: (1) broadcast A -> B on a channel, (2) RLS blocks B from updating A's match row.
// Usage: NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... node scripts/verify-realtime.mjs
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.log("SKIP: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set");
  process.exit(0);
}

const mk = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const a = mk();
const b = mk();
let ok = true;
const fail = (msg) => {
  ok = false;
  console.log("FAIL:", msg);
};

try {
  for (const [name, c] of [["A", a], ["B", b]]) {
    const { error } = await c.auth.signInAnonymously();
    if (error) throw new Error(`${name} anonymous sign-in: ${error.message}`);
  }

  // 1) Broadcast
  const room = `verify-${Date.now()}`;
  const subscribe = (ch) =>
    new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error("subscribe timeout")), 10000);
      ch.subscribe((s) => {
        if (s === "SUBSCRIBED") { clearTimeout(t); res(); }
        if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { clearTimeout(t); rej(new Error(s)); }
      });
    });
  const chB = b.channel(room);
  const received = new Promise((res) => {
    const t = setTimeout(() => res(null), 8000);
    chB.on("broadcast", { event: "pull" }, ({ payload }) => { clearTimeout(t); res(payload); });
  });
  await subscribe(chB);
  const chA = a.channel(room);
  await subscribe(chA);
  await chA.send({ type: "broadcast", event: "pull", payload: { team: "red" } });
  const got = await received;
  if (got?.team === "red") console.log("PASS: B received broadcast from A");
  else fail("B did not receive broadcast within 8s");
  await a.removeChannel(chA);
  await b.removeChannel(chB);

  // 2) RLS: A inserts, B tries to update
  const ins = await a.from("matches").insert({ winner: "red", mode: "verify", taps: 1, duration_ms: 1 }).select("id").single();
  if (ins.error) {
    fail(`A insert: ${ins.error.message}`);
  } else {
    const id = ins.data.id;
    console.log("PASS: A inserted own match", id);
    const upd = await b.from("matches").update({ winner: "blue" }).eq("id", id).select("id");
    if (upd.error || (upd.data ?? []).length === 0) console.log("PASS: B update of A's row affected 0 rows", upd.error?.message ?? "");
    else fail(`B updated A's row: ${JSON.stringify(upd.data)}`);
    const check = await a.from("matches").select("winner").eq("id", id).single();
    if (check.data?.winner === "red") console.log("PASS: A's row unchanged");
    else fail(`A's row changed: ${JSON.stringify(check.data)}`);
  }
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}

console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
