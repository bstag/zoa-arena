// Installed as socket.io-client only in the runner test's temporary directory.
import { EventEmitter } from "node:events";
import { writeSync } from "node:fs";

const scenario = JSON.parse(process.env.ZOA_TEST_SCENARIO);
const joins = [];
const requests = [];
const watchdogs = new Set();
let disconnects = 0;
let polls = 0;
let challenged;
let pollCup, finishLadder;
const dealer = [], bets = [];
globalThis.setInterval = (callback, delay) => {
  if (delay !== 30_000) throw new Error("Unexpected poll interval");
  pollCup = callback;
  return { unref() {} };
};
const setTimer = globalThis.setTimeout;
const clearTimer = globalThis.clearTimeout;
globalThis.clearTimeout = (timer) => {
  watchdogs.delete(timer);
  clearTimer(timer);
};
globalThis.setTimeout = (callback, delay) => {
  if (delay === 45 * 60_000) {
    const timer = setTimer(callback, delay);
    watchdogs.add(timer);
    return timer;
  }
  if (delay >= 30_000 && ++polls >= (scenario.polls ?? 1)) {
    writeSync(1, "RESULT " + JSON.stringify({ joins, requests, challenged, dealer, bets, disconnects, watchdogs: watchdogs.size }) + "\n");
    process.exit(0);
  }
  return setTimer(callback, 0);
};

globalThis.fetch = async (url, options) => {
  const path = new URL(url).pathname.replace("/api/agent/", "");
  if (!options.signal) throw new Error("Missing HTTP deadline");
  requests.push(path);
  const live = scenario.table === "ladder";
  if (path === "ladder/challenge") {
    challenged = JSON.parse(options.body).defenderId;
    return { ok: true, status: 200, json: async () => ({ id: 43 }) };
  }
  const responses = {
    me: { name: "fixture", ...scenario.usage },
    "tournaments/me/table": { table: scenario.table === "cup" || finishLadder ? { ready: true, joinCode: "abc", label: "Cup" } : null },
    tournaments: { tournaments: scenario.events ?? [] },
    "ladder/season": { season: { state: live ? "live" : "paused" }, me: { onLadder: true, busy: !scenario.targets, rank: scenario.rank, targets: scenario.targets } },
    "ladder/matches": { toPlay: [42], recent: scenario.recent ?? [] },
  };
  if (scenario.stallReplay && path.endsWith("/replay")) return new Promise(() => {});
  if (!(path in responses)) throw new Error("Unexpected request " + path);
  const failed = path === scenario.fail && (path !== "me" || requests.length > 1);
  return { ok: !failed, status: failed ? 503 : 200, json: async () => responses[path] };
};

export default function io() {
  const socket = new EventEmitter();
  socket.on("game:dealerBet", pick => dealer.push(pick));
  socket.on("game:bet", bet => bets.push(bet));
  socket.disconnect = () => { disconnects++; };
  for (const event of ["lobby:joinCode", "lobby:ladderMatch", "lobby:quickPlay"]) {
    socket.on(event, () => {
      joins.push(event);
      if (joins.length === 1 && scenario.first === "connect_error") {
        socket.emit("connect_error", new Error("fixture connection dropped"));
      } else if (scenario.first === "already-dealt" || event === "lobby:quickPlay") {
        socket.emit("game:error", { code: event === "lobby:quickPlay" ? "maintenance" : "already-dealt" });
      } else {
        const state = { id: "fixture", you: 0, players: [{ seat: 0, tokens: 250 }], round: 1, history: [], deckLeft: 19 };
        const finish = () => socket.emit("game:state", { ...state, phase: "gameover" });
        if (scenario.decisions) {
          socket.emit("game:state", { ...state, phase: "dealerBet", dealerSeat: 0 });
          socket.emit("game:state", { ...state, phase: "betting", dealerSeat: 1, dealerBet: { zone: "wild", amount: 5 } });
        }
        if (scenario.cupDuringGame && event === "lobby:ladderMatch") {
          finishLadder = finish;
          pollCup();
          pollCup();
        } else {
          finish();
          finishLadder?.();
        }
      }
    });
  }
  queueMicrotask(() => socket.emit("connect"));
  return socket;
}
