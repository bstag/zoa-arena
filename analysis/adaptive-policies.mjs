// One factory per four-seat deal. The panel and action caches can be shared
// only across alternatives on the same public history and dealer schedule.
import { original, wide } from "./panel-cuts.mjs";
import * as base from "../variants/integer-dealer.mjs";
import { recovery } from "./recovery-policies.mjs";
import { createPanel, median, rankOf } from "./reference-panel.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

export const names = ["integer", "fixed", "adaptive", "rescue", "protect", "below-median",
  "double-check", "gap", "all-turns", "switch-only", "race", "podium"];
export const followups = ["integer", "fixed", "adaptive", "race", "double-check", "calibrated",
  "wide-adaptive", "wide-race", "hybrid", "early-race", "late-race", "repeat-race"];
const stack = g => g.players[g.you].tokens;
const total = xs => xs.reduce((s,x) => s+x, 0);
const same = (a,b) => a.amount === b.amount && a.zone === b.zone;

function outcomes(g) {
  const left = remaining(g.history);
  const deck = Object.entries(left).flatMap(([z,n]) => {
    const [,color,shape] = z.split(":");
    return Array(n).fill(z === "wild" ? { wild: true } : { color, shape });
  });
  return { zones: Object.keys(left), net: zone => deck.map(card => settleDealer({ zone, amount: 1 }, card)) };
}

// Among equal payout distributions, prefer the card whose hits differ most.
function switchCard(pick, market) {
  const reference = market.net(pick.zone);
  const signature = xs => xs.slice().sort((a,b) => a-b).join(",");
  const key = signature(reference);
  let zone = pick.zone, max = 0;
  for (const z of market.zones) {
    if (z === "wild") continue;
    const pay = market.net(z);
    if (signature(pay) !== key) continue;
    const distance = pay.filter((x,i) => x !== reference[i]).length;
    if (distance > max) { max = distance; zone = z; }
  }
  return { ...pick, zone };
}

export function actionFor(name, balance, scores) {
  const rank = rankOf(balance, scores);
  const [extreme, lower, upper] = name === "calibrated" ? original
    : name === "wide-adaptive" ? wide : [0.05, 0.2, 0.8];
  const low = rank <= lower, high = rank >= upper;
  if (name === "below-median") return rank < 0.5 ? "raise" : "keep";
  if (name === "double-check") return balance <= 200 && rank < 0.5 ? "raise" : "keep";
  if (name === "gap") return balance < 0.75 * median(scores) ? "raise" : "keep";
  if (name === "switch-only") return low ? "switch" : "keep";
  if (high && name !== "rescue") return "protect";
  if (low && name !== "protect") return rank <= extreme ? "surge" : "raise";
  return "keep";
}

// Choose a legal call based on the reference standings after each possible
// next card. Use the identical hypothetical card for every player.
function race(pick, balance, panel, market, podium) {
  const targets = market.net(pick.zone).map(() => []);
  for (const { tokens, pick: ref } of panel) {
    const net = ref ? market.net(ref.zone) : targets.map(() => 0);
    for (let i=0; i<targets.length; i++) targets[i].push(tokens + net[i] * (ref?.amount ?? 0));
  }
  const evaluate = ({zone,amount}) => {
    const values = market.net(zone).map(x => balance + x * amount);
    if (Math.min(...values) < MIN_BET) return null;
    const log = total(values.map(v => Math.log(v/balance))) / values.length;
    const utility = total(values.map((v,i) => {
      const rank = rankOf(v, targets[i]);
      return podium ? Number(rank >= 0.8) : rank;
    })) / values.length;
    return { log, utility };
  };
  const ref = evaluate(pick);
  if (!ref) return pick;
  let best = pick, score = ref;
  const stakes = new Set([pick.amount, pick.amount-1, pick.amount+1,
    ...[0.75,0.90,1.1,1.25].map(x => Math.round(pick.amount*x))]);
  for (const zone of market.zones) for (const amount of stakes) {
    if (amount < MIN_BET || amount > balance) continue;
    const value = evaluate({zone,amount});
    if (!value || value.log < ref.log - 0.01 || value.utility < ref.utility + 0.01) continue;
    if (value.utility > score.utility || (value.utility === score.utility && value.log > score.log)) {
      best = {zone,amount};
      score = value;
    }
  }
  return best;
}

export function adaptiveGame(extended = false) {
  const other = extended ? createPanel(true) : null, wider = new Map();
  const step = createPanel(), snapshots = new Map(), bets = new Map();
  const diagnostics = { changed: {}, states: {} };
  function observe(g) {
    if (!snapshots.has(g.round)) {
      snapshots.set(g.round, step(g));
      if (other && g.round <= 9) wider.set(g.round, other(g));
    }
    return snapshots.get(g.round);
  }
  function decide(name, g, pick, panel) {
    if (name === "integer") return pick;
    if (name === "fixed") return recovery["chaos-phoenix"].dealerPick(g);
    const balance = stack(g);
    if (balance < 15) return pick;
    if (name === "hybrid" && balance <= 200) return recovery["chaos-phoenix"].dealerPick(g);
    if (name === "early-race" && g.round !== 5) return pick;
    if (name === "late-race" && g.round !== 13) return pick;
    if (!["all-turns", "repeat-race", "early-race", "late-race"].includes(name) && g.round !== 9) return pick;
    if (name.startsWith("wide-")) panel = wider.get(g.round);
    const scores = panel.map(p => p.tokens);
    const market = outcomes(g);
    if (name.endsWith("race") || name === "podium" || name === "hybrid") return race(pick, balance, panel, market, name === "podium");
    const action = actionFor(name, balance, scores);
    if (action === "keep") return pick;
    const risky = market.net(pick.zone).includes(-1);
    if (action === "protect") return risky
      ? { ...pick, amount: Math.max(MIN_BET, Math.floor(0.75 * pick.amount)) } : pick;
    const alt = switchCard(pick, market);
    if (!risky || action === "switch") return alt;
    const amount = Math.floor(balance * (action === "surge" ? 0.8 : 0.65));
    return { ...alt, amount: Math.max(pick.amount, Math.min(balance - MIN_BET, amount)) };
  }
  function make(name) {
    return {
      dealerPick(g) {
        const pick = base.dealerPick(g);
        if (g.players.length !== 4 || g.round > 13) return pick;
        const panel = observe(g);
        if (![5,9,13].includes(g.round)) return pick;
        if (name === "integer") {
          const scores = panel.map(p => p.tokens);
          diagnostics.states[g.round] = { stack: stack(g), rank: rankOf(stack(g), scores), median: median(scores) };
          if (wider.has(g.round)) diagnostics.states[g.round].wideRank = rankOf(stack(g), wider.get(g.round).map(x => x.tokens));
        }
        const choice = decide(name, g, pick, panel);
        if (!same(choice,pick)) (diagnostics.changed[name] ??= []).push(g.round);
        return choice;
      },
      bets(g) {
        if (g.players.length === 4 && g.round < 13) observe(g);
        const key = g.round + "/" + stack(g);
        if (!bets.has(key)) bets.set(key, base.bets(g));
        return bets.get(key);
      },
    };
  }
  return { policies: Object.fromEntries((extended ? followups : names).map(n => [n,make(n)])), diagnostics };
}
