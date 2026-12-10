/* Bridge through round 9: integer-dealer, but rounds 1-9 use bridge-dealer's
   dealer pick (drawn-card calls included). Field review (249 games) showed
   188/61 vs integer-dealer's 186/63 — small but consistent edge in both
   archive halves: early drawn-card calls compound through more remaining
   rounds. Promotion candidate per the standing gate (216-deck lab H2H). */
import * as integerDealer from "./integer-dealer-five-chip.mjs";
import * as bridge from "./bridge-dealer.mjs";

export * from "./integer-dealer-five-chip.mjs";

export function dealerPick(g) {
  return g.round <= 9 ? bridge.dealerPick(g) : integerDealer.dealerPick(g);
}
