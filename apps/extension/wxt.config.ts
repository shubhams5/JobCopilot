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
      'https://*.linkedin.com/*',
      'https://www.naukri.com/*',
      'https://*.naukri.com/*',
      'https://www.indeed.com/*',
      'https://*.indeed.com/*',
      'https://boards.greenhouse.io/*',
      'https://*.greenhouse.io/*',
      'https://jobs.lever.co/*',
      'https://*.lever.co/*',
      'https://*.myworkdayjobs.com/*',
      'https://jobs.ashbyhq.com/*',
      'https://*.ashbyhq.com/*',
    ],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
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
    commands: {
      'assist-apply': {
        suggested_key: {
          default: 'Alt+Shift+F',
          mac: 'Alt+Shift+F',
        },
        description: 'Detect the open application form and map answers',
      },
      'confirm-fill': {
        suggested_key: {
          default: 'Alt+Shift+G',
          mac: 'Alt+Shift+G',
        },
        description: 'Fill reviewed answers into the open application form',
      },
    },
    web_accessible_resources: [
      {
        // Icons only — does not grant page content access.
        resources: ['icons/*'],
        matches: ['<all_urls>'],
      },
    ],
  },
});
