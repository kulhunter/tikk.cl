import {mkdir,readFile,writeFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {advance,createWorld} from "../src/index.js";
import {initializeNPCIdentity} from "../src/npc-cognition.js";

const statePath=resolve("world-server/state/world.json");
const now=Date.now();
await mkdir(dirname(statePath),{recursive:true});
let state;
try {
  state=JSON.parse(await readFile(statePath,"utf8"));
} catch {
  state=createWorld(now);
  console.log("Initialized the persistent Tikk world.");
}
for(const npc of state.npcs||[])initializeNPCIdentity(npc);
const before=state.stats?.simulatedMinutes||0;
advance(state,now);
const elapsed=(state.stats?.simulatedMinutes||0)-before;
state.stats=state.stats||{};
state.stats.githubRuns=(state.stats.githubRuns||0)+1;
state.stats.githubSimulatedMinutes=(state.stats.githubSimulatedMinutes||0)+elapsed;
state.stats.lastGithubTickAt=now;
state.stats.persistence="github-actions-scheduled";
await writeFile(statePath,JSON.stringify(state,null,2)+"\n","utf8");
console.log(JSON.stringify({
  day:state.day,
  minute:state.minute,
  residents:state.npcs?.length||0,
  simulatedMinutes:elapsed,
  totalSimulatedMinutes:state.stats.simulatedMinutes,
  githubRuns:state.stats.githubRuns,
  lastGithubTickAt:new Date(now).toISOString()
},null,2));
