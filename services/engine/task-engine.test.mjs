import test from 'node:test';
import assert from 'node:assert/strict';
import { SkillRegistry } from './skill-registry.mjs';
import { TaskEngine, generateWebScaffold } from './task-engine.mjs';
import { SandboxAdapter } from './sandbox-adapter.mjs';

test('detecta habilidades web, datos, autenticación, pagos, QA y despliegue',()=>{
 const r=new SkillRegistry().resolve({prompt:'Crea una tienda ecommerce con usuarios, login, inventario, pagos y publicar',target:'web'});
 const ids=r.skills.map(s=>s.id); for(const id of ['web-react','api-node','database-postgres','auth-security','payments','qa-playwright','devops-deploy']) assert.ok(ids.includes(id),id);
 assert.ok(r.approvalsRequired.includes('payments')); assert.ok(r.approvalsRequired.includes('devops-deploy'));
});
test('máquina de estados rechaza saltos no permitidos',()=>{
 const e=new TaskEngine(); const t=e.plan({orgId:'o1',userId:'u1',prompt:'Crear panel de ventas'});
 assert.throws(()=>e.transition(t.id,'deployed','u1'),/Transición no permitida/);
 assert.equal(e.transition(t.id,'generating','u1').state,'generating');
});
test('scaffold genera archivos seguros y ruta relativa',()=>{
 const files=generateWebScaffold({name:'Mi Tienda',prompt:'Crear una tienda'});
 assert.ok(files.some(f=>f.path==='package.json')); assert.ok(files.every(f=>!f.path.startsWith('/')&&!f.path.includes('..')));
});
test('sandbox no ejecuta código por defecto',async()=>{
 const s=new SandboxAdapter(); const out=await s.createWorkspace({taskId:'t1',artifacts:[{path:'x',content:'x'}]});
 assert.equal(out.executionStarted,false); assert.equal(s.status().executionEnabled,false);
});
