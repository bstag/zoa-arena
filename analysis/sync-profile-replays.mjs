import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { writeAtomic } from "../agent/replay-cache.mjs";
import { profileGame } from "./profile-game.mjs";

// Prioritize known Blackstag games even when the sequential harvest is behind.
// Out-of-order downloads must never advance the sequential cursor.
export async function syncProfileReplays(root, { limit, deadline, delayMs }) {
  const profiles = join(root, "opponents.json");
  if (!existsSync(profiles)) return { saved: 0, requests: 0, missing: 0 };
  const data = JSON.parse(readFileSync(profiles, "utf8"));
  const ids = new Set();
  for (const profile of Object.values(data.opponents ?? data)) {
    for (const id of Object.keys(profile.samples ?? {})) {
      if (/^\d+$/.test(id)) ids.add(id);
    }
  }
  const pathFor = id => join(root, "data", "field", id + ".json");
  const missing = [...ids].filter(id => !existsSync(pathFor(id))).sort((a, b) => b - a);
  let saved = 0, requests = 0;
  let failure;
  for (const id of missing) {
    if (requests >= limit || Date.now() >= deadline) break;
    requests++;
    let response;
    try {
      response = await fetch(`https://play.zoagames.com/api/ladder/matches/${id}/replay`, {
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      failure = `Match ${id}: ${error.cause?.message ?? error.message}`;
      break;
    }
    if (response.ok) {
      let replay;
      try {
        replay = await response.json();
        if (String(replay.match?.id) !== id || !profileGame(replay)) {
          throw new Error("Expected a complete Blackstag game");
        }
      } catch (error) {
        console.warn(`Skipping replay ${id}: ${error.message}`);
        await delay(delayMs);
        continue;
      }
      await writeAtomic(pathFor(id), JSON.stringify(replay));
      saved++;
    } else if (response.status !== 404 && response.status !== 403) {
      failure = `Match ${id}: HTTP ${response.status}`;
      break;
    }
    await delay(delayMs);
  }
  return { saved, requests, missing: missing.length - saved, failure };
}
