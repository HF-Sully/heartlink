import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
const files = {};
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.jpg':'image/jpeg'};
await fs.rm('dist', {recursive:true,force:true});
await fs.mkdir('dist/assets', {recursive:true});
for (const dir of ['frontend','assets']) {
  for (const filename of await fs.readdir(dir)) {
    const type = mime[path.extname(filename)];
    if (!type) continue;
    const bytes = await fs.readFile(path.join(dir,filename));
    const target = dir === 'assets' ? 'assets/'+filename : filename;
    await fs.writeFile('dist/'+target, bytes);
    if (dir === 'assets' && filename.endsWith('.jpg')) files['/assets/'+filename] = {type,body:bytes.toString('base64')};
  }
}
await build({entryPoints:['frontend/auth.mjs'],outfile:'dist/auth.mjs',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true});
await fs.writeFile('worker/embedded.mjs', 'export const files='+JSON.stringify(files)+';\n');
console.log('Built frontend and server avatar assets');
