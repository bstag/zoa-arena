// node analysis/learn-opponents.mjs seat-results.json data/field > actions.json
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Worker, workerData, parentPort, isMainThread } from "node:worker_threads";
import { describe } from "./opponent-actions.mjs";

if (isMainThread) {
  const rows = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const ids = [...new Set(rows.map(row => row.id))];
  const jobs = Array.from({ length: 6 }, (_, i) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { dir: process.argv[3], ids: ids.filter((_, j) => j % 6 === i) },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(Error("Worker exit " + code)); });
  }));
  const games = (await Promise.all(jobs)).flat().sort((a, b) => a.at - b.at || a.id - b.id);
  console.log(JSON.stringify(games));
} else {
  const games = workerData.ids.map(id => {
    const { match, challenger, defender } = JSON.parse(readFileSync(join(workerData.dir, id + ".json"), "utf8"));
    const at = Date.parse(match.resolvedAt);
    const start = Math.min(at, ...[challenger, defender].map(s => Date.parse(s.playedAt)).filter(Number.isFinite));
    return { id, at, start, seed: match.seed, sides: [describe(challenger), describe(defender)] };
  });
  parentPort.postMessage(games);
}
