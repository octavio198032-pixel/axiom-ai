import test from 'node:test';
import assert from 'node:assert/strict';
import { PreviewRenderer } from './preview-renderer.mjs';

test('preview genera HTML estático y escapa contenido no confiable', () => {
  const result = new PreviewRenderer().render({ taskId: 't1', artifacts: [
    { path: 'package.json', content: JSON.stringify({ name: 'demo-app' }) },
    { path: 'src/main.jsx', content: 'function App(){return <main><h1>{"<script>alert(1)</script>"}</h1><p>{"hola & adios"}</p></main>}' },
    { path: 'src/style.css', content: 'body{color:red}' },
  ] });
  assert.equal(result.mode, 'static-safe-preview');
  assert.equal(result.interactive, false);
  assert.match(result.html, /&lt;script&gt;/);
  assert.doesNotMatch(result.html, /<script>alert/);
  assert.match(result.html, /connect-src 'none'/);
});
