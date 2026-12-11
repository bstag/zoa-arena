import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function writeAtomic(path, contents) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, contents, { flag: "wx" });
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

// Older archives use numbers and the public replay endpoint also sends decimal strings.
export function normalizeReplayScores(replay) {
  for (const side of [replay?.challenger, replay?.defender]) {
    if (typeof side?.score === "string" && /^\d+$/.test(side.score)) {
      const score = Number(side.score);
      if (Number.isSafeInteger(score)) side.score = score;
    }
  }
  return replay;
}

function settled(replay, id) {
  if (String(replay?.match?.id) !== String(id) || !replay.challenger || !replay.defender) return false;
  if (replay.match.status === "void") return true;
  if (replay.match.status !== "resolved") return false;
  if (replay.match.resolution?.startsWith("forfeit")) return true;
  return [replay.challenger, replay.defender].every((s) => s.rounds?.length === 19 && Number.isFinite(s.score));
}

export async function cachedReplay(dir, id, base, headers) {
  if (!/^\d+$/.test(String(id))) throw new Error("invalid replay ID");
  const path = join(dir, id + ".json");
  try {
    const replay = normalizeReplayScores(JSON.parse(await readFile(path, "utf8")));
    if (settled(replay, id)) return replay;
  } catch (e) {
    if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e;
  }
  const response = await fetch(`${base}/api/agent/ladder/matches/${id}/replay`, {
    headers, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  const replay = normalizeReplayScores(await response.json());
  if (!settled(replay, id)) throw new Error("settled replay unavailable");
  await writeAtomic(path, JSON.stringify(replay));
  return replay;
}

// A single background reader archives new matches without delaying a live
// join. Failed IDs stay pending for the next poll, even if the API's recent
// list has moved on while the agent is running. Persistent 403/404 responses
// give up after three attempts so an inaccessible replay cannot loop forever.
export function replayRecorder(dir, base, headers, log) {
  const pending = new Set();
  const saved = new Set();
  const permFailures = new Map();
  let running;
  async function drain() {
    for (const id of pending) {
      try {
        await cachedReplay(dir, id, base, headers);
        saved.add(id);
        pending.delete(id);
        permFailures.delete(id);
      } catch (e) {
        if (e.status === 403 || e.status === 404) {
          const n = (permFailures.get(id) ?? 0) + 1;
          permFailures.set(id, n);
          if (n >= 3) {
            saved.add(id);
            pending.delete(id);
            log(`replay ${id}: ${e.message} (giving up after ${n} attempts)`);
            continue;
          }
        }
        log(`replay ${id}: ${e.message}`);
      }
    }
  }
  return (recent = []) => {
    for (const match of Array.isArray(recent) ? recent : []) {
      const id = String(match?.id);
      if (/^\d+$/.test(id) && !saved.has(id)) pending.add(id);
    }
    if (pending.size && !running) running = drain().finally(() => { running = null; });
    return running;
  };
}
