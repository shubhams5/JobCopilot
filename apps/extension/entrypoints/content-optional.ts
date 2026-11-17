import { installJobCopilotContentRuntime } from '../src/widget/mount';

/**
 * Registered at runtime after the user grants optional host access
 * for a generic company career / apply portal.
 */
export default defineContentScript({
  matches: ['https://*/*', 'http://*/*'],
  excludeMatches: [
    '*://www.linkedin.com/*',
    '*://*.linkedin.com/*',
    '*://www.naukri.com/*',
    '*://*.naukri.com/*',
    '*://www.indeed.com/*',
    '*://*.indeed.com/*',
    '*://boards.greenhouse.io/*',
    '*://*.greenhouse.io/*',
    '*://jobs.lever.co/*',
    '*://*.lever.co/*',
    '*://*.myworkdayjobs.com/*',
    '*://jobs.ashbyhq.com/*',
    '*://*.ashbyhq.com/*',
  ],
  registration: 'runtime',
  runAt: 'document_idle',
  main() {
    installJobCopilotContentRuntime();
  },
});
