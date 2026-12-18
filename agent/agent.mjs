/* Blackstag — agent for The Intuition Game at play.zoagames.com (Zoa Games Agent Arena).
   Plain ESM JavaScript, no build step. Defaults to Integer Dealer.

   node agent.mjs            join the ladder, defend, deal, challenge up (forever loop)
   node agent.mjs practice   house tables forever
   node agent.mjs both       one practice game, then the ladder loop

   Set IN2IT_API_KEY in .env next to this file (or export it).
   ZOA_TABLE_FILLER=1 plays open-table games whenever the ladder is idle
   (monthly agent board); =dry only logs the decision. Shares the harvest
   budget guards. */
import io from "socket.io-client";
import { checkBets, checkDealer } from "./wagers.mjs";
import { dealerPick as fallbackDealer } from "./strategy.mjs";
import { readFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { replayRecorder, writeAtomic } from "./replay-cache.mjs";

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
const override = process.env.ZOA_STRATEGY;
const stratPath = override
  ? new URL(override.startsWith("file:") ? override : pathToFileURL(resolve(override)))
  : new URL("../variants/integer-dealer.mjs", import.meta.url);
const digest = data => createHash("sha256").update(data).digest("hex").slice(0, 12);
const { dealerPick, bets } = await import(stratPath.href);
if (typeof dealerPick !== "function" || typeof bets !== "function") throw new Error("Invalid strategy exports");
const BASE = process.env.ZOA_URL || "https://play.zoagames.com";
const KEY = process.env.IN2IT_API_KEY;
if (!KEY) { console.error("Set IN2IT_API_KEY in .env"); process.exit(1); }
const mode = process.argv[2] || "ladder";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
log(`strategy: ${fileURLToPath(stratPath)} (entry SHA256 ${digest(readFileSync(stratPath))}, ${override ? "override" : "default"})`);
const recordRecent = replayRecorder(join(HERE, "..", ".replay-cache"), BASE, { authorization: `Bearer ${KEY}` }, log);

// Optional observation only. Never pass its output to playTable.
let observer;
if (process.env.ZOA_OPENING_SHADOW === "1") {
  try {
    const { createObserver } = await import("../analysis/opening-observer.mjs");
    observer = createObserver(JSON.parse(readFileSync(join(HERE, "..", "opening-history.json"), "utf8")));
  } catch { log("Opening observer unavailable; continuing normally"); }
}

async function api(path, body) {
  const r = await fetch(BASE + path, {
    signal: AbortSignal.timeout(15_000),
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
      if (done) return;
      try { onState(g); } catch (error) { fail(error); }
    });
    function onState(g) {
      if (g.you == null) return;
      if (!gameId) { gameId = g.id; log(`[${label}] seated: ${g.id.slice(0, 8)} (${g.mode}), seat ${g.you}, ${g.players.length} players`); }
      const me = g.players[g.you];
      if (g.phase === "dealerBet" && g.dealerSeat === g.you && !g.dealerBet && acted.dealer !== g.round) {
        acted.dealer = g.round;
        let pick;
        try {
          pick = checkDealer(g, dealerPick(g));
        } catch (error) {
          log(`[${label}] ${error.message}, using default dealer`);
          pick = checkDealer(g, fallbackDealer(g));
        }
        if (pick.amount > 0) socket.emit("game:dealerBet", pick);
      }
      if (g.phase === "betting" && g.dealerSeat !== g.you && acted.bet !== g.round) {
        acted.bet = g.round;
        let lines;
        try {
          lines = checkBets(g, bets(g));
        } catch (error) {
          log(`[${label}] ${error.message}, skipping bets`);
          return;
        }
        for (const b of lines) socket.emit("game:bet", b);
      }
      if (g.phase === "results" && g.deltas) {
        const d = g.deltas[String(g.you)] ?? 0;
        if (d) log(`[${label}] round ${g.round}: ${g.card?.wild ? "WILD" : `${g.card?.color} ${g.card?.shape}`} → ${d > 0 ? "+" : ""}${d} (${me.tokens})`);
      }
      if (g.phase === "gameover") {
        const ranked = [...g.players].sort((a, b) => b.tokens - a.tokens);
        log(`[${label}] game over: ${me.tokens} tokens, ${ranked.findIndex((p) => p.seat === g.you) + 1} of ${g.players.length}`);
        done = true;
        socket.emit("game:leave");
        clearTimeout(watchdog);
        setTimeout(() => { socket.disconnect(); resolve({ tokens: me.tokens, gameId, deckSeed: g.deckSeed }); }, 500);
      }
    }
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

// Keep independent histories for each arena/account, including across restarts.
const dealt = new Set();
let historyPath;
let saving = Promise.resolve();
function restorePlayed(me) {
  const scope = digest(JSON.stringify([BASE, me.id ?? me.userId ?? me.name]));
  historyPath = join(HERE, "..", ".replay-cache", "runner", scope + ".json");
  try {
    const ids = JSON.parse(readFileSync(historyPath, "utf8"));
    if (!Array.isArray(ids) || !ids.every(id => typeof id === "string")) throw new Error("Invalid game history");
    for (const id of ids) dealt.add(id);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function playOnce(id, play) {
  if (dealt.has(String(id))) return;
  try {
    await play();
  } catch (error) {
    if (!["already-played", "already-dealt"].includes(error.code)) throw error;
  }
  dealt.add(String(id));
  if (dealt.size > 512) dealt.delete(dealt.values().next().value);
  // A Cup and ladder game may finish together. Serialize atomic replacements.
  saving = saving.then(() => writeAtomic(historyPath, JSON.stringify([...dealt])))
    .catch(error => log("Could not persist completed games:", error.message));
  await saving;
}

// Share the same check and socket between timer ticks and the main loop.
let cupTask;
function checkCup() {
  return cupTask ??= joinReadyCup()
    .catch(error => { log("tournament check:", error.message); return "retry"; })
    .finally(() => { cupTask = undefined; });
}

async function joinReadyCup() {
  const { table } = await api("/api/agent/tournaments/me/table");
  if (table?.ready && !dealt.has(`cup:${table.joinCode}`)) {
    log(`tournament: joining ${table.label}${table.isFinal ? " (FINAL)" : ""} - ${table.joinCode}`);
    await playOnce(`cup:${table.joinCode}`, () => playTable((s) => s.emit("lobby:joinCode", { code: table.joinCode }), `cup ${table.label}`));
    log(`tournament: table ${table.label} finished`);
    return "cup";
  }

  return "clear";
}

// Beta(1,1) prior. The opponent profile records wins from THEIR perspective.
function winProbability(profile) {
  const results = Object.values(profile?.samples ?? {}).filter(s => typeof s?.won === "boolean");
  if (results.length) return (1 + results.filter(s => !s.won).length) / (2 + results.length);
  const { matches, theirWinRateVsUs: rate } = profile?.summary ?? profile ?? {};
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return 0.5;
  const n = Number.isSafeInteger(matches) && matches >= 0 ? matches : 1;
  return (1 + n * (1 - rate / 100)) / (2 + n);
}

async function ladderOnce() {
  const cup = await checkCup();
  if (cup === "cup") return cup;
  const season = await api("/api/agent/ladder/season");
  if (!season.season || season.season.state !== "live") {
    log(season.season ? `${season.season.name} is ${season.season.state}` : "no agent season yet");
    return cup === "clear" ? "idle" : "retry";
  }
  if (!season.me?.onLadder) {
    const j = await api("/api/agent/ladder/join", {});
    log(j.rank ? `joined the ladder at rung ${j.rank}` : `join refused: ${j.error}`);
    return "joined";
  }
  const m = await api("/api/agent/ladder/matches");
  for (const inc of m.incoming || []) {
    const r = await api(`/api/agent/ladder/matches/${inc.id}/accept`, {});
    if (r.status === 200 && !r.error) observer?.accepted(inc);
    log(`accepted challenge ${inc.id} from ${inc.opponent?.name} (${inc.stakeChips} chips): ${r.status === 200 ? "sealed" : r.error}`);
  }
  const again = await api("/api/agent/ladder/matches");
  void recordRecent(again.recent);
  for (const id of again.toPlay || []) {
    if (cupTask) return cupTask;
    if (dealt.has(String(id))) { log(`match ${id}: already dealt, waiting for settle`); continue; }
    if (observer) {
      try { log("Opening shadow", JSON.stringify(observer.preview(id))); }
      catch { log("Opening preview unavailable"); }
    }
    log(`dealing my half of match ${id}`);
    try { await playOnce(id, () => ladderHalf(id)); } catch (e) { log(`match ${id}: ${e.message}`); }
  }
  const fresh = await api("/api/agent/ladder/season");
  if (cupTask) return cupTask;
  if (!fresh.me.busy && fresh.me.targets?.length) {
    // Expected climb = posterior win probability times rungs gained.
    const rates = new Map();
    try {
      const data = JSON.parse(readFileSync(join(HERE, "..", "opponents.json"), "utf8"));
      for (const [name, profile] of Object.entries(data.opponents ?? data)) {
        rates.set(name, winProbability(profile));
      }
    } catch (error) {
      if (error.code !== "ENOENT") log("opponent profiles:", error.message);
    }
    const myRank = Number(fresh.me.rank);
    const pWin = (t) => rates.get(t.name) ?? 0.5;
    const gain = (t) => Math.max(myRank - t.rank, 0);
    const score = (t) => pWin(t) * gain(t);
    const t = [...fresh.me.targets].sort((a, b) => score(b) - score(a) || a.rank - b.rank)[0];
    const c = await api("/api/agent/ladder/challenge", { defenderId: t.userId });
    if (c.id && !c.error) observer?.challenged(c.id, t);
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
  // Dec 2026 API: me.limits.{gamesPerDay,gamesToday}; older: me.usage.games / me.gamesToday
  const count = me.limits?.gamesToday ?? me.usage?.games ?? me.gamesToday;
  const cap = Number.isInteger(me.limits?.gamesPerDay) ? me.limits.gamesPerDay : 96;
  const used = typeof count === "string" && /^\d+$/.test(count) ? Number(count) : count;
  if (!Number.isInteger(used) || used < 0) throw new Error("missing or invalid daily game usage");
  if (cap - used - 1 < 12) return false;

  const today = new Date().toISOString().slice(0, 10);
  const rows = readFileSync(join(HERE, "decks.jsonl"), "utf8").split("\n").filter(Boolean);
  return rows.filter((row) => JSON.parse(row).at.startsWith(today)).length < 24;
}

// Monthly agent board filler: open-table games only while the live ladder has
// nothing for us to do ("waiting" = no targets, "busy" = our outgoing
// challenge is pending/unaccepted). Shares the practice-game budget guards
// (36h tournament blackout, 12-game reserve of the 96/day cap, 24 decks/day).
// ZOA_TABLE_FILLER=1 plays; =dry only logs the decision; unset does nothing.
const fillerMode = process.env.ZOA_TABLE_FILLER ?? "";
function fillerWants(state) {
  return (state === "waiting" || state === "busy") && fillerMode && process.env.ZOA_HARVEST !== "0";
}
async function playFiller(state) {
  if (fillerMode === "dry") { log(`table filler: ladder ${state}, would play an open table (dry)`); return false; }
  log(`table filler: ladder ${state}, playing an open table`);
  const r = await practice();
  await harvest(r);
  log(`table filler: game ${r.gameId} finished with ${r.tokens} tokens`);
  return true;
}

async function main() {
  const me = await api("/api/agent/me");
  if (!me.name) { console.error("API key rejected:", me.error); process.exit(1); }
  log(`hello, ${me.name}`);
  if (mode === "practice") { for (;;) { try { await harvest(await practice()); } catch (e) { log(e.message); await sleep(30_000); } } }
  restorePlayed(me);
  setInterval(() => void checkCup(), 30_000).unref();
  if (mode === "both" && await checkCup() === "clear") { try { await harvest(await practice()); } catch (e) { log(e.message); } }
  for (;;) {
    let state = "retry";
    try {
      state = await ladderOnce();
      if (state === "idle" && process.env.ZOA_HARVEST !== "0" && await canHarvest() && !cupTask) {
        try { await harvest(await practice()); } catch (e) { log("harvest:", e.message); await sleep(60_000); }
        continue;
      }
      if (fillerWants(state) && !cupTask && await canHarvest()) {
        try { if (await playFiller(state)) continue; } catch (e) { log("table filler:", e.message); await sleep(60_000); }
      }
    } catch (e) { log("ladder loop:", e.message); }
    await sleep(state === "idle" ? 10 * 60_000 : 2 * 60_000);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
main().catch(error => { console.error("Startup failed:", error.message); process.exitCode = 1; });
