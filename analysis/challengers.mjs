import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as jointKelly from "../variants/joint-kelly.mjs";

export async function challengers(paths) {
  const strategies = { "joint-kelly": jointKelly };
  for (const path of paths) {
    const name = basename(path, ".mjs");
    if (Object.hasOwn(strategies, name)) throw new Error(`Duplicate strategy: ${name}`);
    strategies[name] = await import(pathToFileURL(resolve(path)).href);
  }
  return strategies;
}
