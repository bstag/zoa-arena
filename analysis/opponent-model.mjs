import { openingProfile } from "./shadow-policies.mjs";
import { dealers, players, phase } from "./opponent-actions.mjs";

const day = 86400000;
const groups = ["dealer", "early", "middle", "finish"];
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const loss = (sample, group, name) => sample.errors[group].loss[name] / sample.errors[group].count;

function best(samples, group, adaptive) {
  const names = Object.keys(group === "dealer" ? dealers : players);
  const weights = samples.map((s, i) => adaptive
    ? 2 ** (-(samples.length - 1 - i) / 8 - (samples.at(-1).at - s.at) / (7 * day)) : 1);
  const score = name => mean(samples.map((s, i) => loss(s, group, name) * weights[i])) / mean(weights);
  return names.map(name => ({ name, error: score(name) })).sort((a, b) => a.error - b.error)[0];
}

function component(history, group, adaptive) {
  const samples = history.filter(s => s.errors[group]);
  if (samples.length < 3) return { name: "integer", status: "sparse" };
  const fit = best(samples, group, adaptive);
  if (!adaptive || samples.length < 8) return { ...fit, status: "fitted" };
  const recent = samples.slice(-3);
  const old = best(samples.slice(-11, -3), group, false);
  const current = best(recent, group, false);
  const differences = recent.map(s => loss(s, group, old.name) - loss(s, group, current.name));
  // Demand repeated evidence on different deals before overriding the fit.
  if (mean(differences) > 0.015 && differences.every(d => d > 0)) {
    return { ...current, status: "switch", from: old.name };
  }
  if (recent.every(s => loss(s, group, old.name) > old.error + 0.1)) {
    return { ...fit, status: "uncertain" };
  }
  return { ...fit, status: "fitted" };
}

export function buildProfile(samples, start, seed, mode = "adaptive") {
  const cutoff = start - day;
  const adaptive = mode === "adaptive";
  const history = samples.filter(s => s.at < cutoff && s.seed !== seed)
    .sort((a, b) => a.at - b.at || a.matchId - b.matchId);
  const stale = adaptive && history.length > 0 && cutoff - history.at(-1).at > 14 * day;
  const usable = stale ? [] : history;
  let opening = openingProfile(usable, cutoff, seed);
  let openingStatus = opening ? "fitted" : "sparse";
  if (adaptive && usable.length >= 3) {
    const last = usable.at(-1);
    const recent = usable.slice(-3);
    if (recent.every(s => s.zone === last.zone && s.amount === last.amount)) {
      if (opening?.zone !== last.zone || opening?.amount !== last.amount) openingStatus = "switch";
      opening = { zone: last.zone, amount: last.amount };
    } else if (opening && recent.slice(-2).every(s => s.zone !== opening.zone)) {
      opening = null;
      openingStatus = "uncertain";
    }
  }
  const parts = Object.fromEntries(groups.map(group => [group,
    mode === "baseline" ? { name: "integer", status: "default" } : component(usable, group, adaptive)]));
  return { opening, openingStatus, stale, parts, count: history.length };
}

export function reconstruct(profile) {
  const { opening, parts } = profile;
  return {
    dealerPick(g) {
      if (g.round === 1 && opening) return opening;
      return dealers[parts.dealer.name].dealerPick(g);
    },
    bets(g) {
      return players[parts[phase(g.round)].name].bets(g);
    },
  };
}
