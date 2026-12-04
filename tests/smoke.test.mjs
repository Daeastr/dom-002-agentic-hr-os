import test from 'node:test';
import assert from 'node:assert/strict';
import { getSolutionInfo } from '../src/index.mjs';

test('solution runs independently', () => {
  const info = getSolutionInfo();
  assert.equal(info.id, "dom-002-agentic-hr-os");
  assert.equal(info.independent, true);
});
