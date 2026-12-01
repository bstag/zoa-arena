/* Exact paired replay: re-run any strategy against a REAL match table.
   Unlike whatif.mjs (which re-simulates house seats and is only approximate),
   this keeps every recorded house bet verbatim and substitutes ONLY our seat.
   Bets in this game are simultaneous and independent, so opponents' behavior
   is unaffected by our choices — the result is an exact counterfactual.

   Usage: node analysis/whatif-exact.mjs <matchId> <strategyPath> [ours|them]
     default seat = the side we played; "them" scores the opponent's seat
   Output: actual score vs replayed score (must match when replaying the
   strategy that actually played the match — that's the calibration check). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { replayStrategy } from "./replay-round.mjs";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
try {
  for (const line of readFileSync(join(HERE, "..", ".env"), "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
} catch {}
const BASE = process.env.ZOA_URL || "https://play.zoagames.com";
const KEY = process.env.IN2IT_API_KEY;
const OUR_USER = 395; // Blackstag

const [matchId, stratPath, sideArg] = process.argv.slice(2);
if (!matchId || !stratPath) { console.error("usage: whatif-exact.mjs <matchId> <strategy> [ours|them]"); process.exit(1); }
const strat = await import(new URL(stratPath, `file://${process.cwd()}/`).href);

const r = await (await fetch(`${BASE}/api/agent/ladder/matches/${matchId}/replay`, {
  headers: { authorization: `Bearer ${KEY}` },
})).json();

const ours = r.challenger.userId === OUR_USER ? "challenger" : "defender";
const sides = { ours, them: ours === "challenger" ? "defender" : "challenger", challenger: "challenger", defender: "defender" };
const sideName = sides[sideArg ?? "ours"];
if (!sideName) throw new Error("Expected ours, them, challenger or defender");
const side = r[sideName];
const { seat: ourSeat, tokens, trace } = replayStrategy(side, strat, `match ${matchId}`);
const actual = side.score;
console.log(`match ${matchId} (${sideName}, seat ${ourSeat}) | actual ${actual} | replayed ${tokens} | ${tokens === actual ? "EXACT ✓" : "DIFFERS ✗"}`);
if (tokens !== actual) for (const t of trace) console.log(`  r${t.round}: ${t.acts} → ${t.delta} (stack ${t.tokens})`);
