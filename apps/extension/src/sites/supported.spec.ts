import assert from 'node:assert/strict';
import test from 'node:test';
import {
  builtinDomainKeyForHost,
  isBuiltinSupportedHost,
  isCareerishPath,
  originPatternForUrl,
  siteNeedsOptionalPermission,
} from './supported.ts';

test('builtin hosts map correctly', () => {
  assert.equal(builtinDomainKeyForHost('www.linkedin.com'), 'linkedin.com');
  assert.equal(builtinDomainKeyForHost('company.myworkdayjobs.com'), 'myworkdayjobs.com');
  assert.equal(isBuiltinSupportedHost('news.ycombinator.com'), false);
});

test('generic career portals need optional permission', () => {
  assert.equal(siteNeedsOptionalPermission('company-careers', 'acme.com'), true);
  assert.equal(siteNeedsOptionalPermission('linkedin', 'linkedin.com'), false);
  assert.equal(isCareerishPath('/careers/backend-engineer'), true);
  assert.equal(originPatternForUrl('https://jobs.acme.com/apply'), 'https://jobs.acme.com/*');
});
