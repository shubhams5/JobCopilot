"use client";

import { useMemo } from "react";
import { useNextActions } from "./api";

const actionStyles: Record<string, string> = {
  "Follow up": "border-sky-500/25 bg-sky-500/10 text-sky-950 dark:text-sky-100",
  Wait: "border-amber-500/25 bg-amber-500/10 text-amber-950 dark:text-amber-100",
  "Prepare for interview": "border-emerald-500/25 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100",
  "Send thank-you email": "border-violet-500/25 bg-violet-500/10 text-violet-950 dark:text-violet-100",
  "Archive rejection": "border-rose-500/25 bg-rose-500/10 text-rose-950 dark:text-rose-100",
  "Negotiate offer": "border-fuchsia-500/25 bg-fuchsia-500/10 text-fuchsia-950 dark:text-fuchsia-100",
};

export default function NextActionsOverview() {
  const nextActionsQuery = useNextActions();
  const suggestions = nextActionsQuery.data ?? [];

  const groupedCounts = useMemo(() => {
    return suggestions.reduce<Record<string, number>>((counts, suggestion) => {
      counts[suggestion.action] = (counts[suggestion.action] ?? 0) + 1;
      return counts;
    }, {});
  }, [suggestions]);

  return (
    <div className="space-y-4">
      <div>
        <div className="font-medium">Suggested Next Actions</div>
        <div className="text-sm text-muted-foreground">Deterministic recommendations based on application status, follow-ups, and logged recruiter responses.</div>
      </div>

      {Object.keys(groupedCounts).length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {Object.entries(groupedCounts).map(([action, count]) => (
            <span key={action} className={`rounded-full border px-3 py-1 text-xs font-medium ${actionStyles[action] ?? "border-border bg-muted/30"}`}>
              {action}: {count}
            </span>
          ))}
        </div>
      ) : null}

      {nextActionsQuery.isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading next actions...</div>
      ) : nextActionsQuery.error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load next actions.</div>
      ) : suggestions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No applications available for suggestions yet.</div>
      ) : (
        <ul className="grid gap-3">
          {suggestions.map((suggestion) => (
            <li key={suggestion.applicationId} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
              <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="font-medium text-foreground">
                    {suggestion.company} - {suggestion.role}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">{suggestion.explanation}</div>
                </div>
                <span className={`inline-flex shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${actionStyles[suggestion.action] ?? "border-border bg-muted/30"}`}>{suggestion.action}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggestion.signals.map((signal) => (
                  <span key={`${suggestion.applicationId}-${signal.source}-${signal.detail}`} className="rounded-md border border-border bg-muted/20 px-2 py-1 text-xs text-muted-foreground">
                    {signal.source}: {signal.detail}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
