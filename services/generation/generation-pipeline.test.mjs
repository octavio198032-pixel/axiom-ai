import test from 'node:test';
import assert from 'node:assert/strict';
import { GenerationPipeline } from './generation-pipeline.mjs';
const route={configured:true,model:'test-model'};
function pipeline(content) { return new GenerationPipeline({modelRouter:{route:()=>route},gateway:{complete:async()=>({content,model:'test-model',usage:{total_tokens:10}})}}); }
test('acepta salida JSON con manifiesto permitido y hashes',async()=>{
 const p=pipeline(JSON.stringify({summary:'app',files:[{path:'package.json',content:'{"scripts":{"build":"vite build"}}'},{path:'index.html',content:'<div id="root"></div>'}],acceptanceCriteria:['build']}));
 const out=await p.generate({task:{prompt:'crear una web',target:'web'},workPlan:{sequence:[]}});
 assert.equal(out.files.length,2); assert.match(out.files[0].sha256,/^[a-f0-9]{64}$/); assert.equal(out.executionClaimed,false);
});
test('rechaza path traversal y secretos',async()=>{
 const p=pipeline(JSON.stringify({files:[{path:'package.json',content:'{"scripts":{"build":"x"}}'},{path:'../.env',content:'x'}]}));
 await assert.rejects(()=>p.generate({task:{prompt:'crear app'},workPlan:{sequence:[]}}),/Ruta o archivo no permitido/);
});
test('rechaza archivo duplicado',async()=>{
 const p=pipeline(JSON.stringify({files:[{path:'package.json',content:'{"scripts":{"build":"x"}}'},{path:'package.json',content:'{}'}]}));
 await assert.rejects(()=>p.generate({task:{prompt:'crear app'},workPlan:{sequence:[]}}),/duplicado/);
});
test('reparación solo propone parches para archivos existentes en src',async()=>{
 const p=pipeline(JSON.stringify({summary:'fix',patches:[{path:'src/App.jsx',content:'export default function App(){}',reason:'syntax'}]}));
 const out=await p.proposeRepair({task:{prompt:'arregla'},findings:[],artifacts:[{path:'src/App.jsx',content:'bad'}]});
 assert.equal(out.applied,false); assert.equal(out.requiresHumanApproval,true);
});
test('acepta vite.config.js seguro y lo rechaza si contiene shell/red/fs', async () => {
  const files = (cfg) => JSON.stringify({ files: [{ path: 'package.json', content: '{"scripts":{"build":"vite build"}}' }, { path: 'index.html', content: '<div id="root"></div>' }, { path: 'vite.config.js', content: cfg }] });
  const ok = await pipeline(files("import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react'; export default defineConfig({ plugins: [react()] });")).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } });
  assert.ok(ok.files.some((f) => f.path === 'vite.config.js'));
  await assert.rejects(() => pipeline(files("import { execSync } from 'node:child_process'; execSync('id');")).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /vite\.config con contenido no permitido/);
  await assert.rejects(() => pipeline(files("import fs from 'fs'; fs.writeFileSync('/etc/x', process.env.X);")).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /vite\.config con contenido no permitido/);
});
test('descarta con aviso rutas inocuas no permitidas y rechaza traversal/secretos', async () => {
  const p = pipeline(JSON.stringify({ files: [{ path: 'package.json', content: '{"scripts":{"build":"x"}}' }, { path: 'index.html', content: 'x' }, { path: 'public/logo.svg', content: '<svg/>' }, { path: 'playwright.config.ts', content: 'export default {}' }] }));
  const out = await p.generate({ task: { prompt: 'crear app' }, workPlan: { sequence: [] } });
  assert.deepEqual(out.files.map((f) => f.path), ['package.json', 'index.html']);
  assert.deepEqual(out.droppedPaths.sort(), ['playwright.config.ts', 'public/logo.svg']);
  assert.match(out.warnings[0], /descartaron 2 archivo/);
  for (const bad of ['../.env', '/etc/passwd', 'src/../x.ts', 'src/.env', 'secrets/key.js']) {
    await assert.rejects(() => pipeline(JSON.stringify({ files: [{ path: 'package.json', content: '{"scripts":{"build":"x"}}' }, { path: 'index.html', content: 'x' }, { path: bad, content: 'x' }] })).generate({ task: { prompt: 'crear app' }, workPlan: { sequence: [] } }), /no permitido/, bad);
  }
});
test('acepta tsconfig.json seguro y rechaza extends de paquete o plugins', async () => {
  const files = (ts) => JSON.stringify({ files: [{ path: 'package.json', content: '{"scripts":{"build":"vite build"}}' }, { path: 'index.html', content: 'x' }, { path: 'tsconfig.json', content: ts }] });
  const ok = await pipeline(files('{"compilerOptions":{"jsx":"react-jsx","strict":true},"include":["src"]}')).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } });
  assert.ok(ok.files.some((f) => f.path === 'tsconfig.json'));
  await assert.rejects(() => pipeline(files('{"extends":"some-npm-pkg/tsconfig"}')).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /extends/);
  await assert.rejects(() => pipeline(files('{"compilerOptions":{"plugins":[{"name":"x"}]}}')).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /plugins/);
  await assert.rejects(() => pipeline(files('{bad')).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /JSON/);
});

test('scripts de package.json: permite && pero bloquea ;, |, &, $ y backticks', async () => {
  const mk = (build) => JSON.stringify({ files: [{ path: 'package.json', content: JSON.stringify({ scripts: { build } }) }, { path: 'index.html', content: 'x' }] });
  const ok = await pipeline(mk('tsc -b && vite build')).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } });
  assert.ok(ok.files.length >= 2);
  const prefix = 'vite build';
  for (const bad of [`${prefix}; whoami`, `${prefix} | sh`, `${prefix} & curl x`, `${prefix} $(whoami)`, `${prefix} \`id\``, `${prefix} > out.txt`]) {
    await assert.rejects(() => pipeline(mk(bad)).generate({ task: { prompt: 'crear una web' }, workPlan: { sequence: [] } }), /Script inseguro/, bad);
  }
});
