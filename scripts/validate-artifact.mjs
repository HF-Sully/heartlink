import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
for(const name of ['app.mjs','auth.mjs','game.mjs','live.mjs']){const source=await fs.readFile('dist/'+name,'utf8');assert.ok(!/vda_\d+_/.test(source),'Unexpected credential in browser asset');execFileSync(process.execPath,['--check','dist/'+name]);}
const auth=await fs.readFile('dist/auth.mjs','utf8');assert.ok(!/from ["']better-auth/.test(auth),'Auth client must be bundled');
await fs.access('.netlify/server/server.mjs').catch(()=>{});
console.log('Browser modules parse and contain no Vidu credentials');
