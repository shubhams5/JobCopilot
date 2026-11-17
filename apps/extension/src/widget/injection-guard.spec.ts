import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canInjectJobCopilotHost,
  pageControlsStayInteractive,
  permissionDeniedMessage,
} from './injection-guard.ts';

test('duplicate injection is blocked when a host already exists', () => {
  assert.equal(canInjectJobCopilotHost('jobcopilot-root'), false);
  assert.equal(canInjectJobCopilotHost(null), true);
});

test('permission denial stays explicit', () => {
  assert.match(
    permissionDeniedMessage('https://jobs.acme.com/*'),
    /Permission denied/,
  );
});

test('root pointer-events none leaves page controls clickable underneath', () => {
  assert.equal(pageControlsStayInteractive('none'), true);
  assert.equal(pageControlsStayInteractive('auto'), false);
});
