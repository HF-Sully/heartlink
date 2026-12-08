import fs from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createMainCommand} from '../node_modules/netlify-cli/dist/commands/main.js';
import {runProgram} from '../node_modules/netlify-cli/dist/utils/run-program.js';
process.stdout.write('Ready for secret on hidden stdin\n');
process.stdin.setRawMode(true);process.stdin.resume();let secret='';
await new Promise(resolve=>process.stdin.on('data',chunk=>{for(const c of chunk.toString()){if(c==='\r'||c==='\n'){resolve();return;}if(c==='\u0003')process.exit();secret+=c;}}));
process.stdin.setRawMode(false);process.stdin.pause();
await fs.mkdir('.secrets',{recursive:true,mode:0o700});
let authSecret;try{authSecret=(await fs.readFile('.secrets/auth-secret','utf8')).trim();}catch{authSecret=randomBytes(48).toString('base64url');await fs.writeFile('.secrets/auth-secret',authSecret,{mode:0o600});}
const program=createMainCommand();
try{await runProgram(program,['node','netlify','deploy',...(process.argv.includes('--preview')?[]:['--prod']),'--no-build','--secret-env','VIDU_API_KEY='+secret,'--secret-env','BETTER_AUTH_SECRET='+authSecret,'--message','Product accounts and per-user realtime quotas']);program.onEnd();}catch(e){const message=String(e?.message||e||'Deployment failed').replaceAll(secret,'[redacted]').replaceAll(authSecret,'[redacted]');program.onEnd(new Error(message));}
secret='';
