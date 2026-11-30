// Reachability bot: a dumb runner (hold right, jump at walls, ledges and baddies) must reach the exit of every
// side-scrolling door (Chapters 1–3), with baddies unable to hurt it (pits still count). On a Chapter 3 door the exit is
// locked, so the runner also has to pick up the key on its way (it jumps when the key is just ahead and above).
// Then the bosses: the Landlord, his return, and the Big Boiler each go down to stomps and the exit opens. Usage: node e2e/bot.mjs
import { launch, pageUrl } from "./pw.mjs";
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
await page.goto(pageUrl("?test"));
await page.waitForFunction(() => window.__sh);
let failed = false;

for (const li of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
  const r = await page.evaluate(li => {
    const S = window.__sh; S.god = true; S.start(li, 1);
    const T = 30, p = S.players[0];
    let falls = 0, lastSt = "play", jumpHeld = false, t = 0, maxX = 0;
    const solid = (tx, ty) => ["#", "S", "B", "?", "L", "u"].includes(S.G.grid[ty]?.[tx] ?? "#");
    const floor = (tx, ty) => solid(tx, ty) || S.G.grid[ty]?.[tx] === "=";
    while (!S.G.finished && t < 300) {
      const fx = Math.floor((p.x + p.w / 2) / T), fy = Math.floor((p.y + p.h - 1) / T);
      const wallAhead = solid(fx + 1, fy) || solid(fx + 1, fy - 1);
      let pit = true; for (let y = fy + 1; y < 18; y++) if (floor(fx + 1, y)) { pit = false; break; }
      const key = S.G.items.find(it => it.t === "key");
      const keyAbove = key && !S.G.hasKey && key.x + key.w > p.x + 10 && key.x - (p.x + p.w) < 45 && key.y + key.h < p.y;
      const want = p.ground && (wallAhead || pit || keyAbove);
      let j;
      if (want) j = !jumpHeld; else j = jumpHeld && p.vy < 0;
      S.FAKE[0] = { r: true, j };
      jumpHeld = j;
      S.sim(1 / 60); t += 1 / 60;
      if (p.st !== "play" && lastSt === "play") falls++;
      if (p.st === "hidden") S.FAKE[0] = { j: true };
      lastSt = p.st; maxX = Math.max(maxX, p.x);
    }
    S.FAKE[0] = {};
    return { done: S.G.finished, t: Math.round(t), falls, maxTile: Math.floor(maxX / T), w: S.G.w, key: S.G.def.key ? S.G.hasKey : null };
  }, li);
  const ok = r.done && r.key !== false;
  if (!ok) failed = true;
  console.log(`${ok ? "ok  " : "FAIL"} door ${li + 1}: finished=${r.done} in ${r.t}s sim, pit falls ${r.falls}, furthest tile ${r.maxTile}/${r.w}${r.key === null ? "" : `, key ${r.key ? "picked up" : "MISSED"}`}`);
}

// the two Landlord fights: the Attic, and the Return of the Landlord (which also slams and stuns)
for (const li of [3, 7]) {
const boss = await page.evaluate(li => {
  const S = window.__sh; S.god = true; S.start(li, 2);
  S.sim(4);
  let hits = 0, guard = 0, slams = 0;
  while (S.G.boss.st !== "dead" && guard++ < 200) {
    // wait for a swoop (or a slam stun), then drop a player onto the hat
    let w = 0; while (S.G.boss.st !== "sweep" && S.G.boss.st !== "stun" && w++ < 1200) S.sim(1 / 60);
    if (S.G.boss.st === "stun") slams++;
    const B = S.G.boss, p = S.players[0];
    p.x = B.x + B.w / 2 - 10; p.y = B.y - 40; p.vy = 300; p.st = "play";
    const hp = B.hp; S.sim(0.2);
    if (B.hp < hp) hits++;
    S.sim(1.6);
  }
  const doorOpen = S.G.doorOpen;
  const p = S.players[0]; p.x = 15 * 30 + 10; p.y = 16 * 30 - 28; p.vy = 0; S.sim(0.1);
  return { dead: S.G.boss.st === "dead", hits, slams, doorOpen, done: S.G.finished, ret: S.G.boss.ret };
}, li);
const good = boss.dead && boss.done && (!boss.ret || boss.slams > 0);
console.log(`${good ? "ok  " : "FAIL"} door ${li + 1}: ${boss.ret ? "return of the landlord" : "landlord"} beaten=${boss.dead} with ${boss.hits} stomps (${boss.slams} after a slam), exit open=${boss.doorOpen}, finished=${boss.done}`);
if (!good) failed = true;
}
// a locked exit: standing in it without the key does nothing
const lock = await page.evaluate(() => {
  const S = window.__sh; S.god = true; S.start(8, 1);
  const p = S.players[0], dx = 184 * 30 + 15;
  S.G.cam = dx - 500; p.x = dx; p.y = 16 * 30 - 28; p.vy = 0; S.sim(0.5);
  const lockedOut = !S.G.finished && S.G.lockMsg > 0;
  const k = S.G.items.find(it => it.t === "key"); p.x = k.x; p.y = k.y; S.G.cam = Math.max(0, k.x - 400); S.sim(0.1);
  const got = S.G.hasKey;
  S.G.cam = dx - 500; p.x = dx; p.y = 16 * 30 - 28; p.vy = 0; S.sim(0.3);
  return { lockedOut, got, done: S.G.finished };
});
const lockOk = lock.lockedOut && lock.got && lock.done;
console.log(`${lockOk ? "ok  " : "FAIL"} door 9 lock: locked without the key=${lock.lockedOut}, key picked up=${lock.got}, then finished=${lock.done}`);
if (!lockOk) failed = true;

// the Big Boiler: only a stomp into the open lid hurts it
const boiler = await page.evaluate(() => {
  const S = window.__sh; S.god = true; S.start(11, 2);
  S.sim(4);
  let hits = 0, guard = 0, closedBounces = 0, hops = 0;
  // a stomp on the closed lid just bounces
  { const B = S.G.boss, p = S.players[1]; p.x = B.x + B.w / 2 - 10; p.y = B.y - 40; p.vy = 300; p.st = "play"; const hp = B.hp; S.sim(0.2); if (B.hp === hp && p.vy < 0) closedBounces++; }
  while (S.G.boss.st !== "dead" && guard++ < 200) {
    let w = 0; while (S.G.boss.st !== "open" && w++ < 1800) S.sim(1 / 60);
    const B = S.G.boss, p = S.players[0];
    p.x = B.x + B.w / 2 - 10; p.y = B.y - 40; p.vy = 300; p.st = "play";
    const hp = B.hp; S.sim(0.2);
    if (B.hp < hp) hits++;
    S.sim(0.5);
  }
  hops = S.G.boss.hops;
  const p = S.players[0]; p.x = 15 * 30 + 10; p.y = 16 * 30 - 28; p.vy = 0; S.sim(0.1);
  return { dead: S.G.boss.st === "dead", hits, hops, closedBounces, done: S.G.finished };
});
const bOk = boiler.dead && boiler.done && boiler.closedBounces === 1 && boiler.hits === 5;
console.log(`${bOk ? "ok  " : "FAIL"} door 12: big boiler beaten=${boiler.dead} with ${boiler.hits} stomps after ${boiler.hops} hops, closed-lid stomp bounced=${boiler.closedBounces === 1}, finished=${boiler.done}`);
if (!bOk) failed = true;

if (errors.length) { console.log("page errors:\n" + errors.join("\n")); failed = true; }
await browser.close();
process.exit(failed ? 1 : 0);

