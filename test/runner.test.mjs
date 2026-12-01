import { after, test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "zoa-runner-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const stub = join(dir, "node_modules", "socket.io-client");
mkdirSync(stub, { recursive: true });
writeFileSync(join(stub, "package.json"), JSON.stringify({ main: "./socket.mjs" }));
copyFileSync(new URL("../test-support/mock-arena.mjs", import.meta.url), join(stub, "socket.mjs"));
for (const file of ["agent.mjs", "strategy.mjs"]) {
  copyFileSync(new URL("../agent/" + file, import.meta.url), join(dir, file));
}

function run(scenario, log = "") {
  writeFileSync(join(dir, "decks.jsonl"), log);
  const child = spawnSync(process.execPath, ["agent.mjs"], {
    cwd: dir, encoding: "utf8", timeout: 5000,
    env: { ...process.env, IN2IT_API_KEY: "fixture", ZOA_URL: "https://fixture.invalid",
      ZOA_STRATEGY: "", ZOA_HARVEST: "1", ZOA_TEST_SCENARIO: JSON.stringify(scenario) },
  });
  assert.equal(child.status, 0, child.stderr || child.error?.message);
  const result = JSON.parse(child.stdout.split("\n").find((line) => line.startsWith("RESULT ")).slice(7));
  assert.equal(result.watchdogs, 0);
  assert.equal(result.disconnects, result.joins.length);
  return result;
}

test("default startup checks Cup first and retries failed joins exactly once before suppressing completed games", () => {
  for (const [table, event] of [["cup", "lobby:joinCode"], ["ladder", "lobby:ladderMatch"]]) {
    const result = run({ table, first: "connect_error", polls: 3 });
    assert.deepEqual(result.requests.slice(0, 2), ["me", "tournaments/me/table"]);
    assert.deepEqual(result.joins, [event, event]);
    assert.deepEqual(run({ table, first: "already-dealt", polls: 2 }).joins, [event]);
  }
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
