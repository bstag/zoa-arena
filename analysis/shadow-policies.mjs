// Offline duplicate-deal experiments. The rival estimate receives only older
// opening calls, Blackstag's own house calls and cards already revealed.
import * as base from "../variants/integer-dealer.mjs";
import { recovery } from "./recovery-policies.mjs";
import { MIN_BET, remaining } from "../agent/strategy.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";
import { checkBets, checkDealer } from "../agent/wagers.mjs";

const chips = g => g.players[g.you].tokens;
const sum = a => a.reduce((s,x) => s + x, 0);
const wealth = (stack, lines, card, dealer) => {
  const winners = playerWinners(card, dealer);
  return stack + sum(lines.map(b => settleWinningBet(b, winners, dealer)));
};

export function openingProfile(archive, cutoff, seed) {
  const recent = archive.filter(x => x.at < cutoff && x.seed !== seed)
    .sort((a,b) => b.at - a.at).slice(0, 10);
  if (recent.length < 3) return null;
  const zones = new Map();
  for (const { zone, amount } of recent) {
    if (!zones.has(zone)) zones.set(zone, []);
    zones.get(zone).push(amount);
  }
  for (const [zone, amounts] of zones) {
    if (3 * amounts.length < 2 * recent.length) continue;
    amounts.sort((a,b) => a-b);
    return { zone, amount: amounts[Math.floor(amounts.length / 2)] };
  }
  return null;
}

// Compute balances one turn at a time. Each completed turn requires a card
// from the public history. Never pass the recorded rival's current decisions.
function forecast(opening, predictions) {
  let balance = 250, previous;
  const byRound = new Map();
  return g => {
    if (byRound.has(g.round)) return byRound.get(g.round);
    if (g.round !== byRound.size + 1 || g.history.length !== g.round - 1) throw Error("Nonsequential history");
    if (previous) {
      const card = g.history.at(-1);
      balance = previous.pick ? balance + settleDealer(previous.pick, card)
        : wealth(balance, previous.lines, card, previous.dealer);
    }
    const shadow = { ...g, players: g.players.map((p, i) => i === g.you ? { ...p, tokens: balance } : p) };
    if (g.you === g.dealerSeat) {
      const pick = g.round === 1 && opening ? opening : base.dealerPick(shadow);
      previous = { pick: checkDealer(shadow, pick) };
    } else {
      previous = { lines: checkBets(shadow, base.bets(shadow)), dealer: g.dealerBet };
    }
    const result = { ...previous, stack: balance };
    byRound.set(g.round, result);
    predictions[g.round] = balance;
    return result;
  };
}

function cards(g) {
  return Object.entries(remaining(g.history)).flatMap(([zone, n]) => {
    const [, color, shape] = zone.split(":");
    return Array(n).fill({ zone, card: zone === "wild" ? { wild: true } : { color, shape } });
  });
}

// A ten percent lead is useful. Beyond that the marginal value of more
// chips diminishes. This smooth comparison tolerates some forecast error.
function contest(ours, theirs) {
  const x = Math.log((ours + 1) / (theirs + 1));
  return 1 / (1 + Math.exp(-x / 0.10));
}

function choose(reference, pay, targets, cost, choices) {
  const original = pay(reference);
  const log = xs => sum(xs.map(Math.log)) / xs.length;
  const floor = log(original) - cost;
  const utility = xs => sum(xs.map((x,i) => contest(x, targets[i]))) / xs.length;
  let best = reference, score = utility(original) + 0.005;
  for (const action of choices) {
    const values = pay(action);
    if (Math.min(...values) < MIN_BET || log(values) < floor - 1e-12) continue;
    const value = utility(values);
    if (value > score + 1e-12) { score = value; best = action; }
  }
  return best;
}

function dealerDuel(g, pick, ghost, mode) {
  if (chips(g) < 10 || ghost.stack < MIN_BET) return pick;
  const deck = cards(g);
  const pay = action => deck.map(({card}) => chips(g) + settleDealer(action, card));
  const targets = deck.map(({card}) => ghost.stack + settleDealer(ghost.pick, card));
  const stakes = new Set([pick.amount]);
  if (mode !== "tie") {
    for (const scale of [0.75, 0.9, 0.97, 1.03, 1.1, 1.25]) {
      stakes.add(Math.max(MIN_BET, Math.min(chips(g), Math.round(scale * pick.amount))));
    }
    stakes.add(Math.min(chips(g), ghost.pick.amount));
  }
  const signature = xs => xs.slice().sort((a,b) => a-b).join(",");
  const key = signature(pay(pick));
  const choices = [];
  for (const zone of Object.keys(remaining(g.history))) {
    for (const amount of stakes) {
      const action = { zone, amount };
      if (mode !== "tie" || signature(pay(action)) === key) choices.push(action);
    }
  }
  return choose(pick, pay, targets, mode === "tie" ? 0 : 0.025, choices);
}

// On round 18 with two distinct outcomes, transfer chips between the two
// exact lines. Leave both legal. The common final payout factor cancels.
function lastSplit(g, lines, ghost, desperate) {
  if (lines.length !== 2 || ghost.stack < MIN_BET) return lines;
  const deck = cards(g);
  if (deck.length !== 2 || !lines.every(b => deck.some(x => x.zone === b.zone))) return lines;
  const pay = action => deck.map(({card}) => wealth(chips(g), action, card, g.dealerBet));
  const targets = deck.map(({card}) => wealth(ghost.stack, ghost.lines, card, g.dealerBet));
  const choices = [];
  const behind = chips(g) < ghost.stack * 0.90;
  if (desperate && !behind) return lines;
  for (const pct of [0.01, 0.03, 0.08, 0.15, 0.25, 0.35, 0.45]) {
    for (const sign of [-1,1]) {
      const shift = sign * Math.max(1, Math.round(chips(g) * pct));
      const action = lines.map((b,i) => ({ ...b, amount: b.amount + (i ? -shift : shift) }));
      if (action.every(b => b.amount >= MIN_BET)) choices.push(action);
    }
  }
  return choose(lines, pay, targets, desperate ? Infinity : 0.04, choices);
}

// Require at least three earlier games. Score at most five. A model that
// frequently misses by more than ten percent cannot authorize late duels.
export function reliable(errors) {
  return errors.length >= 3 && 3 * errors.filter(x => x <= 0.10).length >= 2 * errors.length;
}

export const names = ["control", "chaos-phoenix", "read-nine", "copy-open", "tie-thirteen",
  "duel-thirteen", "duel-seventeen", "last-split", "hail-mary", "relay", "copy-read", "penny", "copy-duel", "gated-relay", "gated-copy"];

// One instance per game. All candidates share a forecast because they see
// the same revealed history and house schedule on a paired deal.
export function candidates(opening = null, trusted = false) {
  const predictions = {};
  const predict = forecast(opening, predictions);
  const wagers = new Map();
  const strategies = {};
  for (const name of names) {
    const copy = ["copy-open", "copy-read", "penny", "copy-duel"].includes(name)
      || (name === "gated-copy" && trusted);
    const relay = ["relay", "copy-duel"].includes(name) || (trusted && name.startsWith("gated-"));
    strategies[name] = {
      dealerPick(g) {
        const ghost = predict(g);
        const pick = base.dealerPick(g);
        if (name === "control" || g.players.length !== 4) return pick;
        if (copy && opening && g.round === 1) {
          // Try to edge the forecast on a hit, within ten percent of our normal stake.
          const amount = name === "penny" && Math.abs(opening.amount + 1 - pick.amount) <= pick.amount * 0.10
            ? opening.amount + 1 : pick.amount;
          return { zone: opening.zone, amount };
        }
        if (g.round === 9) {
          if (["read-nine", "copy-read"].includes(name) && chips(g) > 1.10 * ghost.stack) return pick;
          return recovery["chaos-phoenix"].dealerPick(g);
        }
        if (g.round === 13 && name === "tie-thirteen") return dealerDuel(g, pick, ghost, "tie");
        if ((g.round === 13 && (name === "duel-thirteen" || relay)) ||
            (g.round === 17 && (name === "duel-seventeen" || relay))) {
          return dealerDuel(g, pick, ghost, "duel");
        }
        return pick;
      },
      bets(g) {
        const ghost = predict(g);
        const key = g.round + "/" + chips(g);
        if (!wagers.has(key)) wagers.set(key, base.bets(g));
        const lines = wagers.get(key);
        if (g.round === 18 && g.players.length === 4 && (relay || name === "last-split" || name === "hail-mary")) {
          return lastSplit(g, lines, ghost, name === "hail-mary");
        }
        return lines;
      },
    };
  }
  return { strategies, predictions };
}
