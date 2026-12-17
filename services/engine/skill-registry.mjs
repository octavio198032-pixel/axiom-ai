const SKILLS = Object.freeze([
  { id: 'web-react', name: 'React + TypeScript', domains: ['web', 'dashboard', 'saas', 'commerce', 'booking'], triggers: ['web', 'website', 'dashboard', 'panel', 'tienda', 'comercio', 'reservas', 'app'], capabilities: ['ui', 'routing', 'forms'], risk: 'low' },
  { id: 'api-node', name: 'Node.js API', domains: ['api', 'saas', 'commerce', 'booking'], triggers: ['api', 'backend', 'servidor', 'usuarios', 'login', 'autenticacion', 'pagos', 'reservas', 'inventario'], capabilities: ['http-api', 'validation'], risk: 'medium' },
  { id: 'database-postgres', name: 'PostgreSQL', domains: ['saas', 'commerce', 'booking'], triggers: ['datos', 'base de datos', 'usuarios', 'inventario', 'pedidos', 'reservas', 'clientes'], capabilities: ['schema', 'migrations', 'rls'], risk: 'medium' },
  { id: 'auth-security', name: 'Autenticación y seguridad', domains: ['saas', 'commerce', 'booking', 'desktop', 'mobile'], triggers: ['login', 'registro', 'usuario', 'cuenta', 'privado', 'admin', 'seguridad'], capabilities: ['auth', 'authorization', 'secrets'], risk: 'high' },
  { id: 'payments', name: 'Integración de pagos', domains: ['commerce', 'saas', 'booking'], triggers: ['pago', 'pagos', 'checkout', 'suscripcion', 'comprar', 'payment'], capabilities: ['payment-provider-adapter'], risk: 'high', approvalRequired: true },
  { id: 'mobile-expo', name: 'Expo / React Native', domains: ['mobile'], triggers: ['android', 'ios', 'movil', 'telefono', 'app nativa'], capabilities: ['native-build', 'device-preview'], risk: 'medium' },
  { id: 'windows-desktop', name: 'Windows desktop', domains: ['desktop'], triggers: ['windows', 'desktop', 'escritorio'], capabilities: ['windows-package', 'local-agent'], risk: 'medium' },
  { id: 'qa-playwright', name: 'QA automatizado', domains: ['web', 'mobile', 'desktop', 'saas', 'commerce', 'booking'], triggers: [], capabilities: ['unit-tests', 'browser-tests', 'smoke-tests'], risk: 'low' },
  { id: 'devops-deploy', name: 'Build y despliegue', domains: ['web', 'mobile', 'desktop', 'saas', 'commerce', 'booking'], triggers: ['publicar', 'desplegar', 'deploy', 'produccion', 'nube'], capabilities: ['build', 'deployment-plan', 'health-check'], risk: 'high', approvalRequired: true },
]);

const normalize = (value = '') => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export class SkillRegistry {
  list() {
    return SKILLS.map((skill) => ({ ...skill, domains: [...skill.domains], triggers: [...skill.triggers], capabilities: [...skill.capabilities] }));
  }

  resolve({ prompt = '', target = 'web' } = {}) {
    const text = normalize(prompt);
    const domain = /\b(android|ios|movil|telefono|app nativa)\b/.test(text)
      ? 'mobile'
      : /\b(windows|desktop|escritorio)\b/.test(text)
        ? 'desktop'
        : /\b(api|backend|servidor)\b/.test(text) && !/\b(web|sitio|pagina)\b/.test(text)
          ? 'api'
          : /\b(tienda|ecommerce|comercio|checkout|inventario|pedidos)\b/.test(text)
            ? 'commerce'
            : /\b(reservas|agenda|citas)\b/.test(text)
              ? 'booking'
              : target;
    const selected = SKILLS.filter((skill) => skill.id === 'qa-playwright'
      || skill.domains.includes(domain)
      || skill.triggers.some((trigger) => trigger && text.includes(normalize(trigger))));
    return {
      domain,
      skills: selected.map(({ id, name, capabilities, risk, approvalRequired }) => ({ id, name, capabilities: [...capabilities], risk, approvalRequired: Boolean(approvalRequired), advisoryOnly: true })),
      approvalsRequired: selected.filter((skill) => skill.approvalRequired).map((skill) => skill.id),
    };
  }
}
