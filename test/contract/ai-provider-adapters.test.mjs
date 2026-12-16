import test from 'node:test';
import assert from 'node:assert/strict';
import { AnthropicProvider, GoogleProvider, OpenAIProvider } from '../../src/modules/ai-orchestration/index.mjs';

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
