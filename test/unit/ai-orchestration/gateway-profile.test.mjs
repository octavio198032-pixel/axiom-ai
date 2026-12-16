import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialGatewayRoleProfile, MODEL_CATALOG } from '../../../src/modules/ai-orchestration/index.mjs';

test('el perfil inicial asigna roles activos solo a modelos configurados', () => {
  const profile = getInitialGatewayRoleProfile({ catalog: MODEL_CATALOG });
  const brain = profile.find((entry) => entry.role === 'primary_brain');
  const coder = profile.find((entry) => entry.role === 'primary_coder');
  const research = profile.find((entry) => entry.role === 'web_research');
  assert.equal(brain.available, true);
  assert.equal(coder.available, true);
  assert.equal(research.available, false);
  assert.equal(research.status, 'planned');
});

test('el perfil no activa conectores externos que todavía no tienen adaptador', () => {
  const profile = getInitialGatewayRoleProfile({ catalog: MODEL_CATALOG });
  for (const role of ['visual_analyzer', 'web_research', 'web_extraction', 'image_generation', 'routing']) {
    assert.equal(profile.find((entry) => entry.role === role).available, false);
  }
});
