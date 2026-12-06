import { normalizeReplayScores } from "../agent/replay-cache.mjs";
import { humanSeat } from "./replay-round.mjs";

// Only head-to-head Blackstag games belong in the watch's opponent profiles.
export function profileGame(raw) {
  const { match, challenger, defender } = normalizeReplayScores(raw);
  const sides = [challenger, defender];
  const ours = sides.find(s => s?.userId === 395);
  if (!ours || match?.status !== "resolved" || match.resolution !== "score") return;
  const opponent = sides.find(s => s && s !== ours);
  if (!opponent || !Number.isFinite(Date.parse(match.resolvedAt))) throw Error("missing opponent or resolution time");

  for (const side of sides) {
    if (side.rounds?.length !== 19) throw Error("incomplete game");
    const seat = humanSeat(side);
    let stack = 250;
    for (const [i, rd] of side.rounds.entries()) {
      if (rd.round !== i + 1 || !rd.deltas) throw Error("missing round or delta");
      stack += rd.deltas[seat] ?? 0;
      if (!Number.isSafeInteger(stack) || stack < 0 || rd.tokens?.[seat] !== stack) throw Error("round balance mismatch");
    }
    if (stack !== side.score) throw Error("final score mismatch");
  }

  const seat = humanSeat(opponent);
  const sample = { matchId: match.id, at: match.resolvedAt, won: match.winnerId === opponent.userId,
    score: opponent.score, stakeBasis: "opening", dealerRounds: 0, betRounds: 0, sitRounds: 0,
    dealerStakes: [], betStakes: [], endStakes: [], earlyStakes: [], lines: [], zones: {} };
  let opening = 250;
  for (const rd of opponent.rounds) {
    const dealer = rd.dealerSeat === seat;
    const bets = dealer ? [rd.dealerBet] : rd.bets.filter(b => b.seat === seat);
    if (bets.some(b => !Number.isSafeInteger(b?.amount) || b.amount < 0)) throw Error("invalid stake");
    const total = bets.reduce((sum, b) => sum + b.amount, 0);
    if (total > opening) throw Error("stake exceeds opening balance");
    if (dealer || bets.length) {
      const fraction = opening ? total / opening : 0;
      (rd.round >= 15 ? sample.endStakes : sample.earlyStakes).push(fraction);
      if (dealer) {
        sample.dealerRounds++;
        sample.dealerStakes.push(fraction);
      } else {
        sample.betRounds++;
        sample.betStakes.push(fraction);
        sample.lines.push(bets.length);
        for (const bet of bets) {
          const zone = bet.zone.split(":")[0];
          sample.zones[zone] = (sample.zones[zone] ?? 0) + 1;
        }
      }
    } else sample.sitRounds++;
    opening = rd.tokens[seat];
  }
  return { name: opponent.name, sample };
}
