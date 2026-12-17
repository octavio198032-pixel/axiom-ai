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
