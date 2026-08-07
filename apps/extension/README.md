# Browser Extension

This is a minimal Chrome-compatible extension for capturing the current job posting into JobCopilot.

## Current Scope

- Reads the active tab title and URL
- Prefills company, role, and job link when possible
- Creates an application through the JobCopilot API
- Stores the API base URL in extension local storage

## Load Locally

1. Open your Chromium-based browser extensions page.
2. Enable developer mode.
3. Choose `Load unpacked`.
4. Select the `apps/extension` folder.

## Runtime Requirements

- The JobCopilot API must be running.
- The default API URL is `http://localhost:3001`.

## Notes

- This is a starter extension, not the final browser workflow.
- The field extraction logic is intentionally simple and based on the current tab title.
- Toolbar icons live in `icons/` (`icon-16.png`, `icon-48.png`, `icon-128.png`) and are wired in `manifest.json`.
