"use client";

import { Button } from "@/components/ui/button";
import { useFeedback } from "@/components/ui/feedback-provider";
import {
  getErrorMessage,
  useAiHealth,
  useDiscoverySourcesStatus,
  useFetchJobLeadsNow,
} from "./api";

export default function SettingsOverview() {
  const { toast } = useFeedback();
  const aiHealthQuery = useAiHealth();
  const sourcesStatusQuery = useDiscoverySourcesStatus();
  const fetchNow = useFetchJobLeadsNow();

  const aiHealth = aiHealthQuery.data;
  const sources = sourcesStatusQuery.data;

  async function handleTestFetch() {
    try {
      const result = await fetchNow.mutateAsync({ includeEmailAlerts: true, limit: 25 });
      toast({
        title: "Source poll finished",
        description: `Discovered ${result.discovered}, saved ${result.saved} job leads.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Source poll failed",
        description: getErrorMessage(error, "Check API and source settings."),
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-background/60 p-4">
        <div className="font-medium text-foreground">AI Provider</div>
        <p className="mt-1 text-sm text-muted-foreground">
          Used for optional top-match re-ranking, JD analysis, and unresolved form field suggestions.
        </p>
        {aiHealthQuery.isLoading ? (
          <p className="mt-3 text-sm text-muted-foreground">Checking AI provider...</p>
        ) : aiHealth ? (
          <div className="mt-3 grid gap-2 text-sm md:grid-cols-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Configured</div>
              <div className="font-medium text-foreground">{aiHealth.configuredProvider}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Active Provider</div>
              <div className="font-medium text-foreground">{aiHealth.activeProvider ?? "Unavailable"}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Model</div>
              <div className="font-medium text-foreground">{aiHealth.model ?? "None"}</div>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm text-destructive">Could not reach API AI health endpoint.</p>
        )}
        {aiHealth?.message ? <p className="mt-2 text-xs text-muted-foreground">{aiHealth.message}</p> : null}
      </div>

      <div className="rounded-xl border border-border bg-background/60 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-medium text-foreground">Job Discovery Sources</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Configured via environment variables in <code>apps/api/.env</code> (IMAP job-alert inbox and Greenhouse / Lever public ATS boards).
            </p>
          </div>
          <Button type="button" variant="outline" onClick={() => void handleTestFetch()} disabled={fetchNow.isPending}>
            {fetchNow.isPending ? "Polling..." : "Poll Sources Now"}
          </Button>
        </div>

        <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">IMAP Job Alerts</div>
            <div className="font-medium text-foreground">{sources?.imapConfigured ? "Configured" : "Not configured"}</div>
            <div className="mt-1 text-xs text-muted-foreground">Set JOB_ALERT_IMAP_HOST, JOB_ALERT_IMAP_USER, JOB_ALERT_IMAP_PASS.</div>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Hourly Scheduled Poll</div>
            <div className="font-medium text-foreground">{sources?.pollingEnabled ? "Enabled" : "Disabled (manual fetch only)"}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Last run: {sources?.lastRunAt ? new Date(sources.lastRunAt).toLocaleString() : "Never"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Greenhouse Boards</div>
            <div className="font-medium text-foreground">
              {sources?.greenhouseBoards.length ? sources.greenhouseBoards.join(", ") : "None configured"}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">Set GREENHOUSE_BOARD_TOKENS (comma-separated).</div>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Lever Companies</div>
            <div className="font-medium text-foreground">
              {sources?.leverCompanies.length ? sources.leverCompanies.join(", ") : "None configured"}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">Set LEVER_COMPANY_SLUGS (comma-separated).</div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-background/60 p-4">
        <div className="font-medium text-foreground">Chrome Extension Shortcuts &amp; Local Security</div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            <strong>Alt+Shift+F</strong>: Open the JobCopilot widget without stealing focus and detect/map fields (ideal for Naukri side-panel drawers).
          </li>
          <li>
            <strong>Alt+Shift+G</strong>: Fill reviewed answers into the active application form.
          </li>
          <li>
            Customize shortcuts anytime at <code>chrome://extensions/shortcuts</code>.
          </li>
          <li>
            Local API binds to <code>127.0.0.1</code> and validates <code>x-jobcopilot-secret</code> when <code>JOBCOPILOT_API_SECRET</code> is set.
          </li>
        </ul>
      </div>
    </div>
  );
}
