import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replayRecorder } from "../agent/replay-cache.mjs";
import { syncProfileReplays } from "../analysis/sync-profile-replays.mjs";
import { profileGame } from "../analysis/profile-game.mjs";

const dir = mkdtempSync(join(tmpdir(), "zoa-runner-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const stub = join(dir, "node_modules", "socket.io-client");
mkdirSync(stub, { recursive: true });
writeFileSync(join(stub, "package.json"), JSON.stringify({ main: "./socket.mjs" }));
copyFileSync(new URL("../test-support/mock-arena.mjs", import.meta.url), join(stub, "socket.mjs"));
const agentDir = join(dir, "agent");
mkdirSync(agentDir);
for (const file of ["agent.mjs", "strategy.mjs", "replay-cache.mjs", "wagers.mjs"]) {
  copyFileSync(new URL("../agent/" + file, import.meta.url), join(agentDir, file));
}

for (const folder of ["variants", "sim"]) {
  cpSync(new URL("../" + folder, import.meta.url), join(dir, folder), { recursive: true });
}

function run(scenario, log = "") {
  if (!scenario.restart) rmSync(join(dir, ".replay-cache", "runner"), { recursive: true, force: true });
  writeFileSync(join(agentDir, "decks.jsonl"), log);
  const child = spawnSync(process.execPath, ["agent/agent.mjs", scenario.mode ?? "ladder"], {
    cwd: dir, encoding: "utf8", timeout: 5000,
    env: { ...process.env, IN2IT_API_KEY: "fixture", ZOA_URL: "https://fixture.invalid",
      ZOA_STRATEGY: scenario.strategy ?? "", ZOA_HARVEST: "1", ZOA_TEST_SCENARIO: JSON.stringify(scenario) },
  });
  assert.equal(child.status, 0, child.stderr || child.error?.message);
  const result = JSON.parse(child.stdout.split("\n").find((line) => line.startsWith("RESULT ")).slice(7));
  assert.equal(result.watchdogs, 0);
  assert.equal(result.disconnects, result.joins.length);
  return { ...result, output: child.stdout };
}

test("default startup checks Cup first and retries failed joins exactly once before suppressing completed games", () => {
  for (const [table, event] of [["cup", "lobby:joinCode"], ["ladder", "lobby:ladderMatch"]]) {
    const result = run({ table, first: "connect_error", polls: 3 });
    assert.deepEqual(result.requests.slice(0, 2), ["me", "tournaments/me/table"]);
    assert.deepEqual(result.joins, [event, event]);
    assert.deepEqual(run({ table, first: "already-dealt", polls: 2 }).joins, [event]);
  }
});

test("ladder selects the greatest expected climb using the saved opponent summaries", () => {
  writeFileSync(join(dir, "opponents.json"), JSON.stringify({
    Far: { summary: { matches: 20, theirWinRateVsUs: 95 } },
    Near: { summary: { matches: 20, theirWinRateVsUs: 25 } },
  }));
  const targets = [
    { userId: 1, rank: 1, name: "Far" },
    { userId: 2, rank: 4, name: "Unknown" },
    { userId: 3, rank: 3, name: "Near" },
  ];
  assert.equal(run({ table: "ladder", rank: 5, targets }).challenged, 3);
  rmSync(join(dir, "opponents.json"));
  assert.equal(run({ table: "ladder", rank: 5, targets: targets.reverse() }).challenged, 1);
});

test("idle harvest keeps twelve games, verifies every guard, and allows the last eligible game", () => {
  for (const fail of ["tournaments/me/table", "ladder/season", "tournaments", "me"]) {
    assert.deepEqual(run({ fail, usage: { gamesToday: 0 } }).joins, []);
  }
  assert.deepEqual(run({}).joins, []);
  assert.deepEqual(run({ usage: { usage: { games: 84 } } }).joins, []);
  const eligible = { usage: { gamesToday: 83 } };
  assert.deepEqual(run(eligible).joins, ["lobby:quickPlay"]);
  assert.deepEqual(run(eligible, "corrupt row").joins, []);
  const today = JSON.stringify({ at: new Date().toISOString() }) + "\n";
  assert.deepEqual(run(eligible, today.repeat(24)).joins, []);
  const entered = { me: { entered: true }, state: "scheduled" };
  assert.deepEqual(run({ ...eligible, events: [
    { ...entered, scheduledAt: "2100-01-01" }, { ...entered, scheduledAt: new Date().toISOString() },
  ] }).joins, []);
});

test("a stalled replay fetch leaves ladder polling and play available", () => {
  const result = run({ table: "ladder", recent: [{ id: 2001 }], stallReplay: true, polls: 6 });
  assert.deepEqual(result.joins, ["lobby:ladderMatch"]);
  assert.equal(result.requests.filter((p) => p === "ladder/matches/2001/replay").length, 1);
});

test("replay collection retries incomplete data, deduplicates polls, and reuses archived matches after restart", async (t) => {
  const cache = join(dir, "archive");
  const replay = { match: { id: 2010, status: "resolved", resolution: "score" },
    challenger: { rounds: Array(19).fill({}), score: 150 }, defender: { rounds: Array(19).fill({}), score: 125 } };
  const errors = [];
  let calls = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => ({
    ok: true, json: async () => (++calls === 1 ? { ...replay, defender: { rounds: [] } }
      : { ...replay, defender: { ...replay.defender, score: "125" } }),
  }));
  const recorder = () => replayRecorder(cache, "https://fixture.invalid", {}, (error) => errors.push(error));
  const collect = recorder();
  const matches = [{ id: 2010 }, { id: "2010" }];
  await collect(matches);
  assert.match(errors[0], /settled replay unavailable/);
  await Promise.all([collect([]), collect(matches)]);
  assert.deepEqual(JSON.parse(readFileSync(join(cache, "2010.json"), "utf8")), replay);
  await recorder()(matches);
  assert.equal(fetch.mock.callCount(), 2);
});

test("replay collection stops retrying persistent HTTP 403/404 responses after three attempts", async (t) => {
  const cache = join(dir, "archive-403");
  const errors = [];
  const fetch = t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 403 }));
  const collect = replayRecorder(cache, "https://fixture.invalid", {}, (msg) => errors.push(msg));
  for (let i = 0; i < 5; i++) await collect([{ id: 12860 }]);
  assert.equal(fetch.mock.callCount(), 3);
  assert.match(errors[2], /HTTP 403 \(giving up after 3 attempts\)/);
});

test("profile catch-up retries missing games and skips already archived replays", async t => {
  const root = join(dir, "sync");
  mkdirSync(root);
  writeFileSync(join(root, "opponents.json"), JSON.stringify({ Rival: { samples: { 41: {}, 42: {} } } }));
  const rounds = Array.from({ length: 19 }, (_, i) => ({
    round: i + 1, dealerSeat: 1, bets: [], tokens: [250, 250], deltas: {},
  }));
  const replay = { match: { id: 42, status: "resolved", resolution: "score",
    resolvedAt: "2026-12-01T00:00:00Z", winnerId: 395 },
    challenger: { userId: 395, humanSeat: 0, score: 250, rounds },
    defender: { userId: 99, name: "Rival", humanSeat: 0, score: 250, rounds } };
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    const id = Number(url.split("/").at(-2));
    requests.push(id);
    if (requests.length === 2) return { ok: false, status: 429 };
    return { ok: true, json: async () => ({ ...replay, match: { ...replay.match, id } }) };
  });
  const runSync = () => syncProfileReplays(root, { limit: 5, deadline: Infinity, delayMs: 0 });
  const first = await runSync();
  assert.equal(first.saved, 1);
  assert.match(first.failure, /429/);
  assert.equal((await runSync()).missing, 0);
  assert.equal((await runSync()).requests, 0);
  assert.deepEqual(requests, [42, 41, 41]);
});

test("profiles use each opening stack, the opponent's own seat and the match resolution time", () => {
  const rounds = Array.from({ length: 19 }, (_, i) => ({
    round: i + 1, dealerSeat: 2, bets: [], tokens: [250, 250], deltas: {},
  }));
  rounds[0] = { ...rounds[0], dealerSeat: 1, dealerBet: { amount: 100 }, tokens: [250, 450], deltas: { 1: 200 } };
  rounds[1] = { ...rounds[1], bets: [{ seat: 1, zone: "wild", amount: 200 }], deltas: { 1: -200 } };
  const replay = { match: { id: 42, status: "resolved", resolution: "score", resolvedAt: "2026-12-01T00:00:00Z", winnerId: 395 },
    challenger: { userId: 395, humanSeat: 0, score: "250", rounds },
    defender: { userId: 99, name: "Opponent", humanSeat: 1, score: "250", rounds } };
  const { sample } = profileGame(replay);
  assert.deepEqual(sample.dealerStakes, [100 / 250]);
  assert.deepEqual(sample.betStakes, [200 / 450]);
  assert.equal(sample.at, replay.match.resolvedAt);
  assert.equal(sample.score, 250);
  assert.equal(sample.won, false);
  replay.defender.score = "";
  assert.throws(() => profileGame(replay), /score mismatch/);
});


test("the runner loads Integer Dealer by default and contains custom strategy errors", () => {
  const result = run({ table: "ladder", decisions: true });
  assert.match(result.output, /integer-dealer\.mjs \(entry SHA256 [a-f0-9]{12}, default\)/);
  assert.equal(result.dealer.length, 1);
  writeFileSync(join(dir, "broken.mjs"), `
    export function dealerPick() { throw new Error("dealer failed"); }
    export function bets() { throw new Error("player failed"); }
  `);
  const broken = run({ table: "ladder", strategy: "./broken.mjs", decisions: true });
  assert.match(broken.output, /broken\.mjs .*override/);
  assert.match(broken.output, /dealer failed, using default dealer/);
  assert.match(broken.output, /player failed, skipping bets/);
  assert.equal(broken.dealer.length, 1);
  assert.deepEqual(broken.bets, []);
});

test("confirmed games survive restart, scoped by account, and connection failures stay retryable", () => {
  for (const table of ["cup", "ladder"]) {
    run({ table, first: "connect_error" });
    assert.equal(run({ table, restart: true }).joins.length, 1);
    assert.equal(run({ table, restart: true }).joins.length, 0);
    assert.equal(run({ table, restart: true, usage: { name: "other" } }).joins.length, 1);
  }
});

test("Cup checks run during a long ladder game without joining twice or running in practice", () => {
  const result = run({ table: "ladder", cupDuringGame: true });
  assert.deepEqual(result.joins, ["lobby:ladderMatch", "lobby:joinCode"]);
  assert.equal(result.requests.filter(p => p === "tournaments/me/table").length, 2);
  const practice = run({ mode: "practice", table: "cup" });
  assert.deepEqual(practice.joins, ["lobby:quickPlay"]);
  assert.deepEqual(practice.requests, ["me"]);
});

test("one historical win does not outweigh a larger expected climb against an unknown player", () => {
  const targets = [{ userId: 1, name: "Known", rank: 3 }, { userId: 2, name: "New", rank: 2 }];
  const profiles = join(dir, "opponents.json");
  const choose = n => {
    writeFileSync(profiles, JSON.stringify({ Known: { samples: Array(n).fill({ won: false }) } }));
    return run({ table: "ladder", rank: 5, targets }).challenged;
  };
  assert.equal(choose(1), 2);
  assert.equal(choose(10), 1);
  rmSync(profiles);
});
