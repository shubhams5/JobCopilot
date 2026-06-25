"use client";

import React from "react";
import { useRecruiters } from "./api";

export default function RecruiterStats() {
  const { data, isLoading, error } = useRecruiters();
  let topRecruiter = "";
  if (Array.isArray(data) && data.length > 0) {
    topRecruiter = data[0].name || "N/A";
  }

  return (
    <div className="grid gap-3">
      {isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading...</div>
      ) : error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Error loading data</div>
      ) : (
        <>
          <div className="rounded-xl border border-border bg-muted/20 p-4">
            <div className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Total Recruiters</div>
            <div className="mt-2 text-3xl font-extrabold text-foreground">{Array.isArray(data) ? data.length : 0}</div>
          </div>
          <div className="rounded-xl border border-border bg-background/60 p-4">
            <div className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Top Recruiter</div>
            <div className="mt-2 text-lg font-semibold text-foreground">{topRecruiter || "N/A"}</div>
          </div>
        </>
      )}
    </div>
  );
}
