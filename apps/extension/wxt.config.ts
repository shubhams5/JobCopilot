import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Avoid colliding with Next.js (3000) and the Nest API (3001).
  dev: {
    server: {
      port: 3002,
      strictPort: true,
    },
  },
  manifest: {
    name: 'JobCopilot',
    description:
      'AI career assistant for LinkedIn, Naukri, Indeed, and ATS apply forms.',
    version: '0.2.0',
    permissions: ['storage', 'activeTab', 'scripting', 'tabs'],
    host_permissions: [
      'http://localhost:3001/*',
      'http://127.0.0.1:3001/*',
      'https://www.linkedin.com/*',
      'https://www.naukri.com/*',
      'https://www.indeed.com/*',
      'https://in.indeed.com/*',
      'https://boards.greenhouse.io/*',
      'https://jobs.lever.co/*',
      'https://*.myworkdayjobs.com/*',
      'https://jobs.ashbyhq.com/*',
      'https://*/*',
    ],
    icons: {
      '16': 'icons/icon-16.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png',
    },
    action: {
      default_title: 'JobCopilot',
      default_icon: {
        '16': 'icons/icon-16.png',
        '48': 'icons/icon-48.png',
        '128': 'icons/icon-128.png',
      },
    },
    web_accessible_resources: [
      {
        resources: ['icons/*'],
        matches: ['<all_urls>'],
      },
    ],
  },
});
