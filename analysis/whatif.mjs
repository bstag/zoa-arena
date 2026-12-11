import { checkBets, checkDealer } from "../agent/wagers.mjs";
/* Counterfactual engine: replay a SETTLED match's real deck through a candidate
   strategy and compare the final stack against what we actually scored.

   node analysis/whatif.mjs <matchId> <strategyPath> [challenger|defender]

   Same deck, same house dealer picks (read from the replay), only OUR decisions
   are substituted. This is a paired comparison on real ladder decks — the
   strongest tuning signal we can get short of playing live. Exit code 0. */
import { readFileSync } from "node:fs";
import { deckFromSeed, playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";
import { checkRotation, humanSeat, replayPlayers } from "./replay-round.mjs";
export { deckFromSeed } from "../sim/engine.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
for (const p of [join(HERE, "..", ".env")]) {
  try {
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {}
}
const KEY = process.env.IN2IT_API_KEY;
const BASE = process.env.ZOA_URL || "https://play.zoagames.com";

export async function fetchReplay(matchId) {
  const r = await fetch(`${BASE}/api/agent/ladder/matches/${matchId}/replay`, { headers: { authorization: `Bearer ${KEY}` } });
  const j = await r.json();
  if (!j || j.error) throw new Error(`replay fetch failed: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** run `strat` over the match's deck, substituting only our decisions */
export function whatif(replay, strat, side) {
  const meta = replay.match;
  const P = side === "defender" ? replay.defender : replay.challenger;
  const seat = humanSeat(P);
  const deck = deckFromSeed(meta.seed);
  let tokens = 250;
  const rounds = [];
  for (const rd of P.rounds) {
    checkRotation(P, rd, seat, tokens, meta.id);
    const idx = rd.round - 1;
    const card = deck[idx];
    const history = deck.slice(0, idx);
    const isDealer = rd.dealerSeat === seat;
    const g = { history, deckLeft: 19 - idx, dealerSeat: rd.dealerSeat, you: seat, round: rd.round, players: replayPlayers(P, seat, tokens, P.rounds[idx - 1]), dealerBet: null };
    let delta = 0;
    if (isDealer) {
      const pick = checkDealer(g, strat.dealerPick(g));
      g.dealerBet = { seat, zone: pick.zone, amount: pick.amount };
      delta = settleDealer(pick, card);
    } else {
      const dz = rd.dealerBet?.zone ?? "x:none:none";
      g.dealerBet = rd.dealerBet ?? { zone: dz, amount: 5 };
      const winners = rd.winners ?? playerWinners(card, g.dealerBet);
      for (const b of checkBets(g, strat.bets(g))) delta += settleWinningBet(b, winners, g.dealerBet);
    }
    tokens += delta;
    rounds.push({ round: rd.round, delta, tokens });
  }
  return { finalTokens: tokens, actual: P.score, rounds, side, seat };
}

/* CLI: node analysis/whatif.mjs <matchId> <strategyPath> [side] */
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()) && process.argv[2]) {
  const matchId = process.argv[2];
  const stratPath = process.argv[3];
  const side = process.argv[4];
  const replay = await fetchReplay(matchId);
  const picked = side || (replay.challenger.played && replay.challenger.humanSeat != null ? "challenger" : "defender");
  const strat = await import(new URL(stratPath, `file://${process.cwd()}/`).href);
  const res = whatif(replay, strat, picked);
  console.log(`match ${matchId} (${picked}): actual ${res.actual} → ${stratPath}: ${res.finalTokens}`);
}
