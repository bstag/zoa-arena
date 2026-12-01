/* Shared game primitives: the documented provably-fair shuffle and payout
   settlement, used by the simulator, the walkthrough, and any analysis tool. */
import { payoutFor } from "../agent/strategy.mjs";
import { createHash } from "node:crypto";

export const COLORS = ["blue", "green", "yellow", "red"];
export const SHAPES = ["lion", "man", "ox", "eagle"];

/** the site's documented shuffle: color-major deck + 3 wilds appended,
    Fisher–Yates keyed by sha256(`${seed}:${i}`), i = 18..1, first 6 bytes BE.
    Verified card-for-card against a real settled replay (match 750). */
export function deckFromSeed(seed) {
  const d = [];
  for (const c of COLORS) for (const s of SHAPES) d.push({ color: c, shape: s, wild: false });
  d.push({ wild: true }, { wild: true }, { wild: true });
  for (let i = d.length - 1; i > 0; i--) {
    const j = createHash("sha256").update(`${seed}:${i}`).digest().readUIntBE(0, 6) % (i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export const commitFor = (gameId, seed) => createHash("sha256").update(`${gameId}:${seed}`).digest("hex");

/** net chip delta of one player bet against a known card */
export function settleBet(bet, card, dealerCalledWild) {
  if (card.wild) return bet.zone === "wild" ? bet.amount * (dealerCalledWild ? 10 : 5) : -bet.amount;
  if (bet.zone === "wild") return -bet.amount;
  if (bet.zone.startsWith("x:")) {
    const [, c, s] = bet.zone.split(":");
    return card.color === c && card.shape === s ? bet.amount * 10 : -bet.amount;
  }
  if (bet.zone.startsWith("c:")) return card.color === bet.zone.slice(2) ? bet.amount * 2 : -bet.amount;
  if (bet.zone.startsWith("s:")) return card.shape === bet.zone.slice(2) ? bet.amount * 2 : -bet.amount;
  return -bet.amount;
}

/** Net chip delta of the dealer's mandatory pick. */
export function settleDealer({ zone, amount }, card) {
  if (card.wild) return amount * (zone === "wild" ? 10 : 5);
  if (zone === `x:${card.color}:${card.shape}`) return amount * 10;
  const [, color, shape] = zone.split(":");
  if ((zone.startsWith("x:") && (color === card.color || shape === card.shape)) ||
      zone === `c:${card.color}` || zone === `s:${card.shape}`) return amount * 2;
  return -amount;
}

export function playerWinners(card, dealerBet) {
  // The rider doubles wild's payout. Recorded wild draws still pay only
  // the wild spot, including when a player also wagers with the dealer.
  if (card.wild) return ["wild"];
  const hit = dealerBet && settleDealer({ zone: dealerBet.zone, amount: 1 }, card) > 0;
  return [`x:${card.color}:${card.shape}`, `c:${card.color}`, `s:${card.shape}`, hit ? "wd" : "ad"];
}

export function settleWinningBet(bet, winners, dealerBet) {
  return winners.includes(bet.zone) ? bet.amount * payoutFor(bet.zone, { dealerBet }) : -bet.amount;
}
