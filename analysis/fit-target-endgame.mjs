// Reproduce the frozen Season 0 calibration for variants/target-endgame.mjs.
import { verifiedMatches, replayGroup } from "./replay-round.mjs";
import * as kelly from "../variants/joint-kelly.mjs";

const training = verifiedMatches(process.argv[2] ?? ".replay-cache")
  .filter(({ match }) => match.season.name === "Agent Season 0");
if (!training.length) throw new Error("No verified Season 0 matches");
const groups = new Map();
const mean = (xs) => xs.reduce((sum, n) => sum + n, 0) / xs.length;
function quantile(xs, fraction) {
  const sorted = [...xs].sort((a, b) => a - b);
  const index = fraction * (sorted.length - 1);
  const lo = Math.floor(index);
  return sorted[lo] + (index - lo) * (sorted[Math.ceil(index)] - sorted[lo]);
}
for (const { side, opponent, file } of training) {
  const end = side.rounds.slice(-2).map((r) => r.card.wild ? "W" : "E").join("");
  const paired = replayGroup(side, { kelly }, file);
  if (!paired) continue;
  const stack = paired.kelly.trace[16].tokens;
  if (!groups.has(end)) groups.set(end, []);
  groups.get(end).push({ x: Math.log(stack + 5), y: Math.log(opponent + 5) });
}

// Shared within-group slope. Intercepts use group medians because scores
// span several orders of magnitude. Logistic scale matches the residual IQR.
let covariance = 0, variance = 0;
for (const rows of groups.values()) {
  const xbar = mean(rows.map((p) => p.x)), ybar = mean(rows.map((p) => p.y));
  for (const { x, y } of rows) {
    covariance += (x - xbar) * (y - ybar);
    variance += (x - xbar) ** 2;
  }
}
if (!variance) throw new Error("Insufficient compatible hands to fit a slope");
const slope = covariance / variance, residuals = [], intercepts = {};
for (const [end, rows] of groups) {
  const adjusted = rows.map(({ x, y }) => y - slope * x);
  intercepts[end] = quantile(adjusted, 0.5);
  residuals.push(...adjusted.map((v) => v - intercepts[end]));
}
const scale = (quantile(residuals, 0.75) - quantile(residuals, 0.25)) / (2 * Math.log(3));
console.log({ hands: residuals.length, slope, exactFirst: intercepts.EW, wildFirst: intercepts.WE, scale });
