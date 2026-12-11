import { MIN_BET } from "../agent/strategy.mjs";
import { checkBets, checkDealer } from "../agent/wagers.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { normalizeReplayScores } from "../agent/replay-cache.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";

export function humanSeat(side) {
  return Number(side.humanSeat ?? Object.values(side.table ?? {}).find((player) => !player.isAI)?.seat ?? 0);
}

export function recordedActions(round, seat) {
  const winners = round.winners ?? playerWinners(round.card, round.dealerBet);
  const actions = (round.bets ?? []).filter((bet) => bet.seat === seat).map((bet) => ({
    bet, delta: settleWinningBet(bet, winners, round.dealerBet), dealer: false,
  }));
  if (round.dealerSeat === seat && round.dealerBet) {
    actions.push({ bet: round.dealerBet, delta: settleDealer(round.dealerBet, round.card), dealer: true });
  }
  return actions;
}

export function checkRecordedDelta(round, seat, actions, match) {
  const recorded = round.deltas?.[seat];
  if (recorded == null) return;
  const computed = actions.reduce((sum, action) => sum + action.delta, 0);
  if (computed !== recorded) {
    throw new Error(`${match}, round ${round.round}, seat ${seat}: recorded delta ${recorded}, computed ${computed}`);
  }
}

export function replayPlayers(side, ourSeat, tokens, previous) {
  const players = [];
  for (const player of Object.values(side.table ?? {})) {
    players[player.seat] = { ...player, tokens: previous?.tokens?.[player.seat] ?? 250 };
  }
  players[ourSeat] = { ...players[ourSeat], seat: ourSeat, tokens };
  return players;
}

export class RotationMismatch extends Error {}

// A candidate can go broke (or survive) at a different time. The recorded
// schedule remains usable only until the rotation next reaches that seat.
export function checkRotation(side, round, seat, stack, label) {
  const previous = side.rounds[round.round - 2];
  if (!previous) return;
  const size = previous.tokens?.length ?? Object.keys(side.table ?? {}).length;
  const distance = to => (to - previous.dealerSeat + size) % size || size;
  const scheduled = round.dealerSeat === seat;
  const skipped = !scheduled && previous.tokens?.[seat] < MIN_BET &&
    distance(seat) < distance(round.dealerSeat);
  if ((scheduled && stack < MIN_BET) || (skipped && stack >= MIN_BET)) {
    throw new RotationMismatch(`${label}, round ${round.round}: seat ${seat} has ${stack} chips but was ${scheduled ? "scheduled" : "skipped"} as dealer`);
  }
}

// Evaluate a full comparison before counting any of its scores. Other errors
// (invalid wagers, corrupt replays) must still fail the analysis.
export function comparableReplay(evaluate, warn = console.warn) {
  try {
    return evaluate();
  } catch (error) {
    if (!(error instanceof RotationMismatch)) throw error;
    warn(`Excluded ${error.message}`);
    return null;
  }
}

export function replayGroup(side, strategies, file) {
  return comparableReplay(() => Object.fromEntries(Object.entries(strategies)
    .map(([name, strategy]) => [name, replayStrategy(side, strategy, `${file} (${name})`)])));
}

export function replayStrategy(side, strat, label) {
  const ourSeat = humanSeat(side);
  const rounds = side.rounds;
  let tokens = 250;
  const trace = [];
  for (const round of rounds) {
    const history = rounds.slice(0, round.round - 1).map((x) => x.card);
    const card = round.card;
    checkRecordedDelta(round, ourSeat, recordedActions(round, ourSeat), label);
    checkRotation(side, round, ourSeat, tokens, label);
    const weAreDealer = round.dealerSeat === ourSeat;
    const players = replayPlayers(side, ourSeat, tokens, rounds[round.round - 2]);
    const g = { history, round: round.round, deckLeft: 20 - round.round, dealerSeat: round.dealerSeat,
      you: ourSeat, players, dealerBet: weAreDealer ? null : round.dealerBet };
    let delta = 0;
    const acted = [];
    if (weAreDealer) {
      const pick = checkDealer(g, strat.dealerPick(g));
      if (pick.amount > 0) {
        delta = settleDealer(pick, card);
        acted.push(`D ${pick.zone}x${pick.amount}`);
      }
    } else {
      const winners = round.winners ?? playerWinners(card, round.dealerBet);
      for (const b of checkBets(g, strat.bets(g))) {
        acted.push(`${b.zone}x${b.amount}`);
        delta += settleWinningBet(b, winners, round.dealerBet);
      }
    }
    tokens += delta;
    trace.push({ round: round.round, delta, tokens, acts: acted.join("+") || "sit" });
  }
  return { seat: ourSeat, tokens, trace };
}

export function verifiedMatches(dir, warn = console.warn) {
  const cases = [];
  const seen = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const replay = normalizeReplayScores(JSON.parse(readFileSync(join(dir, file), "utf8")));
    if (!replay.challenger || !replay.defender) continue;
    const sides = [replay.challenger, replay.defender];
    const side = sides.find((s) => s?.userId === 395);
    const otherSide = sides.find((s) => s !== side);
    const opponent = otherSide?.score;
    if (!side) continue;
    if (sides.some((s) => s.rounds?.length !== 19 || !Number.isFinite(s.score))) {
      warn(`Excluded ${file}: incomplete match`);
      continue;
    }
    const deck = (rounds) => rounds.map(({ card }) => card.wild ? "wild" : `${card.color}/${card.shape}`).join(",");
    if (deck(sides[0].rounds) !== deck(sides[1].rounds)) {
      warn(`Excluded ${file}: different deals`);
      continue;
    }
    // Keep separate matches against different opponents on the same deal.
    const key = String(replay.match?.id ?? JSON.stringify([replay.challenger.userId, replay.defender.userId,
      side.rounds.map((r) => r.card.wild ? "wild" : [r.card.color, r.card.shape]), opponent, side.score]));
    if (seen.has(key)) continue;
    const errors = [];
    for (const player of sides) {
      const seat = humanSeat(player);
      if (player.rounds.some((rd) => !rd.deltas)) {
        errors.push(`${player.name}: missing round deltas`);
        continue;
      }
      const total = player.rounds.reduce((balance, rd) => balance + (rd.deltas[seat] ?? 0), 250);
      if (total !== player.score) errors.push(`${player.name}: reconstructed ${total}, recorded ${player.score}`);
    }
    if (errors.length) {
      warn(`Excluded ${file}: ${errors.join(", ")}`);
      continue;
    }
    seen.add(key);
    cases.push({ side, otherSide, file, opponent, match: replay.match });
  }
  return cases;
}
