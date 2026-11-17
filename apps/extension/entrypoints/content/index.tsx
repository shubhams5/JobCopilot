import { installJobCopilotContentRuntime } from '../../src/widget/mount';

export default defineContentScript({
  matches: [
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
  runAt: 'document_idle',
  main() {
    installJobCopilotContentRuntime();
  },
});
