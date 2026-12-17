export class EnvironmentSecretProvider {
  constructor(env = process.env) {
    this.env = env;
  }

  get(provider) {
    const keyName = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', google: 'GOOGLE_AI_API_KEY' }[provider];
    return keyName ? this.env[keyName] ?? null : null;
  }
}
