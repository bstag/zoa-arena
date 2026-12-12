import { createHash } from "node:crypto";
import { remaining } from "../agent/strategy.mjs";

export function houseBet(left, dealerSeat, poolDraw, zoneDraw) {
  const all = Object.keys(left).filter(z => z !== "wild");
  const live = all.filter(z => left[z] > 0);
  const pool = dealerSeat !== 1 && poolDraw < 0.15 ? all : live;
  return { zone: live.length ? pool[Math.floor(zoneDraw * pool.length)] : "wild", amount: 5 };
}

// Approximate seat behavior from Season 0. House randomness is independent of
// shuffle, identical for competing policies, and never passed to a strategy.
export function sampleSchedule(index, cards) {
  const random = (i, draw) => createHash("sha256").update(`house-odd-v1/${index}/${i}/${draw}`)
    .digest().readUInt32BE() / 2 ** 32;
  return cards.map((_, i) => {
    const dealerSeat = i % 4;
    if (!dealerSeat) return { dealerSeat };
    const left = remaining(cards.slice(0, i));
    return { dealerSeat, dealerBet: houseBet(left, dealerSeat, random(i, 0), random(i, 1)) };
  });
}
