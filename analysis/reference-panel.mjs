// Offline reference players. Advance once per public turn on our own table.
// A round's decisions are settled only when the next state reveals the card.
import * as base from "../variants/integer-dealer.mjs";
import * as five from "../variants/integer-dealer-five-chip.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import * as bridge from "../variants/bridge-dealer.mjs";
import * as cover from "../variants/dealer-cover.mjs";
import * as drawdown from "../variants/drawdown-kelly.mjs";
import * as half from "../variants/half-risk-dealer.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { checkDealer, checkBets } from "../agent/wagers.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";

const scaled = factor => ({
  bets: base.bets,
  dealerPick(g) {
    const pick = base.dealerPick(g);
    const stack = g.players[g.you].tokens;
    return { ...pick, amount: Math.min(stack, Math.max(MIN_BET, Math.round(pick.amount * factor))) };
  },
});
const openings = Object.keys(remaining([])).filter(zone => zone !== "wild");
const styles = [five, joint, bridge, cover, drawdown, half, scaled(0.8), scaled(1.2)];
export function rankOf(stack, scores) {
  return scores.reduce((s,x) => s + (stack === x ? 0.5 : Number(stack > x)), 0) / scores.length;
}
export function median(scores) {
  const sorted = [...scores].sort((a,b) => a-b);
  return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
}

export function createPanel(wide = false) {
  const openers = wide ? [scaled(0.6), scaled(0.85), scaled(1.15), scaled(1.4)] : [base];
  const players = [
    ...openers.flatMap(policy => openings.map(zone => ({ zone, policy, tokens: 250 }))),
    ...styles.map(policy => ({ policy, tokens: 250 })),
  ];
  let turn = 0, lastDealer;
  return g => {
    if (g.round !== turn + 1 || g.history.length !== turn) throw Error("Expected the next public turn");
    turn++;
    const card = g.history.at(-1);
    const winners = card && lastDealer ? playerWinners(card, lastDealer) : [];
    const cache = new Map();
    const deal = g.dealerSeat === g.you;
    for (const player of players) {
      if (player.pick) player.tokens += settleDealer(player.pick, card);
      if (player.lines) for (const line of player.lines) {
        player.tokens += settleWinningBet(line, winners, lastDealer);
      }
      player.pick = player.lines = undefined;
      // A busted reference stays out. It cannot change our table's schedule.
      if (player.tokens < MIN_BET) continue;
      const shadow = { ...g, players: g.players.map((_, seat) =>
        ({ seat, tokens: seat === g.you ? player.tokens : 250 })) };
      const key = (player.zone ? "open" + openers.indexOf(player.policy) : styles.indexOf(player.policy)) + "/" + player.tokens;
      if (!cache.has(key)) cache.set(key, deal
        ? checkDealer(shadow, player.policy.dealerPick(shadow))
        : checkBets(shadow, player.policy.bets(shadow)));
      if (deal) player.pick = turn === 1 && player.zone ? { ...cache.get(key), zone: player.zone } : cache.get(key);
      else player.lines = cache.get(key);
    }
    lastDealer = deal ? null : g.dealerBet;
    return players.map(({ tokens, pick }) => ({ tokens, pick }));
  };
}
