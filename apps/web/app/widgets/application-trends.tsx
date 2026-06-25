"use client";

import React from "react";
import { useApplications } from "./api";

export default function ApplicationTrends() {
  const { data, isLoading, error } = useApplications();

  if (isLoading) {
    return <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 text-center text-muted-foreground">Loading...</div>;
  }

  if (error) {
    return <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 text-center text-destructive">Error loading data</div>;
  }

  const totalApplications = Array.isArray(data) ? data.length : 0;

  return (
    <div className="grid h-32 place-items-center rounded-xl border border-border bg-muted/20 px-4 text-center">
      <div className="space-y-1">
        <div className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Total Applications</div>
        <div className="text-4xl font-extrabold text-foreground">{totalApplications}</div>
      </div>
    </div>
  );
}
