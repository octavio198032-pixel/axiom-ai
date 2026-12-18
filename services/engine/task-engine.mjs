import crypto from 'node:crypto';
import { SkillRegistry } from './skill-registry.mjs';

const TRANSITIONS = { planned:['generating','cancelled'], generating:['generated','failed'], generated:['validating','cancelled'], validating:['preflight_passed','ready','needs_changes','failed'], preflight_passed:['running'], running:['execution_passed','execution_failed'], execution_passed:[], execution_failed:['generating','cancelled'], needs_changes:['generating','cancelled'], ready:['awaiting_approval'], awaiting_approval:['approved','cancelled'], approved:['deploying'], deploying:['deployed','failed'], deployed:[], failed:['generating','cancelled'], cancelled:[] };
const engineError=(message,statusCode,code)=>Object.assign(new Error(message),{statusCode,code});
const safeSlug = value => String(value||'app').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48) || 'axiom-app';
export class TaskEngine {
  constructor({registry=new SkillRegistry(), capabilityManager=null, now=()=>new Date()}={}) { this.registry=registry; this.capabilityManager=capabilityManager; this.now=now; this.tasks=new Map(); }
  plan({orgId,userId,prompt,target='web',projectId=crypto.randomUUID()}) {
    if (!orgId || !userId) throw engineError('Contexto autenticado requerido',401,'AUTH_REQUIRED');
    if (typeof prompt !== 'string' || prompt.trim().length < 8 || prompt.length > 12000) throw engineError('La instrucción debe tener entre 8 y 12000 caracteres',422,'INVALID_PROMPT');
    if (!['web','mobile','desktop','api'].includes(target)) throw engineError('Target no admitido',422,'INVALID_TARGET');
    const resolved=this.registry.resolve({prompt,target});
    const capabilityPlan=this.capabilityManager?.analyze({prompt,target:resolved.domain}) ?? null;
    const task={id:crypto.randomUUID(),orgId,userId,projectId,prompt:prompt.trim(),target:resolved.domain,skills:resolved.skills,approvalsRequired:resolved.approvalsRequired,capabilityPlan,state:'planned',revision:1,createdAt:this.now().toISOString(),updatedAt:this.now().toISOString(),artifacts:[],verification:null,execution:null,events:[]};
    this.tasks.set(task.id,task); this.event(task,'planned',{skillCount:task.skills.length}); return structuredClone(task);
  }
  transition(taskId,next,actorId) { const t=this.tasks.get(taskId); if(!t) throw engineError('Tarea no encontrada',404,'TASK_NOT_FOUND'); if(!TRANSITIONS[t.state]?.includes(next)) throw engineError(`Transición no permitida: ${t.state} -> ${next}`,409,'INVALID_TRANSITION'); t.state=next;t.updatedAt=this.now().toISOString();this.event(t,next,{actorId});return structuredClone(t); }
  attachArtifacts(taskId,artifacts) { const t=this.tasks.get(taskId); if(!t) throw engineError('Tarea no encontrada',404,'TASK_NOT_FOUND'); if(t.state!=='generating') throw engineError('La tarea no está generando',409,'INVALID_STATE'); t.artifacts=artifacts; t.updatedAt=this.now().toISOString(); this.event(t,'artifacts_attached',{count:artifacts.length}); return structuredClone(t); }
  applyApprovedArtifacts(taskId,artifacts,{actorId,proposalId}={}) { const t=this.tasks.get(taskId); if(!t) throw engineError('Tarea no encontrada',404,'TASK_NOT_FOUND'); if(!['generated','needs_changes','execution_failed','preflight_passed'].includes(t.state)) throw engineError('La tarea no admite aplicar reparaciones en su estado actual',409,'INVALID_STATE'); t.artifacts=structuredClone(artifacts); t.verification=null; t.execution=null; t.state='generated'; t.updatedAt=this.now().toISOString(); this.event(t,'repair_applied',{actorId,proposalId,count:artifacts.length,approvalRequired:true}); return structuredClone(t); }
  attachVerification(taskId,report) { const t=this.tasks.get(taskId); if(!t) throw engineError('Tarea no encontrada',404,'TASK_NOT_FOUND'); if(t.state!=='validating') throw engineError('La tarea no está en validación',409,'INVALID_STATE'); t.verification=report; t.updatedAt=this.now().toISOString(); this.event(t,'verification_completed',{status:report.status ?? report.decision,findings:report.findings?.length ?? 0}); return structuredClone(t); }
  attachExecution(taskId,result) { const t=this.tasks.get(taskId); if(!t) throw engineError('Tarea no encontrada',404,'TASK_NOT_FOUND'); if(t.state!=='running') throw engineError('La tarea no está en ejecución',409,'INVALID_STATE'); t.execution=result; t.updatedAt=this.now().toISOString(); this.event(t,'execution_completed',{status:result.status,passed:result.passed === true}); return structuredClone(t); }
  event(t,type,metadata={}) { t.events.push({id:crypto.randomUUID(),type,at:this.now().toISOString(),metadata}); }
  get(taskId,orgId) { const t=this.tasks.get(taskId); return t&&t.orgId===orgId?structuredClone(t):null; }
  hydrate(task) { if (task?.id && task?.orgId) this.tasks.set(task.id, structuredClone(task)); return task?.id ? this.get(task.id, task.orgId) : null; }
}
export function generateWebScaffold({name,prompt}) {
  const slug=safeSlug(name || prompt.split(/\s+/).slice(0,5).join('-'));
  const safeTitle = JSON.stringify(slug.replace(/-/g,' '));
  const safePrompt = JSON.stringify(String(prompt).slice(0,300));
  const pkg={name:slug,private:true,version:'0.1.0',type:'module',scripts:{dev:'vite --host 0.0.0.0',build:'vite build',test:'vitest run'},dependencies:{react:'^18.3.1','react-dom':'^18.3.1'},devDependencies:{'@vitejs/plugin-react':'^4.3.0',vite:'^5.4.0',vitest:'^2.1.0'}};
  return [
    {path:'package.json',content:JSON.stringify(pkg,null,2)},
    {path:'index.html',content:'<!doctype html>\n<html lang="es"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>AXIOM App</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n'},
    {path:'src/main.jsx',content:`import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport './style.css';\nfunction App(){return <main><span className="eyebrow">GENERADO CON AXIOM AI</span><h1>{${safeTitle}}</h1><p>{${safePrompt}}</p><button onClick={()=>alert('Tu proyecto ya está listo para personalizar.')}>Comenzar</button></main>}\ncreateRoot(document.getElementById('root')).render(<App/>);\n`},
    {path:'src/style.css',content:'*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,sans-serif;background:#0b1220;color:#f8fafc}main{max-width:760px;margin:12vh auto;padding:48px;border:1px solid #263449;border-radius:24px;background:#111c2e}h1{font-size:clamp(2rem,6vw,4rem);text-transform:capitalize}.eyebrow{color:#60a5fa;font-size:.75rem;letter-spacing:.16em}p{color:#cbd5e1;line-height:1.7}button{background:#2563eb;color:white;border:0;border-radius:10px;padding:12px 20px;font-weight:700;cursor:pointer}\n'},
    {path:'vite.config.js',content:"import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({ plugins: [react()] });\n"},
    {path:'README.md',content:`# ${slug}\n\nProyecto inicial generado por AXIOM AI.\n\n## Instrucción original\n\n${prompt}\n\n## Ejecutar\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\nEste scaffold es un punto de partida; las integraciones, autenticación y persistencia deben implementarse y validarse antes de producción.\n`}
  ];
}
