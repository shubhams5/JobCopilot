import { Page, Response } from 'playwright';
import { join } from 'path';
import {
  ApplyListingCandidate,
  CollectListingsContext,
  JobApplyAdapter,
  OpenApplyUiContext,
  createApplyLog,
} from './job-apply-adapter';
import { ApplySessionSource } from './apply-session.entity';
import {
  isNaukriRecommendedJobsPayload,
  parseNaukriRecommendedJobsPayload,
} from './naukri-recommended.parser';
import { buildNaukriSearchUrl } from './naukri-search-url';
import {
  NAUKRI_RECOMMENDED_CLUSTERS,
  clusterNameFromId,
} from './naukri-recommended-tabs';

abstract class BrowserJobApplyAdapter implements JobApplyAdapter {
  abstract readonly source: ApplySessionSource;

  abstract collectListings(context: CollectListingsContext): Promise<{
    listings: ApplyListingCandidate[];
    logs: ReturnType<typeof createApplyLog>[];
  }>;

  async openApplyUi(context: OpenApplyUiContext) {
    const logs = [
      createApplyLog(
        'info',
        `Opening apply UI for ${context.listing.company} - ${context.listing.title}`,
      ),
    ];

    await context.page.goto(context.listing.url, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
    await this.openApplyModal(context.page, logs);
    return { logs };
  }

  protected abstract openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ): Promise<void>;

  protected async clickFirstMatching(
    page: Page,
    selectors: string[],
    logs: ReturnType<typeof createApplyLog>[],
    label: string,
  ) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await locator.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(createApplyLog('info', `Clicked ${label} (${selector})`));
      return true;
    }
    return false;
  }

  protected async dismissCommonOverlays(page: Page) {
    const dismissSelectors = [
      'button:has-text("Accept")',
      'button:has-text("Accept all")',
      'button:has-text("I agree")',
      'button:has-text("Got it")',
      'button:has-text("Not now")',
      'button:has-text("Maybe later")',
      'button:has-text("Skip")',
      'button[aria-label="Dismiss"]',
      'button[aria-label="Close"]',
      '.crossIcon',
      '#close-popup',
    ];
    for (const selector of dismissSelectors) {
      const locator = page.locator(selector).first();
      if ((await locator.count()) === 0) {
        continue;
      }
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await locator.click({ timeout: 1500 }).catch(() => undefined);
    }
  }
}

export class LinkedInApplyAdapter extends BrowserJobApplyAdapter {
  readonly source = 'linkedin' as const;

  async collectListings(context: CollectListingsContext) {
    const logs = [createApplyLog('info', 'Warming LinkedIn session')];

    if (!context.skipSessionWarmup) {
      // Landing on /feed first reduces authwall / immediate session kill vs jumping to jobs.
      await safeGoto(
        context.page,
        'https://www.linkedin.com/feed/',
        logs,
        'LinkedIn feed',
      );
      await context.page.waitForTimeout(1500).catch(() => undefined);
      await this.dismissCommonOverlays(context.page);

      if (await this.isLoggedOut(context.page)) {
        logs.push(
          createApplyLog(
            'error',
            `LinkedIn session invalid after storage-state load (url=${context.page.url()}). Re-export storage-state with codegen while logged in, use system Chrome (default), and avoid running headless.`,
          ),
        );
        return { listings: [], logs };
      }
    }

    logs.push(createApplyLog('info', 'Opening LinkedIn jobs search'));
    const params = new URLSearchParams({
      keywords: context.query ?? '',
      f_AL: 'true',
    });
    if (context.location) {
      params.set('location', context.location);
    }

    const searchUrl = `https://www.linkedin.com/jobs/search/?${params.toString()}`;
    await safeGoto(context.page, searchUrl, logs, 'LinkedIn jobs search');
    await context.page
      .waitForLoadState('networkidle', { timeout: getNetworkIdleTimeoutMs() })
      .catch(() => undefined);
    await context.page.waitForTimeout(1500).catch(() => undefined);
    await this.dismissCommonOverlays(context.page);

    if (await this.isLoggedOut(context.page)) {
      logs.push(
        createApplyLog(
          'error',
          `LinkedIn logged out during jobs navigation (url=${context.page.url()}). LinkedIn often invalidates automation sessions — re-run codegen login, keep APPLY_SESSIONS_HEADLESS=false, and prefer APPLY_SESSIONS_BROWSER_CHANNEL=chrome.`,
        ),
      );
      return { listings: [], logs };
    }

    const cardSelectors = [
      '.jobs-search-results__list-item',
      '.job-card-container',
      '.base-card',
      'li.scaffold-layout__list-item',
      'li.jobs-search-results__list-item',
      'div.job-card-list',
    ];

    await context.page
      .locator(cardSelectors.join(', '))
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .catch(() => undefined);

    // Lazy list: scroll to force more cards to render.
    for (let i = 0; i < 4; i += 1) {
      await context.page.mouse.wheel(0, 900).catch(() => undefined);
      await context.page.waitForTimeout(400).catch(() => undefined);
    }

    const listings: ApplyListingCandidate[] = [];
    for (const selector of cardSelectors) {
      const cards = context.page.locator(selector);
      const count = await cards.count();
      if (count === 0) {
        continue;
      }

      for (
        let index = 0;
        index < count && listings.length < context.limit;
        index += 1
      ) {
        const card = cards.nth(index);
        const title = (
          await card
            .locator(
              '.job-card-list__title, a.job-card-container__link, .base-search-card__title, a strong, .artdeco-entity-lockup__title',
            )
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const company = (
          await card
            .locator(
              '.job-card-container__primary-description, .base-search-card__subtitle, .artdeco-entity-lockup__subtitle',
            )
            .first()
            .innerText()
            .catch(() => '')
        ).trim();
        const href =
          (await card
            .locator(
              'a.job-card-container__link, a.base-card__full-link, a[href*="/jobs/view/"]',
            )
            .first()
            .getAttribute('href')
            .catch(() => null)) ?? null;
        if (!title || !href) {
          continue;
        }
        const url = href.startsWith('http')
          ? href
          : `https://www.linkedin.com${href}`;
        if (listings.some((listing) => listing.url === url)) {
          continue;
        }
        listings.push({
          title,
          company: company || 'Unknown company',
          url,
          easyApply: true,
          description: `${title} at ${company || 'Unknown company'}`,
        });
      }

      if (listings.length > 0) {
        break;
      }
    }

    logs.push(
      createApplyLog(
        'info',
        `Collected ${listings.length} LinkedIn listings (Easy Apply preferred via f_AL); url=${context.page.url()}`,
      ),
    );
    return { listings, logs };
  }

  private async isLoggedOut(page: Page) {
    const url = page.url().toLowerCase();
    if (
      url.includes('/uas/login') ||
      url.includes('/login') ||
      url.includes('authwall') ||
      url.includes('/checkpoint/lg/') ||
      url.includes('/checkpoint/challenges') ||
      url.includes('/signup')
    ) {
      // Jobs/feed URLs can contain "login" fragments in query params; require path signals.
      const onJobsOrFeed =
        url.includes('/jobs') || url.includes('/feed') || url.includes('/in/');
      return !onJobsOrFeed;
    }
    return false;
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const clicked = await this.clickFirstMatching(
      page,
      [
        'button.jobs-apply-button',
        'button:has-text("Easy Apply")',
        'button:has-text("Apply")',
      ],
      logs,
      'Easy Apply',
    );
    if (!clicked) {
      logs.push(
        createApplyLog(
          'warning',
          'Easy Apply button not found; listing may require external apply',
        ),
      );
    }
  }
}

export class NaukriApplyAdapter extends BrowserJobApplyAdapter {
  readonly source = 'naukri' as const;

  async collectListings(context: CollectListingsContext) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const pushLog = async (
      level: 'info' | 'warning' | 'error',
      message: string,
    ) => {
      const entry = createApplyLog(level, message);
      logs.push(entry);
      await context.onLog?.(entry);
    };

    const useRecommended = context.naukriMode === 'recommended';
    const searchUrl = useRecommended
      ? 'https://www.naukri.com/mnjuser/recommendedjobs'
      : buildNaukriSearchUrl(
          context.query ?? 'software',
          context.location,
          context.experienceYears,
        );

    // Capture XHR payloads — keep this non-blocking so it cannot stall navigation.
    const apiListings: ApplyListingCandidate[] = [];
    const mergeApiListings = (
      parsed: ApplyListingCandidate[],
      cluster?: { clusterId: string; clusterName: string },
    ) => {
      for (const listing of parsed) {
        const tagged: ApplyListingCandidate = cluster
          ? {
              ...listing,
              clusterId: listing.clusterId ?? cluster.clusterId,
              clusterName: listing.clusterName ?? cluster.clusterName,
            }
          : listing;
        const existingIndex = apiListings.findIndex(
          (existing) =>
            existing.url === tagged.url ||
            (existing.externalId &&
              tagged.externalId &&
              existing.externalId === tagged.externalId),
        );
        if (existingIndex >= 0) {
          const existing = apiListings[existingIndex];
          const richerDesc =
            (tagged.description?.length ?? 0) >
            (existing.description?.length ?? 0)
              ? tagged.description
              : existing.description;
          apiListings[existingIndex] = {
            ...existing,
            description: richerDesc,
            clusterId: existing.clusterId ?? tagged.clusterId,
            clusterName: existing.clusterName ?? tagged.clusterName,
          };
          continue;
        }
        apiListings.push(tagged);
      }
    };

    const onResponse = (response: Response) => {
      void (async () => {
        try {
          const url = response.url().toLowerCase();
          if (!url.includes('naukri.com')) {
            return;
          }
          if (
            !url.includes('recommend') &&
            !url.includes('jrecom') &&
            !url.includes('jobapi') &&
            !url.includes('suggestedjob') &&
            !url.includes('cloud-search')
          ) {
            return;
          }
          const contentType = response.headers()['content-type'] ?? '';
          if (!contentType.includes('json') && !url.includes('jrecom')) {
            return;
          }
          const json = (await Promise.race([
            response.json().catch(() => null),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 2000),
            ),
          ])) as unknown;
          if (!json) {
            return;
          }

          const parsed = isNaukriRecommendedJobsPayload(json)
            ? parseNaukriRecommendedJobsPayload(json)
            : extractListingsFromUnknownJson(json);

          mergeApiListings(parsed);
        } catch {
          // Ignore non-JSON / aborted responses.
        }
      })();
    };
    context.page.on('response', onResponse);

    try {
      // Recommended: go straight to the dashboard. Homepage warm-up often hangs
      // on Naukri SPA traffic and produced "Running with no logs".
      if (!context.skipSessionWarmup && !useRecommended) {
        await pushLog('info', 'Warming Naukri session (homepage)');
        await safeGoto(
          context.page,
          'https://www.naukri.com/mnjuser/homepage',
          logs,
          'Naukri homepage',
        );
        await context.page.waitForTimeout(800).catch(() => undefined);
        await this.dismissCommonOverlays(context.page);

        if (await this.isLoggedOut(context.page)) {
          await pushLog(
            'error',
            `Naukri login required (url=${context.page.url()}). Re-export APPLY_SESSIONS_NAUKRI_STORAGE_STATE_PATH while logged in.`,
          );
          return { listings: [], logs };
        }
      }

      await pushLog('info', `Opening Naukri page: ${searchUrl}`);

      if (!useRecommended) {
        const searchResponsePromise = context.page
          .waitForResponse(
            (response) => {
              const url = response.url().toLowerCase();
              return (
                url.includes('jobapi/v3/search') &&
                response.ok() &&
                url.includes('naukri.com')
              );
            },
            { timeout: 12000 },
          )
          .catch(() => null);

        await safeGoto(context.page, searchUrl, logs, 'Naukri listings');
        const searchResponse = await searchResponsePromise;
        await context.page.waitForTimeout(800).catch(() => undefined);
        await this.dismissCommonOverlays(context.page);
        await pushLog('info', `Loaded url=${context.page.url()}`);
        if (searchResponse) {
          await pushLog(
            'info',
            `Search API response received (${searchResponse.url().slice(0, 120)})`,
          );
        } else {
          await pushLog(
            'warning',
            'Timed out waiting for jobapi/v3/search; relying on intercept/DOM fallbacks',
          );
        }
      } else {
        await safeGoto(context.page, searchUrl, logs, 'Naukri listings');
        await context.page.waitForTimeout(2500).catch(() => undefined);
        await this.dismissCommonOverlays(context.page);
        await pushLog('info', `Loaded url=${context.page.url()}`);

        await context.page
          .getByText(/Recommended jobs for you/i)
          .first()
          .waitFor({ state: 'visible', timeout: 12000 })
          .catch(() => undefined);

        for (const cluster of NAUKRI_RECOMMENDED_CLUSTERS) {
          const beforeCount = apiListings.length;
          const opened = await openNaukriRecommendedTab(
            context.page,
            cluster.tabName,
            logs,
          );
          if (!opened) {
            await pushLog(
              'warning',
              `Could not open Naukri recommended tab: ${cluster.tabName}`,
            );
            continue;
          }

          // First tab often already loaded via initial jrecom; later tabs need a new hit.
          if (cluster.clusterId !== 'apply' || apiListings.length === 0) {
            await context.page
              .waitForResponse(
                (response) => {
                  const url = response.url().toLowerCase();
                  return (
                    (url.includes('jrecom') || url.includes('recommend')) &&
                    response.ok()
                  );
                },
                { timeout: 8000 },
              )
              .catch(() => null);
          }

          await context.page.waitForTimeout(600).catch(() => undefined);
          for (let i = 0; i < 2; i += 1) {
            await context.page.mouse.wheel(0, 1000).catch(() => undefined);
            await context.page.waitForTimeout(300).catch(() => undefined);
          }

          // Tag newly intercepted listings; Applies also tags any still-untagged
          // listings from the initial page load.
          const tagFrom =
            cluster.clusterId === 'apply' ? 0 : beforeCount;
          for (let i = tagFrom; i < apiListings.length; i += 1) {
            if (!apiListings[i].clusterId) {
              apiListings[i] = {
                ...apiListings[i],
                clusterId: cluster.clusterId,
                clusterName: cluster.tabName,
              };
            }
          }

          const fromDom = await scrapeNaukriRecommendedCards(context.page, 80, {
            clusterId: cluster.clusterId,
            clusterName: cluster.tabName,
          });
          mergeApiListings(fromDom, {
            clusterId: cluster.clusterId,
            clusterName: cluster.tabName,
          });

          await pushLog(
            'info',
            `Recommended tab ${cluster.tabName}: apiDelta=${apiListings.length - beforeCount} domCards=${fromDom.length} pool=${apiListings.length}`,
          );
        }
      }

      for (let i = 0; i < 4; i += 1) {
        await context.page.mouse.wheel(0, 1000).catch(() => undefined);
        await context.page.waitForTimeout(350).catch(() => undefined);
      }

      // Give XHR intercept time to settle; wait until count stops growing.
      await waitForListingCountStable(() => apiListings.length, context.page);

      const discoverLimit =
        context.discoverLimit ??
        Math.min(Math.max(context.limit * 10, 50), 80);

      // Search pagination: one more page if pool is still thin.
      if (!useRecommended && apiListings.length < discoverLimit) {
        const nextClicked = await clickNaukriSearchNextPage(context.page);
        if (nextClicked) {
          await pushLog('info', 'Clicked Naukri search next page');
          await context.page
            .waitForResponse(
              (response) => {
                const url = response.url().toLowerCase();
                return url.includes('jobapi/v3/search') && response.ok();
              },
              { timeout: 10000 },
            )
            .catch(() => null);
          await waitForListingCountStable(() => apiListings.length, context.page);
        }
      }

      if (!useRecommended) {
        await pushLog(
          'info',
          `Search API listings=${apiListings.length} (discoverLimit=${discoverLimit})`,
        );
      }

      const listings: ApplyListingCandidate[] = [];
      const pushUnique = (candidates: ApplyListingCandidate[]) => {
        for (const listing of candidates) {
          if (listings.length >= discoverLimit) {
            break;
          }
          const existingIndex = listings.findIndex(
            (existing) =>
              existing.url === listing.url ||
              (existing.title === listing.title &&
                existing.company === listing.company) ||
              (existing.externalId &&
                listing.externalId &&
                existing.externalId === listing.externalId),
          );
          if (existingIndex >= 0) {
            const existing = listings[existingIndex];
            listings[existingIndex] = {
              ...existing,
              description:
                (listing.description?.length ?? 0) >
                (existing.description?.length ?? 0)
                  ? listing.description
                  : existing.description,
              clusterId: existing.clusterId ?? listing.clusterId,
              clusterName: existing.clusterName ?? listing.clusterName,
            };
            continue;
          }
          listings.push(listing);
        }
      };

      // Prefer API payloads, then merge DOM scrape (do not stop at apply limit).
      if (apiListings.length > 0) {
        pushUnique(apiListings);
        await pushLog(
          'info',
          `Naukri API intercept collected ${listings.length} unique listings so far (rawHits=${apiListings.length}, discoverLimit=${discoverLimit}, applyLimit=${context.limit})`,
        );
      }

      if (listings.length === 0) {
        const fromDom = await scrapeNaukriAnchorsFromDom(
          context.page,
          discoverLimit,
        );
        pushUnique(fromDom);
        await pushLog(
          'info',
          `Naukri DOM evaluate collected ${listings.length} listings`,
        );
      }

      // Narrow classic SRP selectors only — avoid broad [class*="tuple"] which matched 113 nodes.
      if (listings.length === 0) {
        const cardSelector =
          '.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, .jobTuple';
        await context.page
          .locator(cardSelector)
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => undefined);

        const cards = context.page.locator(cardSelector);
        const count = await cards.count();
        const maxScan = Math.min(count, discoverLimit);
        await pushLog(
          'info',
          `Naukri SRP scan: url=${context.page.url()} cardCount=${count} scanning=${maxScan} apiHits=${apiListings.length}`,
        );

        for (
          let index = 0;
          index < maxScan && listings.length < discoverLimit;
          index += 1
        ) {
          const card = cards.nth(index);
          const title = (
            await card
              .locator('a.title, .title a, a[href*="job-listings"]')
              .first()
              .innerText()
              .catch(() => '')
          ).trim();
          const company = (
            await card
              .locator('.comp-name, a.comp-name, .companyInfo a')
              .first()
              .innerText()
              .catch(() => '')
          ).trim();
          const href =
            (await card
              .locator('a.title, a[href*="job-listings"]')
              .first()
              .getAttribute('href')
              .catch(() => null)) ?? null;
          if (!title || !href) {
            continue;
          }
          pushUnique([
            {
              title,
              company: company || 'Unknown company',
              url: href.startsWith('http')
                ? href
                : `https://www.naukri.com${href}`,
              easyApply: true,
              description: `${title} at ${company || 'Unknown company'}`,
            },
          ]);
        }
      }

      await pushLog(
        'info',
        `Naukri collection ready: url=${context.page.url()} pool=${listings.length} apiHits=${apiListings.length} applyLimit=${context.limit}`,
      );

      if (listings.length === 0) {
        const screenshotPath = await captureDiagnosticScreenshot(
          context.page,
          'naukri-empty',
        );
        await pushLog(
          'warning',
          `Naukri found 0 listings. Check screenshot ${screenshotPath ?? '(unavailable)'}.`,
        );
      }

      await pushLog(
        'info',
        `Collected ${listings.length} Naukri listings into pool`,
      );
      return { listings, logs };
    } finally {
      context.page.off('response', onResponse);
    }
  }

  private async isLoggedOut(page: Page) {
    const url = page.url().toLowerCase();
    if (
      url.includes('/nlogin') ||
      url.includes('mnjuser/login') ||
      (url.includes('/login') && !url.includes('recommended') && !url.includes('mnjuser'))
    ) {
      return true;
    }
    // Recommended dashboard can include modal password fields; URL is authoritative.
    if (url.includes('recommendedjobs') || url.includes('mnjuser')) {
      return false;
    }
    const passwordVisible = await page
      .locator('input[type="password"]')
      .first()
      .isVisible()
      .catch(() => false);
    return passwordVisible;
  }

  async tryBulkApply(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const eligible = context.listings.slice(0, 5);
    if (eligible.length === 0) {
      return { applied: false, logs, matchedListings: [] };
    }

    const groups = groupListingsByCluster(eligible);
    const allMatched: Array<{ title: string; company: string }> = [];
    let anyApplied = false;

    for (const group of groups) {
      const tabName =
        group.clusterName ??
        clusterNameFromId(group.clusterId) ??
        'Applies';
      await ensureNaukriRecommendedPage(context.page, logs, tabName);
      await scrollNaukriRecommendedList(context.page);

      const selection = await selectNaukriRecommendedCards(
        context.page,
        group.listings,
      );
      logs.push(
        createApplyLog(
          selection.selected > 0 ? 'info' : 'warning',
          `Naukri recommended [${tabName}]: selected ${selection.selected}/${group.listings.length} cards via ${selection.method}`,
        ),
      );

      if (selection.selected === 0) {
        continue;
      }

      const bulkClicked = await clickNaukriBulkApply(context.page, logs);
      if (bulkClicked) {
        anyApplied = true;
        await context.page.waitForTimeout(2500).catch(() => undefined);
        await dismissNaukriApplyChatIfNeeded(context.page, logs);
        for (const item of selection.matched) {
          allMatched.push({
            title: item.title,
            company: item.company || 'Unknown company',
          });
        }
        logs.push(
          createApplyLog(
            'info',
            `Triggered Naukri bulk apply for ${selection.selected} jobs on ${tabName}`,
          ),
        );
      } else {
        logs.push(
          createApplyLog(
            'warning',
            `Naukri bulk apply button was not clicked on ${tabName}`,
          ),
        );
      }
    }

    if (!anyApplied) {
      logs.push(
        createApplyLog(
          'warning',
          'Naukri bulk checkboxes/cards not selected; will try per-job recommended apply',
        ),
      );
    }

    return {
      applied: anyApplied,
      logs,
      matchedListings: allMatched,
    };
  }

  async applyOnRecommendedPage(context: {
    page: Page;
    listings: ApplyListingCandidate[];
  }) {
    const logs: ReturnType<typeof createApplyLog>[] = [];
    const results: Array<{ title: string; applied: boolean; message: string }> =
      [];

    const batch = context.listings.slice(0, 5);
    const groups = groupListingsByCluster(batch);

    for (const group of groups) {
      const tabName =
        group.clusterName ??
        clusterNameFromId(group.clusterId) ??
        'Applies';
      await ensureNaukriRecommendedPage(context.page, logs, tabName);
      await scrollNaukriRecommendedList(context.page);

      const selection = await selectNaukriRecommendedCards(
        context.page,
        group.listings,
      );
      logs.push(
        createApplyLog(
          'info',
          `Recommended sequential fallback [${tabName}]: selected ${selection.selected}/${group.listings.length} via ${selection.method}`,
        ),
      );

      if (selection.selected > 0) {
        const clicked = await clickNaukriBulkApply(context.page, logs);
        if (clicked) {
          await context.page.waitForTimeout(2500).catch(() => undefined);
          await dismissNaukriApplyChatIfNeeded(context.page, logs);
          const matchedKeys = new Set(
            selection.matched.map(
              (item) =>
                `${normalizeKey(item.company)}::${normalizeKey(item.title)}`,
            ),
          );
          for (const listing of group.listings) {
            const key = `${normalizeKey(listing.company)}::${normalizeKey(listing.title)}`;
            const applied = matchedKeys.has(key);
            results.push({
              title: listing.title,
              applied,
              message: applied
                ? `Applied via recommended ${selection.method} on ${tabName}`
                : `Not selected on recommended ${tabName} (title/company mismatch)`,
            });
          }
          continue;
        }
      }

      for (const listing of group.listings) {
        results.push({
          title: listing.title,
          applied: false,
          message: `Could not find/select recommended card for "${listing.title}" on ${tabName}`,
        });
      }
    }

    return { results, logs };
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    const clicked = await this.clickFirstMatching(
      page,
      [
        'button:has-text("Apply")',
        'button:has-text("Apply now")',
        'button:has-text("Apply on company site")',
        '#apply-button',
        '.apply-button',
        'button[id*="apply" i]',
        '[class*="apply"] button',
        'div[role="button"]:has-text("Apply")',
      ],
      logs,
      'Apply',
    );
    if (!clicked) {
      logs.push(createApplyLog('warning', 'Naukri Apply button not found'));
    }
  }
}

export class CustomPortalAdapter extends BrowserJobApplyAdapter {
  constructor(readonly source: ApplySessionSource = 'custom') {
    super();
  }

  async collectListings(context: CollectListingsContext) {
    const url = context.jobUrl?.trim();
    if (!url) {
      return {
        listings: [],
        logs: [createApplyLog('error', 'jobUrl is required for direct/custom apply')],
      };
    }

    return {
      listings: [
        {
          title: context.query || 'Application',
          company: 'Unknown company',
          url,
          easyApply: true,
          description: context.query,
        },
      ],
      logs: [createApplyLog('info', `Direct apply URL: ${url}`)],
    };
  }

  protected async openApplyModal(
    page: Page,
    logs: ReturnType<typeof createApplyLog>[],
  ) {
    await this.clickFirstMatching(
      page,
      [
        'button:has-text("Apply")',
        'a:has-text("Apply")',
        'button:has-text("Start application")',
        'button:has-text("Submit application")',
      ],
      logs,
      'Apply',
    );
  }
}

export function getJobApplyAdapter(source: ApplySessionSource): JobApplyAdapter {
  if (source === 'linkedin') {
    return new LinkedInApplyAdapter();
  }
  if (source === 'naukri') {
    return new NaukriApplyAdapter();
  }
  return new CustomPortalAdapter(source);
}

function getNavigationTimeoutMs() {
  return Number(process.env.APPLY_SESSIONS_NAVIGATION_TIMEOUT_MS ?? 30000);
}

function getNetworkIdleTimeoutMs() {
  return Number(process.env.APPLY_SESSIONS_NETWORK_IDLE_TIMEOUT_MS ?? 8000);
}

function groupListingsByCluster(listings: ApplyListingCandidate[]) {
  const groups = new Map<
    string,
    {
      clusterId?: string;
      clusterName?: string;
      listings: ApplyListingCandidate[];
    }
  >();
  for (const listing of listings) {
    const key = listing.clusterId ?? 'apply';
    const existing = groups.get(key);
    if (existing) {
      existing.listings.push(listing);
      continue;
    }
    groups.set(key, {
      clusterId: listing.clusterId ?? 'apply',
      clusterName: listing.clusterName ?? clusterNameFromId(listing.clusterId),
      listings: [listing],
    });
  }
  return Array.from(groups.values());
}

async function openNaukriRecommendedTab(
  page: Page,
  tabName: string,
  logs: ReturnType<typeof createApplyLog>[],
): Promise<boolean> {
  const pattern = new RegExp(`^${tabName}\\b`, 'i');
  const candidates = [
    page.getByRole('tab', { name: pattern }),
    page.locator('[role="tab"]').filter({ hasText: pattern }),
    page.locator('button, a, div, span, li').filter({ hasText: pattern }),
  ];

  for (const locator of candidates) {
    const tab = locator.first();
    if ((await tab.count().catch(() => 0)) === 0) {
      continue;
    }
    const visible = await tab.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }
    await tab.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(400).catch(() => undefined);
    logs.push(createApplyLog('info', `Opened Naukri recommended tab: ${tabName}`));
    return true;
  }
  return false;
}

async function clickNaukriSearchNextPage(page: Page): Promise<boolean> {
  const next = page
    .locator(
      'a[title="Next"], a.styles_btn-secondary__2AsIP:has-text("Next"), button:has-text("Next"), a:has-text("Next")',
    )
    .first();
  if ((await next.count().catch(() => 0)) === 0) {
    return false;
  }
  const visible = await next.isVisible().catch(() => false);
  if (!visible) {
    return false;
  }
  await next.click({ timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(800).catch(() => undefined);
  return true;
}

async function safeGoto(
  page: Page,
  url: string,
  logs: ReturnType<typeof createApplyLog>[],
  label: string,
) {
  try {
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: getNavigationTimeoutMs(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/has been closed|Target closed|Browser has been closed/i.test(message)) {
      throw new Error(
        `${label}: browser/page was closed during navigation. Do not close the Playwright window while a session is Running. If Chrome crashed, set APPLY_SESSIONS_USE_CHROMIUM=true and retry.`,
      );
    }
    logs.push(createApplyLog('error', `${label} navigation failed: ${message}`));
    throw error;
  }
}

async function waitForListingCountStable(
  getCount: () => number,
  page: Page,
) {
  let last = -1;
  let stableRounds = 0;
  for (let i = 0; i < 15; i += 1) {
    await page.waitForTimeout(350).catch(() => undefined);
    const count = getCount();
    if (count > 0 && count === last) {
      stableRounds += 1;
      if (stableRounds >= 3) {
        return;
      }
    } else {
      stableRounds = 0;
      last = count;
    }
  }
}

async function ensureNaukriRecommendedPage(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
  tabName = 'Applies',
) {
  if (!page.url().includes('recommendedjobs')) {
    await safeGoto(
      page,
      'https://www.naukri.com/mnjuser/recommendedjobs',
      logs,
      'Naukri recommended',
    );
    await page.waitForTimeout(2000).catch(() => undefined);
  }

  await page
    .getByText(/Recommended jobs for you/i)
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .catch(() => undefined);

  const opened = await openNaukriRecommendedTab(page, tabName, logs);
  if (!opened) {
    logs.push(
      createApplyLog(
        'warning',
        `Could not open recommended tab "${tabName}"; staying on current tab`,
      ),
    );
  } else {
    await page.waitForTimeout(800).catch(() => undefined);
  }
}

async function scrollNaukriRecommendedList(page: Page) {
  for (let i = 0; i < 3; i += 1) {
    await page.mouse.wheel(0, 900).catch(() => undefined);
    await page.waitForTimeout(300).catch(() => undefined);
  }
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  await page.waitForTimeout(400).catch(() => undefined);
}

async function selectNaukriRecommendedCards(
  page: Page,
  listings: Array<{ title: string; company?: string }>,
): Promise<{
  selected: number;
  method: string;
  matched: Array<{ title: string; company?: string }>;
}> {
  // 1) Click left of visible title text (checkbox sits left of title on Naukri UI).
  const byTitle = await selectCardsByTitleClick(page, listings);
  if (byTitle.length > 0) {
    return {
      selected: byTitle.length,
      method: 'title-click',
      matched: byTitle,
    };
  }

  // 2) Match company + partial title inside card text, then click checkbox/left edge.
  const byEvaluate = await selectCardsByEvaluateMatch(page, listings);
  if (byEvaluate.length > 0) {
    return {
      selected: byEvaluate.length,
      method: 'dom-match',
      matched: byEvaluate,
    };
  }

  // Do NOT fall back to first-N arbitrary cards — that re-applies unrelated jobs.
  return { selected: 0, method: 'none', matched: [] };
}

async function selectCardsByTitleClick(
  page: Page,
  listings: Array<{ title: string; company?: string }>,
) {
  const matched: Array<{ title: string; company?: string }> = [];
  for (const listing of listings.slice(0, 5)) {
    const needles = titleNeedles(listing.title);
    let clicked = false;
    for (const needle of needles) {
      const locator = page.getByText(needle, { exact: false }).first();
      const visible = await locator.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await locator.scrollIntoViewIfNeeded().catch(() => undefined);
      const box = await locator.boundingBox().catch(() => null);
      if (!box) {
        continue;
      }
      await page.mouse.click(Math.max(8, box.x - 22), box.y + box.height / 2);
      matched.push(listing);
      clicked = true;
      await page.waitForTimeout(200).catch(() => undefined);
      break;
    }
    if (!clicked && listing.company) {
      const companyLoc = page
        .getByText(listing.company, { exact: false })
        .first();
      const visible = await companyLoc.isVisible().catch(() => false);
      if (visible) {
        const box = await companyLoc.boundingBox().catch(() => null);
        if (box) {
          await page.mouse.click(Math.max(8, box.x - 22), box.y - 18);
          matched.push(listing);
          await page.waitForTimeout(200).catch(() => undefined);
        }
      }
    }
  }
  return matched;
}

function titleNeedles(title: string) {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  const withoutParens = cleaned.replace(/\([^)]*\)/g, '').trim();
  const firstChunk = withoutParens.split(/[-|•]/)[0]?.trim() || withoutParens;
  return [
    ...new Set(
      [cleaned, withoutParens, firstChunk, firstChunk.slice(0, 28)].filter(
        (value) => value && value.length >= 4,
      ),
    ),
  ];
}

function normalizeKey(value?: string) {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function selectCardsByEvaluateMatch(
  page: Page,
  listings: Array<{ title: string; company?: string }>,
) {
  const matchedIndexes = await page
    .evaluate((jobs) => {
      const normalize = (value: string) =>
        value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

      const wanted = jobs.map((job, index) => ({
        index,
        title: normalize(job.title),
        company: normalize(job.company || ''),
        tokens: normalize(job.title)
          .split(' ')
          .filter((token) => token.length > 3)
          .slice(0, 4),
      }));

      const cards: HTMLElement[] = [];
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>('div, article, li'),
      )) {
        const text = (el.innerText || '').trim();
        if (text.length < 40 || text.length > 3000) {
          continue;
        }
        if (!/\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(text)) {
          continue;
        }
        const hasNested = Array.from(
          el.querySelectorAll<HTMLElement>('div, article, li'),
        ).some((child) => {
          const childText = (child.innerText || '').trim();
          return (
            childText.length >= 40 &&
            childText.length < text.length &&
            /\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(childText)
          );
        });
        if (hasNested) {
          continue;
        }
        cards.push(el);
      }

      const clickCard = (card: HTMLElement) => {
        const rect = card.getBoundingClientRect();
        const points = [
          [rect.left + 14, rect.top + 22],
          [rect.left + 18, rect.top + 28],
          [rect.left + 22, rect.top + 18],
        ] as const;
        for (const [x, y] of points) {
          const el = document.elementFromPoint(x, y) as HTMLElement | null;
          if (!el) {
            continue;
          }
          el.click();
          return true;
        }
        const checkbox =
          card.querySelector<HTMLElement>('input[type="checkbox"]') ||
          card.querySelector<HTMLElement>('[role="checkbox"]') ||
          card.querySelector<HTMLElement>('[class*="check" i]');
        if (checkbox) {
          checkbox.click();
          return true;
        }
        return false;
      };

      const matched: number[] = [];
      const used = new Set<HTMLElement>();
      for (const job of wanted) {
        if (matched.length >= 5) {
          break;
        }
        const card = cards.find((candidate) => {
          if (used.has(candidate)) {
            return false;
          }
          const text = normalize(candidate.innerText || '');
          if (job.title && text.includes(job.title)) {
            return true;
          }
          if (job.company && text.includes(job.company) && job.tokens.length) {
            const tokenHits = job.tokens.filter((token) =>
              text.includes(token),
            ).length;
            return tokenHits >= Math.min(2, job.tokens.length);
          }
          if (job.tokens.length >= 2) {
            const tokenHits = job.tokens.filter((token) =>
              text.includes(token),
            ).length;
            return tokenHits >= 2;
          }
          return false;
        });
        if (!card) {
          continue;
        }
        if (clickCard(card)) {
          used.add(card);
          matched.push(job.index);
        }
      }
      return matched;
    }, listings)
    .catch(() => [] as number[]);

  return matchedIndexes
    .map((index) => listings[index])
    .filter(Boolean) as Array<{ title: string; company?: string }>;
}

async function clickNaukriBulkApply(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
) {
  const helper = page.getByText(/You can select up to 5 jobs/i).first();
  if ((await helper.count()) > 0) {
    const inHeader = helper
      .locator(
        'xpath=ancestor::*[self::div or self::section][position()<=3]//*[self::button or @role="button" or self::div or self::span or self::a]',
      )
      .filter({ hasText: /^Apply$/i });
    const count = await inHeader.count();
    for (let i = 0; i < count; i += 1) {
      const candidate = inHeader.nth(i);
      const visible = await candidate.isVisible().catch(() => false);
      if (!visible) {
        continue;
      }
      await candidate.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(
        createApplyLog('info', 'Clicked Naukri bulk Apply (near helper text)'),
      );
      return true;
    }
  }

  // Top-right Apply on recommended header row.
  const headerApply = page
    .locator('button, [role="button"], div, span, a')
    .filter({ hasText: /^Apply$/i });
  const applyCount = await headerApply.count();
  for (let i = 0; i < Math.min(applyCount, 8); i += 1) {
    const candidate = headerApply.nth(i);
    const visible = await candidate.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }
    const box = await candidate.boundingBox().catch(() => null);
    // Prefer controls in the upper portion of the page (bulk Apply), not deep in cards.
    if (box && box.y < 220) {
      await candidate.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(createApplyLog('info', 'Clicked Naukri Apply (header)'));
      return true;
    }
  }

  if (applyCount > 0) {
    const fallback = headerApply.first();
    if (await fallback.isVisible().catch(() => false)) {
      await fallback.click({ timeout: 5000 }).catch(() => undefined);
      logs.push(createApplyLog('info', 'Clicked Naukri Apply'));
      return true;
    }
  }

  return false;
}

async function dismissNaukriApplyChatIfNeeded(
  page: Page,
  logs: ReturnType<typeof createApplyLog>[],
) {
  // Chat-apply / confirmation flows sometimes need an extra Apply / Submit / Done.
  const confirmSelectors = [
    'button:has-text("Apply")',
    'button:has-text("Submit")',
    'button:has-text("Send")',
    'button:has-text("Done")',
    'button:has-text("Continue")',
    'button:has-text("Confirm")',
  ];
  for (const selector of confirmSelectors) {
    const locator = page.locator(selector).last();
    if ((await locator.count()) === 0) {
      continue;
    }
    const visible = await locator.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }
    await locator.click({ timeout: 3000 }).catch(() => undefined);
    logs.push(createApplyLog('info', `Clicked Naukri follow-up (${selector})`));
    await page.waitForTimeout(800).catch(() => undefined);
    break;
  }
}

async function scrapeNaukriRecommendedCards(
  page: Page,
  limit: number,
  cluster?: { clusterId: string; clusterName: string },
) {
  const raw = await page
    .evaluate(() => {
      const skipLine =
        /^(hide|save|apply|days ago|not disclosed|preferred|preferences|recommended jobs|you can select|search jobs|\d+(\.\d+)?\s+\d+\s*reviews?)$/i;
      const results: Array<{
        title: string;
        company: string;
        href: string;
        externalId?: string;
      }> = [];

      // Modern Naukri often uses custom checkboxes, not input[type=checkbox].
      // Job cards consistently contain experience ("Yrs") plus Hide/Save actions.
      const all = Array.from(
        document.querySelectorAll<HTMLElement>('div, article, li'),
      );
      const cards: HTMLElement[] = [];
      for (const el of all) {
        const text = (el.innerText || '').trim();
        if (text.length < 60 || text.length > 2500) {
          continue;
        }
        if (!/\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(text)) {
          continue;
        }
        if (!/hide/i.test(text) || !/save/i.test(text)) {
          continue;
        }
        // Prefer the innermost matching card.
        if (
          el.querySelector('div, article, li') &&
          Array.from(el.querySelectorAll('div, article, li')).some((child) => {
            const childText = (child as HTMLElement).innerText || '';
            return (
              /\b\d+\s*-\s*\d+\s*Yrs?\b/i.test(childText) &&
              /hide/i.test(childText) &&
              /save/i.test(childText) &&
              childText.length >= 60
            );
          })
        ) {
          continue;
        }
        cards.push(el);
      }

      for (const card of cards) {
        const lines = (card.innerText || '')
          .split('\n')
          .map((line) => line.replace(/\s+/g, ' ').trim())
          .filter(Boolean);

        const title =
          lines.find(
            (line) =>
              line.length >= 4 &&
              line.length <= 120 &&
              !skipLine.test(line) &&
              !/\bYrs?\b/i.test(line) &&
              !/reviews?/i.test(line) &&
              !/,/.test(line) && // locations often comma-separated
              !/₹|lacs?|lakhs?|pa\b/i.test(line),
          ) || '';
        if (!title) {
          continue;
        }

        const titleIndex = lines.indexOf(title);
        let company = 'Unknown company';
        for (
          let i = titleIndex + 1;
          i < Math.min(titleIndex + 5, lines.length);
          i += 1
        ) {
          const candidate = lines[i];
          if (
            !candidate ||
            skipLine.test(candidate) ||
            /\bYrs?\b/i.test(candidate)
          ) {
            continue;
          }
          company = candidate
            .replace(/\d+(\.\d+)?\s+\d+\s*Reviews?/i, '')
            .replace(/\d+(\.\d+)?$/, '')
            .trim();
          if (company) {
            break;
          }
        }

        const link =
          card.querySelector<HTMLAnchorElement>(
            'a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"], a[href*="jid="]',
          ) ||
          Array.from(
            card.querySelectorAll<HTMLAnchorElement>('a[href]'),
          ).find((anchor) => {
            const label = (anchor.innerText || '').trim();
            return label === title || label.startsWith(title.slice(0, 12));
          });

        const href = link?.getAttribute('href') || '';
        const externalId =
          card.getAttribute('data-job-id') ||
          card.getAttribute('data-id') ||
          undefined;

        results.push({
          title,
          company: company || 'Unknown company',
          href,
          externalId,
        });
      }

      return results;
    })
    .catch(
      () =>
        [] as Array<{
          title: string;
          company: string;
          href: string;
          externalId?: string;
        }>,
    );

  const listings: ApplyListingCandidate[] = [];
  for (const item of raw) {
    if (listings.length >= limit) {
      break;
    }
    let url = item.href?.trim() || '';
    if (url && !url.startsWith('http')) {
      url = `https://www.naukri.com${url.startsWith('/') ? '' : '/'}${url}`;
    }
    if (!url && item.externalId) {
      const digits = item.externalId.replace(/\D+/g, '');
      if (digits) {
        url = `https://www.naukri.com/job-listings-${digits}`;
      }
    }
    if (!url) {
      url = `https://www.naukri.com/mnjuser/recommendedjobs#${encodeURIComponent(item.title)}`;
    }
    if (
      listings.some(
        (listing) =>
          listing.title === item.title && listing.company === item.company,
      )
    ) {
      continue;
    }
    listings.push({
      title: item.title,
      company: item.company,
      url,
      externalId: item.externalId,
      easyApply: true,
      description: `${item.title} at ${item.company}`,
      clusterId: cluster?.clusterId,
      clusterName: cluster?.clusterName,
    });
  }
  return listings;
}

async function scrapeNaukriAnchorsFromDom(page: Page, limit: number) {
  const raw = await page
    .evaluate(() => {
      const anchors = Array.from(
        document.querySelectorAll<HTMLAnchorElement>(
          'a[href*="job-listings"], a[href*="/job-detail"], a[href*="/job/"], a[href*="jobdesc"], a.title',
        ),
      );
      return anchors.map((anchor) => ({
        title: (anchor.innerText || anchor.getAttribute('title') || '').trim(),
        href: anchor.getAttribute('href') || '',
      }));
    })
    .catch(() => [] as Array<{ title: string; href: string }>);

  const listings: ApplyListingCandidate[] = [];
  for (const item of raw) {
    if (listings.length >= limit) {
      break;
    }
    const title = item.title.replace(/\s+/g, ' ').trim();
    if (!title || title.length < 3 || !item.href) {
      continue;
    }
    if (/login|register|forgot|logout/i.test(item.href)) {
      continue;
    }
    const url = item.href.startsWith('http')
      ? item.href
      : `https://www.naukri.com${item.href}`;
    if (listings.some((listing) => listing.url === url)) {
      continue;
    }
    listings.push({
      title,
      company: 'Unknown company',
      url,
      easyApply: true,
      description: title,
    });
  }
  return listings;
}

function extractListingsFromUnknownJson(
  payload: unknown,
  depth = 0,
): ApplyListingCandidate[] {
  // Prefer the known Recommended API shape from jrecom-jobs.json.
  if (isNaukriRecommendedJobsPayload(payload)) {
    return parseNaukriRecommendedJobsPayload(payload);
  }

  if (depth > 6 || payload == null) {
    return [];
  }

  if (Array.isArray(payload)) {
    return payload.flatMap((item) =>
      extractListingsFromUnknownJson(item, depth + 1),
    );
  }

  if (typeof payload !== 'object') {
    return [];
  }

  const record = payload as Record<string, unknown>;

  // Nested wrappers that still expose jobDetails.
  if (Array.isArray(record.jobDetails)) {
    return parseNaukriRecommendedJobsPayload(record);
  }

  const title =
    asNonEmptyString(record.title) ||
    asNonEmptyString(record.jobTitle) ||
    asNonEmptyString(record.designation);
  const company =
    asNonEmptyString(record.companyName) ||
    asNonEmptyString(record.company) ||
    asNonEmptyString(record.companyText) ||
    'Unknown company';
  const href =
    asNonEmptyString(record.jdURL) ||
    asNonEmptyString(record.jobUrl) ||
    asNonEmptyString(record.url) ||
    asNonEmptyString(record.staticUrl) ||
    asNonEmptyString(record.jobId) ||
    asNonEmptyString(record.id);

  const skillBits = [
    asNonEmptyString(record.tagsAndSkills),
    asNonEmptyString(record.keySkills),
    asNonEmptyString(record.skills),
    asNonEmptyString(record.skill),
    arrayToText(record.skills),
    arrayToText(record.keySkills),
    arrayToText(record.jobSkills),
  ].filter(Boolean);

  const descriptionBits = [
    asNonEmptyString(record.jobDescription),
    asNonEmptyString(record.description),
    asNonEmptyString(record.jobDesc),
    asNonEmptyString(record.shortDescription),
    asNonEmptyString(record.experienceText),
    ...skillBits,
  ].filter(Boolean);

  const location =
    asNonEmptyString(record.location) ||
    asNonEmptyString(record.jobLocation) ||
    arrayToText(record.locations) ||
    placeholderLocation(record.placeholders);

  const listings: ApplyListingCandidate[] = [];
  if (title && href) {
    let url = href;
    if (/^\d+$/.test(href)) {
      url = `https://www.naukri.com/job-listings-${href}`;
    } else if (href.startsWith('/')) {
      url = `https://www.naukri.com${href}`;
    } else if (!href.startsWith('http')) {
      url = `https://www.naukri.com/${href}`;
    }
    const description =
      descriptionBits.join('\n').trim() || `${title} at ${company}`;
    listings.push({
      title,
      company,
      url,
      location: location || undefined,
      externalId: asNonEmptyString(record.jobId),
      easyApply: true,
      description,
    });
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      listings.push(...extractListingsFromUnknownJson(value, depth + 1));
    }
  }
  return listings;
}

function placeholderLocation(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const match = value.find((item) => {
    if (!item || typeof item !== 'object') {
      return false;
    }
    return (item as { type?: string }).type === 'location';
  }) as { label?: string } | undefined;
  return asNonEmptyString(match?.label);
}

function arrayToText(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const parts = value
    .map((item) => {
      if (typeof item === 'string') {
        return item.trim();
      }
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        return (
          asNonEmptyString(record.label) ||
          asNonEmptyString(record.name) ||
          asNonEmptyString(record.skill) ||
          asNonEmptyString(record.value) ||
          ''
        );
      }
      return '';
    })
    .filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function captureDiagnosticScreenshot(page: Page, label: string) {
  try {
    const directory =
      process.env.APPLY_SESSIONS_SCREENSHOT_DIR ||
      join(process.cwd(), 'automation-artifacts', 'apply-sessions');
    const { mkdirSync } = await import('fs');
    mkdirSync(directory, { recursive: true });
    const path = join(directory, `${label}-${Date.now()}.png`);
    await page.screenshot({ path, fullPage: true });
    return path;
  } catch {
    return undefined;
  }
}
