import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchKeyboardCommand } from './command-dispatcher.ts';

test('assist-apply opens the panel and invokes assistApply with stub event', () => {
  let opened = false;
  let assisted = false;

  const handled = dispatchKeyboardCommand('assist-apply', {
    busy: null,
    restoringAssist: false,
    reviewMode: false,
    openPanel: () => {
      opened = true;
    },
    assistApply: (event) => {
      event.preventDefault();
      event.stopPropagation();
      assisted = true;
    },
    confirmFill: () => {
      throw new Error('confirmFill should not be called');
    },
  });

  assert.equal(handled, true);
  assert.equal(opened, true);
  assert.equal(assisted, true);
});

test('confirm-fill runs only when reviewMode is true', () => {
  let filledCount = 0;

  const skipped = dispatchKeyboardCommand('confirm-fill', {
    busy: null,
    restoringAssist: false,
    reviewMode: false,
    openPanel: () => undefined,
    assistApply: () => undefined,
    confirmFill: () => {
      filledCount += 1;
    },
  });
  assert.equal(skipped, false);
  assert.equal(filledCount, 0);

  const ran = dispatchKeyboardCommand('confirm-fill', {
    busy: null,
    restoringAssist: false,
    reviewMode: true,
    openPanel: () => undefined,
    assistApply: () => undefined,
    confirmFill: (event) => {
      event.preventDefault();
      event.stopPropagation();
      filledCount += 1;
    },
  });
  assert.equal(ran, true);
  assert.equal(filledCount, 1);
});

test('ignores commands while widget is busy or restoring', () => {
  let called = false;

  const busyResult = dispatchKeyboardCommand('assist-apply', {
    busy: 'assist',
    restoringAssist: false,
    reviewMode: true,
    openPanel: () => {
      called = true;
    },
    assistApply: () => {
      called = true;
    },
    confirmFill: () => {
      called = true;
    },
  });
  assert.equal(busyResult, false);

  const restoringResult = dispatchKeyboardCommand('confirm-fill', {
    busy: null,
    restoringAssist: true,
    reviewMode: true,
    openPanel: () => {
      called = true;
    },
    assistApply: () => {
      called = true;
    },
    confirmFill: () => {
      called = true;
    },
  });
  assert.equal(restoringResult, false);
  assert.equal(called, false);
});
