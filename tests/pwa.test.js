import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { precache } from '../tools/offline.js';

const root = new URL('../',import.meta.url);
const read = file => readFileSync(new URL(file,root),'utf8');
const manifest = JSON.parse(read('manifest.webmanifest'));
const site = new URL('https://example.org/Hillbilly-FPS/');
const cache = read('precache.js');

test('offline version fingerprint covers the deployed game and is current',()=>{
  assert.equal(cache,precache(),'Run npm run offline after changing runtime files');
  const {files} = JSON.parse(cache.slice(cache.indexOf('{'),cache.lastIndexOf('}')+1));
  for(const file of ['index.html','manifest.webmanifest','src/main.js','src/install.js',
    'assets/people/faces.webp','assets/people/textile.webp','assets/app-180.png']){
    assert.ok(files.includes(file),file);
  }
  assert.equal(new Set(files).size,files.length);
  for(const file of files) assert.ok(new URL(file,site).href.startsWith(site.href),file);
});

test('app installs in a Pages project directory with correctly sized PNG icons',()=>{
  for(const k of ['id','scope','start_url']){
    assert.equal(new URL(manifest[k],site).href,site.href);
  }
  assert.equal(manifest.display,'standalone');
  assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
  for(const size of ['192x192','512x512']) {
    assert.ok(manifest.icons.some(i=>i.sizes===size && i.purpose==='any'));
  }
  for(const {src,sizes} of [...manifest.icons,{src:'assets/app-180.png',sizes:'180x180'}]){
    const bytes=readFileSync(new URL(src,root));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    assert.equal(bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20),sizes,src);
  }
});
