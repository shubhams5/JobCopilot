/** LinkedIn and Naukri applications stay in the Chrome extension. */
export function isExtensionOnlyApplicationHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'linkedin.com' ||
      host.endsWith('.linkedin.com') ||
      host === 'naukri.com' ||
      host.endsWith('.naukri.com')
    );
  } catch {
    return /linkedin\.com|naukri\.com/i.test(url);
  }
}

export const EXTENSION_ONLY_APPLICATION_MESSAGE =
  'LinkedIn and Naukri applications are assisted in the Chrome extension. Playwright will not log in, open the apply form, or submit.';
