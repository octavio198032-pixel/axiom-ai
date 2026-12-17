import test from 'node:test';
import assert from 'node:assert/strict';
import { AnthropicProvider, GoogleProvider, OpenAIProvider, createAIOrchestrator } from '../../src/modules/ai-orchestration/index.mjs';

function fakeFetch(responsePayload, capture) {
  return async (url, init) => {
    capture.url = url;
    capture.init = init;
    return { ok: true, status: 200, json: async () => responsePayload };
  };
}

test('OpenAI adapter normaliza Chat Completions', async () => {
  const capture = {};
  const provider = new OpenAIProvider({ model: 'gpt-test', apiKey: 'test-key', fetchImpl: fakeFetch({ model: 'gpt-test', choices: [{ message: { content: 'ok' } }], usage: { total_tokens: 3 } }, capture) });
  const result = await provider.generate({ messages: [{ role: 'user', content: 'hola' }], maxTokens: 32 });
  assert.match(capture.url, /api\.openai\.com\/v1\/chat\/completions/);
  assert.equal(JSON.parse(capture.init.body).max_tokens, 32);
  assert.equal(result.text, 'ok');
});

test('Anthropic adapter separa system y messages', async () => {
  const capture = {};
  const provider = new AnthropicProvider({ model: 'claude-test', apiKey: 'test-key', fetchImpl: fakeFetch({ model: 'claude-test', content: [{ type: 'text', text: 'ok' }] }, capture) });
  const result = await provider.generate({ messages: [{ role: 'system', content: 'system' }, { role: 'user', content: 'hola' }] });
  const body = JSON.parse(capture.init.body);
  assert.match(capture.url, /api\.anthropic\.com\/v1\/messages/);
  assert.equal(body.system, 'system');
  assert.equal(body.messages[0].role, 'user');
  assert.equal(result.text, 'ok');
});

test('Gemini adapter convierte mensajes a generateContent', async () => {
  const capture = {};
  const provider = new GoogleProvider({ model: 'gemini-test', apiKey: 'test-key', fetchImpl: fakeFetch({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }, capture) });
  const result = await provider.generate({ messages: [{ role: 'user', content: 'hola' }] });
  const body = JSON.parse(capture.init.body);
  assert.match(capture.url, /generateContent\?key=test-key/);
  assert.equal(body.contents[0].parts[0].text, 'hola');
  assert.equal(result.text, 'ok');
});

test('un proveedor sin clave no realiza llamadas HTTP', async () => {
  let calls = 0;
  const provider = new OpenAIProvider({
    model: 'gpt-test',
    apiKey: '',
    fetchImpl: async () => {
      calls += 1;
      throw new Error('No debería ejecutarse');
    },
  });

  assert.equal(provider.isConfigured(), false);
  await assert.rejects(provider.generate({ messages: [{ role: 'user', content: 'hola' }] }));
  assert.equal(calls, 0);
});

test('el Gateway omite proveedores sin clave y usa el siguiente disponible', async () => {
  const unavailable = new OpenAIProvider({ model: 'gpt-unavailable', apiKey: '' });
  const configured = new AnthropicProvider({
    model: 'claude-configured',
    apiKey: 'test-key',
    fetchImpl: fakeFetch({ model: 'claude-configured', content: [{ type: 'text', text: 'respuesta automática' }] }, {}),
  });

  const orchestrator = createAIOrchestrator({
    providers: [unavailable, configured],
    catalog: [
      { provider: 'openai', model: 'gpt-unavailable', capabilities: ['code-analysis'], quality: 95, latencyClass: 'fast' },
      { provider: 'anthropic', model: 'claude-configured', capabilities: ['code-analysis'], quality: 80, latencyClass: 'medium' },
    ],
  });

  const result = await orchestrator.execute({
    files: [{ path: 'src/example.mjs', content: 'export const value = 1;' }],
    requiredCapabilities: ['code-analysis'],
  });

  assert.equal(result.provider, 'anthropic');
  assert.equal(result.text, 'respuesta automática');
  assert.equal(result.routing.fallbackUsed, false);
});
