import ReactDOM from 'react-dom/client';
import { installHostClickShield } from '../../src/form/detect-fill';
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

      // Outer host stops page bubbling; React mounts on an inner node so
      // its delegated listeners still receive FAB / panel clicks.
      const host = document.createElement('div');
      host.id = 'jobcopilot-root';
      host.setAttribute('data-jobcopilot-host', 'true');
      const app = document.createElement('div');
      app.id = 'jobcopilot-app';
      host.appendChild(app);
      document.documentElement.appendChild(host);
      installHostClickShield(host);
      ReactDOM.createRoot(app).render(<JobCopilotWidget job={job} />);
    };

    mount();
    // Naukri SPA navigations / apply drawer: remount if root removed.
    const observer = new MutationObserver(() => {
      if (!document.getElementById('jobcopilot-root') && shouldInjectWidget()) {
        mount();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  },
});
