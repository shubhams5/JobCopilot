import ReactDOM from 'react-dom/client';
import { extractJobPageMeta, shouldInjectWidget } from '../../src/sites/detect';
import { JobCopilotWidget } from '../../src/widget/JobCopilotWidget';
import '../../src/widget/widget.css';

export default defineContentScript({
  matches: [
    '*://www.linkedin.com/*',
    '*://www.naukri.com/*',
    '*://*.naukri.com/*',
    '*://www.indeed.com/*',
    '*://*.indeed.com/*',
    '*://boards.greenhouse.io/*',
    '*://jobs.lever.co/*',
    '*://*.myworkdayjobs.com/*',
    '*://jobs.ashbyhq.com/*',
    '*://*/*',
  ],
  runAt: 'document_idle',
  main() {
    const mount = () => {
      if (document.getElementById('jobcopilot-root')) {
        return;
      }
      if (!shouldInjectWidget()) {
        return;
      }
      const job = extractJobPageMeta();
      if (!job) {
        return;
      }

      const host = document.createElement('div');
      host.id = 'jobcopilot-root';
      document.documentElement.appendChild(host);
      ReactDOM.createRoot(host).render(<JobCopilotWidget job={job} />);
    };

    mount();
    // Naukri SPA navigations / apply drawer: remount if root removed.
    const observer = new MutationObserver(() => {
      if (!document.getElementById('jobcopilot-root') && shouldInjectWidget()) {
        mount();
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  },
});
