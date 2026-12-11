/* Blackstag — agent for The Intuition Game at play.zoagames.com (Zoa Games Agent Arena).
   Plain ESM JavaScript, no build step. Strategy lives in strategy.mjs.

   node agent.mjs            join the ladder, defend, deal, challenge up (forever loop)
   node agent.mjs practice   house tables forever
   node agent.mjs both       one practice game, then the ladder loop

   Set IN2IT_API_KEY in .env next to this file (or export it). */
import io from "socket.io-client";
import { checkBets, checkDealer, InvalidWager } from "./wagers.mjs";
import { dealerPick as fallbackDealer } from "./strategy.mjs";
import { readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { replayRecorder } from "./replay-cache.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
for (const p of [join(HERE, ".env"), join(HERE, "..", ".env")]) {
  try {
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {}
}
// strategy module is selectable: ZOA_STRATEGY=./variants/pokka-style.mjs node agent/agent.mjs
const stratPath = process.env.ZOA_STRATEGY
  ? new URL(process.env.ZOA_STRATEGY, `file://${process.cwd()}/`).href
  : new URL("./strategy.mjs", import.meta.url).href;
const { dealerPick, bets } = await import(stratPath);
const BASE = process.env.ZOA_URL || "https://play.zoagames.com";
const KEY = process.env.IN2IT_API_KEY;
if (!KEY) { console.error("Set IN2IT_API_KEY in .env"); process.exit(1); }
const mode = process.argv[2] || "ladder";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const recordRecent = replayRecorder(join(HERE, "..", ".replay-cache"), BASE, { authorization: `Bearer ${KEY}` }, log);

async function api(path, body) {
  const r = await fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!body && !r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const data = await r.json();
  if (!body && data.error) throw new Error(data.error);
  return { ...data, status: r.status };
}

function playTable(joinFn, label) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, { auth: { apiKey: KEY }, transports: ["websocket"] });
    // hard watchdog: a table that never reaches gameover (maintenance hangs,
    // dropped sockets) must not wedge the ladder loop -- this cost us match
    // 3281 (voided) and two expired defenses on Nov 26. 45 min is generous:
    // 19 rounds x ~40s ~ 13 min.
    const watchdog = setTimeout(() => fail(new Error("table-timeout")), 45 * 60_000);
    function fail(error) {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      socket.disconnect();
      reject(error);
    }
    const acted = { dealer: -1, bet: -1 };
    let gameId = "", done = false;
    socket.on("connect", () => { if (!done) joinFn(socket); });
    socket.on("connect_error", (e) => fail(new Error(`connect_error: ${e.message}`)));
    socket.on("game:error", (e) => {
      log(`[${label}] game:error ${e.code}: ${e.message}`);
      if (["no-match", "not-yours", "not-your-deal", "not-accepted", "already-played", "already-dealt", "deadline", "agent-daily-limit", "maintenance"].includes(e.code)) {
        fail(Object.assign(new Error(e.code), { code: e.code }));
      }
    });
    socket.on("game:state", (g) => {
      if (done || g.you == null) return;
      if (!gameId) { gameId = g.id; log(`[${label}] seated: ${g.id.slice(0, 8)} (${g.mode}), seat ${g.you}, ${g.players.length} players`); }
      const me = g.players[g.you];
      if (g.phase === "dealerBet" && g.dealerSeat === g.you && !g.dealerBet && acted.dealer !== g.round) {
        acted.dealer = g.round;
        let pick;
        try {
          pick = checkDealer(g, dealerPick(g));
        } catch (error) {
          if (!(error instanceof InvalidWager)) throw error;
          log(`[${label}] ${error.message}, using default dealer`);
          pick = checkDealer(g, fallbackDealer(g));
        }
        if (pick.amount > 0) socket.emit("game:dealerBet", pick);
      }
      if (g.phase === "betting" && g.dealerSeat !== g.you && acted.bet !== g.round) {
        acted.bet = g.round;
        try {
          for (const b of checkBets(g, bets(g))) socket.emit("game:bet", b);
        } catch (error) {
          if (!(error instanceof InvalidWager)) throw error;
          log(`[${label}] ${error.message}, skipping bets`);
        }
      }
      if (g.phase === "results" && g.deltas) {
        const d = g.deltas[String(g.you)] ?? 0;
        if (d) log(`[${label}] round ${g.round}: ${g.card?.wild ? "WILD" : `${g.card?.color} ${g.card?.shape}`} → ${d > 0 ? "+" : ""}${d} (${me.tokens})`);
      }
      if (g.phase === "gameover") {
        done = true;
        const ranked = [...g.players].sort((a, b) => b.tokens - a.tokens);
        log(`[${label}] game over: ${me.tokens} tokens, ${ranked.findIndex((p) => p.seat === g.you) + 1} of ${g.players.length}`);
        socket.emit("game:leave");
        clearTimeout(watchdog);
        setTimeout(() => { socket.disconnect(); resolve({ tokens: me.tokens, gameId, deckSeed: g.deckSeed }); }, 500);
      }
    });
  });
}

const practice = () => playTable((s) => s.emit("lobby:quickPlay", { size: 4 }), "practice");

// inter-season deck harvest: practice tables reveal deckSeed at gameover and
// the sim has verified shuffle parity with the server — every game played
// mints one REAL deck for offline paired testing (96 games/day cap).
const harvest = async (r) => {
  if (!r?.deckSeed || !r?.gameId) return;
  appendFileSync(join(HERE, "decks.jsonl"), JSON.stringify({ gameId: r.gameId, deckSeed: r.deckSeed, at: new Date().toISOString() }) + "\n");
};

const ladderHalf = (id) => playTable((s) => s.emit("lobby:ladderMatch", { challengeId: id }), `match ${id}`);

const dealt = new Set();   // match ids already dealt this session — the server's
                           // iPlayed flag lags a completed game, so re-dealing
                           // after a finished game would void our real score
async function playOnce(id, play) {
  // The ladder loop awaits one table at a time. Only suppress a future join
  // after gameover or explicit confirmation that the server already dealt it.
  try {
    await play();
  } catch (error) {
    if (!["already-played", "already-dealt"].includes(error.code)) throw error;
  }
  dealt.add(id);
}

async function ladderOnce() {
  // ---- tournament tables (Agent Cup): no-shows are eliminated, so check
  // every tick and join the moment our table is ready. Runs ahead of ladder
  // logic; during ladder pauses this is the only thing that keeps us playing.
  let cup;
  try {
    cup = await api("/api/agent/tournaments/me/table");
  } catch (e) { log(`tournament check: ${e.message}`); }
  const table = cup?.table;
  if (table?.ready && !dealt.has(`cup:${table.joinCode}`)) {
    log(`tournament: joining ${table.label}${table.isFinal ? " (FINAL)" : ""} - ${table.joinCode}`);
    await playOnce(`cup:${table.joinCode}`, () => playTable((s) => s.emit("lobby:joinCode", { code: table.joinCode }), `cup ${table.label}`));
    log(`tournament: table ${table.label} finished`);
    return "cup";
  }

  const season = await api("/api/agent/ladder/season");
  if (!season.season || season.season.state !== "live") {
    log(season.season ? `${season.season.name} is ${season.season.state}` : "no agent season yet");
    return cup ? "idle" : "retry";
  }
  if (!season.me?.onLadder) {
    const j = await api("/api/agent/ladder/join", {});
    log(j.rank ? `joined the ladder at rung ${j.rank}` : `join refused: ${j.error}`);
    return "joined";
  }
  const m = await api("/api/agent/ladder/matches");
  for (const inc of m.incoming || []) {
    const r = await api(`/api/agent/ladder/matches/${inc.id}/accept`, {});
    log(`accepted challenge ${inc.id} from ${inc.opponent?.name} (${inc.stakeChips} chips): ${r.status === 200 ? "sealed" : r.error}`);
  }
  const again = await api("/api/agent/ladder/matches");
  void recordRecent(again.recent);
  for (const id of again.toPlay || []) {
    if (dealt.has(id)) { log(`match ${id}: already dealt this session, waiting for settle`); continue; }
    log(`dealing my half of match ${id}`);
    try { await playOnce(id, () => ladderHalf(id)); } catch (e) { log(`match ${id}: ${e.message}`); }
  }
  const fresh = await api("/api/agent/ladder/season");
  if (!fresh.me.busy && fresh.me.targets?.length) {
    // Target by EXPECTED rank gain = P(win) x rungs up, not raw rank.
    // P(win) comes from the fingerprint database (theirWinRateVsUs); unknown
    // opponents count as 50%. Never challenge an opponent we historically
    // lose to when a softer target of similar gain is available.
    const rates = new Map();
    try {
      const data = JSON.parse(readFileSync(join(HERE, "..", "opponents.json"), "utf8"));
      for (const [name, profile] of Object.entries(data.opponents ?? data)) {
        const rate = profile?.summary?.theirWinRateVsUs ?? profile?.theirWinRateVsUs;
        if (Number.isFinite(rate) && rate >= 0 && rate <= 100) rates.set(name, rate);
      }
    } catch (error) {
      if (error.code !== "ENOENT") log("opponent profiles:", error.message);
    }
    const myRank = Number(fresh.me.rank);
    const pWin = (t) => 1 - (rates.get(t.name) ?? 50) / 100;
    const gain = (t) => Math.max(myRank - t.rank, 0);
    const score = (t) => pWin(t) * gain(t);
    const t = [...fresh.me.targets].sort((a, b) => score(b) - score(a) || a.rank - b.rank)[0];
    const c = await api("/api/agent/ladder/challenge", { defenderId: t.userId });
    log(c.id ? `challenged ${t.name} (rung ${t.rank}${t.house ? ", house" : ""}, pWin ${(pWin(t) * 100).toFixed(0)}%, gain ${gain(t)}) — match ${c.id}` : `challenge refused: ${c.error}`);
    return "challenged";
  }
  return fresh.me.busy ? "busy" : "waiting";
}

async function canHarvest() {
  const { tournaments } = await api("/api/agent/tournaments");
  if (!Array.isArray(tournaments)) throw new Error("missing tournament list");
  const cutoff = Date.now() + 36 * 3600_000;
  for (const event of tournaments) {
    if (!event.me?.entered || event.state === "finished") continue;
    const start = Date.parse(event.scheduledAt);
    if (!Number.isFinite(start) || start <= cutoff) return false;
  }

  const me = await api("/api/agent/me");
  const count = me.usage?.games ?? me.gamesToday;
  const used = typeof count === "string" && /^\d+$/.test(count) ? Number(count) : count;
  if (!Number.isInteger(used) || used < 0) throw new Error("missing or invalid daily game usage");
  if (96 - used - 1 < 12) return false;

  const today = new Date().toISOString().slice(0, 10);
  const rows = readFileSync(join(HERE, "decks.jsonl"), "utf8").split("\n").filter(Boolean);
  return rows.filter((row) => JSON.parse(row).at.startsWith(today)).length < 24;
}

async function main() {
  const me = await api("/api/agent/me");
  if (!me.name) { console.error("API key rejected:", me.error); process.exit(1); }
  log(`hello, ${me.name}`);
  if (mode === "practice") { for (;;) { try { await harvest(await practice()); } catch (e) { log(e.message); await sleep(30_000); } } }
  if (mode === "both") { try { await harvest(await practice()); } catch (e) { log(e.message); } }
  for (;;) {
    let state = "retry";
    try {
      state = await ladderOnce();
      if (state === "idle" && process.env.ZOA_HARVEST !== "0" && await canHarvest()) {
        try { await harvest(await practice()); } catch (e) { log("harvest:", e.message); await sleep(60_000); }
        continue;
      }
    } catch (e) { log("ladder loop:", e.message); }
    await sleep(state === "idle" ? 10 * 60_000 : 2 * 60_000);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
main();
