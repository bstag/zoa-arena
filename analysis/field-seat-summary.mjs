// node analysis/field-seat-summary.mjs seat-results.json
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const rows = JSON.parse(readFileSync(process.argv[2], "utf8"));
const points = (score, target) => (1 + Math.sign(score - target)) / 2;
const matches = Object.groupBy(rows, r => r.id);
const paired = [];
for (const pair of Object.values(matches)) {
  assert.ok(pair.length <= 2);
  if (pair.length === 2) {
    const [a, b] = pair;
    assert.notEqual(a.role, b.role);
    assert.equal(a.original, b.target);
    assert.equal(a.target, b.original);
    paired.push(a, b);
  }
}

function summarize(group) {
  const n = group.length;
  const comparisons = {};
  for (const name of ["original", ...Object.keys(group[0].scores)]) {
    let wins = 0, losses = 0, changed = 0, gained = 0, lost = 0, log = 0;
    const clusters = new Map();
    for (const row of group) {
      const score = name === "original" ? row.original : row.scores[name];
      assert.ok(Number.isSafeInteger(score) && score >= 0);
      const delta = points(score, row.target) - points(row.scores.fixed, row.target);
      wins += Number(score > row.target);
      losses += Number(score < row.target);
      changed += Number(score !== row.scores.fixed);
      gained += Math.max(0, delta);
      lost += Math.max(0, -delta);
      log += Math.log((score + 1) / (row.scores.fixed + 1));
      const cluster = clusters.get(row.id) ?? { count: 0, total: 0 };
      cluster.count++;
      cluster.total += delta;
      clusters.set(row.id, cluster);
    }
    const ties = n - wins - losses;
    const lift = (gained - lost) / n;
    const variance = [...clusters.values()].reduce((sum, c) => sum + (c.total - lift * c.count) ** 2, 0);
    const margin = 196 * Math.sqrt(variance * clusters.size / (clusters.size - 1)) / n;
    comparisons[name] = { wins, losses, ties, rate: 100 * (wins + ties / 2) / n, changed,
      gained, lost, liftPP: 100 * lift, margin95PP: margin, growthPct: 100 * Math.expm1(log / n) };
  }
  return { n, matches: new Set(group.map(r => r.id)).size, profiles: group.filter(r => r.profiled).length, comparisons };
}

const groups = { all: rows, both: paired, outsideBlackstag: rows.filter(r => !r.blackstag),
  profiled: rows.filter(r => r.profiled), ...Object.groupBy(rows, r => r.role), ...Object.groupBy(rows, r => r.season) };
const reports = Object.fromEntries(Object.entries(groups).filter(([, group]) => group.length)
  .map(([name, group]) => [name, summarize(group)]));
console.log(JSON.stringify(reports, null, 2));
