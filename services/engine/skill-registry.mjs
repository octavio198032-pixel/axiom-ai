/** Deterministic skill catalogue. Skills are metadata + policy; never execute skill text as code. */
const SKILLS = [
  { id: 'web-react', name: 'React + TypeScript', domains: ['web','dashboard','saas','commerce','booking'], triggers: ['web','website','dashboard','panel','tienda','ecommerce','comercio','reservas','app'], capabilities: ['ui','routing','forms'], risk: 'low' },
  { id: 'api-node', name: 'Node.js API', domains: ['api','saas','commerce','booking'], triggers: ['api','backend','servidor','usuarios','login','autenticacion','pagos','reservas','inventario'], capabilities: ['http-api','validation'], risk: 'medium' },
  { id: 'database-postgres', name: 'PostgreSQL', domains: ['saas','commerce','booking'], triggers: ['datos','base de datos','usuarios','inventario','pedidos','reservas','clientes'], capabilities: ['schema','migrations','rls'], risk: 'medium' },
  { id: 'auth-security', name: 'Authentication & Security', domains: ['saas','commerce','booking','desktop','mobile'], triggers: ['login','registro','usuario','cuenta','privado','admin','administrador','seguridad'], capabilities: ['auth','authorization','secrets'], risk: 'high' },
  { id: 'payments', name: 'Payment integration', domains: ['commerce','saas','booking'], triggers: ['pago','pagos','checkout','suscripcion','comprar','payment'], capabilities: ['payment-provider-adapter'], risk: 'high', approval: true },
  { id: 'mobile-expo', name: 'Expo / React Native', domains: ['mobile'], triggers: ['android','ios','movil','móvil','telefono','teléfono','app nativa'], capabilities: ['native-build','device-preview'], risk: 'medium' },
  { id: 'windows-desktop', name: 'Windows desktop', domains: ['desktop'], triggers: ['windows','escritorio','desktop','aplicacion local','aplicación local'], capabilities: ['windows-package','local-agent'], risk: 'medium' },
  { id: 'qa-playwright', name: 'Automated QA', domains: ['web','mobile','desktop','saas','commerce','booking'], triggers: [''], capabilities: ['unit-tests','browser-tests','smoke-tests'], risk: 'low' },
  { id: 'devops-deploy', name: 'Build & deployment', domains: ['web','mobile','desktop','saas','commerce','booking'], triggers: ['publicar','desplegar','deploy','produccion','producción','nube'], capabilities: ['build','deployment-plan','health-check'], risk: 'high', approval: true },
];
const normalize = (s='') => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export class SkillRegistry {
  list() { return SKILLS.map(s => ({...s, triggers:[...s.triggers], capabilities:[...s.capabilities]})); }
  resolve({prompt='', target='web'}={}) {
    const text = normalize(prompt);
    const domain = /\b(android|ios|movil|telefono|app nativa)\b/.test(text) ? 'mobile' : /\b(windows|desktop|escritorio)\b/.test(text) ? 'desktop' : /api|backend/.test(text) && !/web|sitio|pagina|página/.test(text) ? 'api' : /tienda|ecommerce|comercio|checkout|inventario|pedidos/.test(text) ? 'commerce' : /reservas|agenda|citas/.test(text) ? 'booking' : target;
    const selected = SKILLS.filter(s => s.id === 'qa-playwright' || s.domains.includes(domain) || s.triggers.some(t => t && text.includes(normalize(t))));
    return { domain, skills: selected.map(s => ({id:s.id,name:s.name,capabilities:s.capabilities,risk:s.risk,approvalRequired:!!s.approval})), approvalsRequired: selected.filter(s=>s.approval).map(s=>s.id) };
  }
}
