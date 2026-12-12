// Generate a self-contained index.html for double-click play or single-file deployment.
// All JS stays in ES modules, with local paths resolved by an embedded import map.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));

const read = path => readFileSync(path,'utf8');
const data = (mime,source) => 'data:'+mime+';base64,'+Buffer.from(source).toString('base64');
const moduleUrl = source => data('text/javascript',source);
const asset = path => data(path.endsWith('.svg')?'image/svg+xml':'image/webp',readFileSync(path));
const imports = {
  three:moduleUrl(read('vendor/three.module.min.js').replaceAll('./three.core.min.js','three-core')),
  'three-core':moduleUrl(read('vendor/three.core.min.js'))
};
for (const name of readdirSync('src').filter(n=>n.endsWith('.js'))) {
  const source=read('src/'+name)
    .replace(/(['"])\.\/([\w-]+\.js)\1/g, "$1game/$2$1")
    .replace(/\.\/(?:output\/imagegen|assets\/people)\/[\w-]+\.webp/g,asset);
  imports['game/'+name]=moduleUrl(source);
}

const styles = read('style.css').replaceAll('url(./output/imagegen/summer.webp)','var(--backdrop)');
const html = read('index.html')
  .replace(/<link rel="(?:manifest|apple-touch-icon)".*>/g,'')
  .replace(/<link rel="preload".*>/,'')
  .replace(/<link rel="stylesheet".*>/,()=>'<style>:root{--backdrop:url('+asset('output/imagegen/summer.webp')+')}\n'+styles+'</style>')
  .replace('./assets/mark.svg',asset('./assets/mark.svg'))
  .replace('./output/imagegen/logo.webp',asset('./output/imagegen/logo.webp'))
  .replace(/<script type="importmap">.*<\/script>/,()=>'<script type="importmap">'+JSON.stringify({imports})+'</script>')
  .replace(/<script type="module" src="\.\/src\/main\.js"[^>]*><\/script>/,'<script type="module">import "game/main.js";</script>')
  .replace('</head>',()=>'<!-- Three.js\n'+read('vendor/LICENSE')+'-->\n</head>');
if(!html.includes('import "game/main.js"')||html.includes('src="./src/')) throw Error('Missing bundled game entry point');
mkdirSync('release',{recursive:true});
writeFileSync('release/index.html',html);
console.log('release/index.html  ' + (Buffer.byteLength(html)/1e6).toFixed(2) + ' MB');
