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

export function replayStrategy(side, strat, label) {
  const ourSeat = humanSeat(side);
  const rounds = side.rounds;
  let tokens = 250;
  const trace = [];
  for (const round of rounds) {
    const history = rounds.slice(0, round.round - 1).map((x) => x.card);
    const card = round.card;
    checkRecordedDelta(round, ourSeat, recordedActions(round, ourSeat), label);
    const weAreDealer = round.dealerSeat === ourSeat;
    const players = replayPlayers(side, ourSeat, tokens, rounds[round.round - 2]);
    const g = { history, round: round.round, deckLeft: 20 - round.round, dealerSeat: round.dealerSeat,
      you: ourSeat, players, dealerBet: weAreDealer ? null : round.dealerBet };
    let delta = 0;
    const acted = [];
    if (weAreDealer) {
      const pick = strat.dealerPick(g);
      if (pick.amount > 0) {
        delta = settleDealer(pick, card);
        acted.push(`D ${pick.zone}x${pick.amount}`);
      }
    } else {
      const winners = round.winners ?? playerWinners(card, round.dealerBet);
      for (const b of strat.bets(g)) {
        acted.push(`${b.zone}x${b.amount}`);
        delta += settleWinningBet(b, winners, round.dealerBet);
      }
    }
    tokens += delta;
    trace.push({ round: round.round, delta, tokens, acts: acted.join("+") || "sit" });
  }
  return { seat: ourSeat, tokens, trace };
}
