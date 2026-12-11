import { COLORS, SHAPES, MIN_BET } from "./strategy.mjs";

const dealerZones = new Set(["wild", ...COLORS.flatMap(color =>
  SHAPES.map(shape => `x:${color}:${shape}`))]);
const playerZones = new Set([...dealerZones, "ad", "wd",
  ...COLORS.map(color => `c:${color}`), ...SHAPES.map(shape => `s:${shape}`)]);

export class InvalidWager extends Error {}

// Validate the entire turn before sending or settling the first line.
export function checkBets(g, lines, dealer = false) {
  const stack = g.players[g.you].tokens;
  const context = `round ${g.round}, seat ${g.you}`;
  if (!Number.isSafeInteger(stack) || stack < 0 || !Array.isArray(lines)) {
    throw new InvalidWager(`${context}: invalid balance or wager list`);
  }
  const zones = dealer ? dealerZones : playerZones;
  let remaining = stack;
  for (const line of lines) {
    if (!zones.has(line?.zone) || !Number.isSafeInteger(line.amount) || line.amount < MIN_BET) {
      throw new InvalidWager(`${context}: invalid wager ${line?.zone} for ${line?.amount} chips`);
    }
    if (line.amount > remaining) {
      throw new InvalidWager(`${context}: stakes exceed ${stack} chips`);
    }
    remaining -= line.amount;
  }
  return lines;
}

export function checkDealer(g, pick) {
  if (pick?.amount === 0 && g.players[g.you].tokens < MIN_BET) return pick;
  checkBets(g, [pick], true);
  return pick;
}
