"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import {
  getErrorMessage,
  JOB_LEAD_SOURCES,
  JOB_LEAD_STATUSES,
  type FitScore,
  type FitScoreCriteriaInput,
  type JobLead,
  type JobLeadSource,
  type JobLeadStatus,
  useCreateApplication,
  useCreateJobLead,
  useDeleteJobLeads,
  useDiscoverySourcesStatus,
  useEmailTemplates,
  useFetchJobLeadsNow,
  useJobLeads,
  useRankJobLeads,
  useScoreJobLead,
  useUpdateJobLeadStatus,
} from "./api";

const ALL_SOURCES = "__all_sources__";
const ALL_STATUSES = "__all_statuses__";
const NO_TEMPLATE = "__no_template__";

type LeadFormState = {
  source: JobLeadSource;
  title: string;
  company: string;
  location: string;
  url: string;
  remote: boolean;
  salaryMin: string;
  salaryMax: string;
  description: string;
};

type CriteriaFormState = {
  targetRoles: string;
  requiredSkills: string;
  preferredSkills: string;
  excludedKeywords: string;
  locations: string;
  minimumSalary: string;
};

type AutoFollowupFormState = {
  enabled: boolean;
  templateId: string;
  recipientEmail: string;
  delayDays: string;
  notes: string;
};

const emptyLeadForm: LeadFormState = {
  source: "manual",
  title: "",
  company: "",
  location: "",
  url: "",
  remote: false,
  salaryMin: "",
  salaryMax: "",
  description: "",
};

const defaultCriteriaForm: CriteriaFormState = {
  targetRoles: "Backend Engineer, Full Stack Engineer",
  requiredSkills: "TypeScript, PostgreSQL",
  preferredSkills: "NestJS, Redis, React",
  excludedKeywords: "unpaid, contract only",
  locations: "Remote, Bengaluru, Bangalore",
  minimumSalary: "",
};

const defaultAutoFollowupForm: AutoFollowupFormState = {
  enabled: false,
  templateId: NO_TEMPLATE,
  recipientEmail: "",
  delayDays: "7",
  notes: "Automated follow-up scheduled from job lead.",
};

export default function JobLeadsOverview() {
  const { toast, confirm } = useFeedback();
  const [filters, setFilters] = useState<{
    source: typeof ALL_SOURCES | JobLeadSource;
    status: typeof ALL_STATUSES | JobLeadStatus;
    query: string;
    sort: "score" | "recent";
  }>({
    source: ALL_SOURCES,
    status: ALL_STATUSES,
    query: "",
    sort: "score",
  });
  const [fetchForm, setFetchForm] = useState({
    query: "",
    greenhouseBoards: "",
    leverCompanies: "",
  });
  const [useLlmRanking, setUseLlmRanking] = useState(false);
  const [leadForm, setLeadForm] = useState<LeadFormState>(emptyLeadForm);
  const [criteriaForm, setCriteriaForm] = useState<CriteriaFormState>(defaultCriteriaForm);
  const [autoFollowupForm, setAutoFollowupForm] = useState<AutoFollowupFormState>(defaultAutoFollowupForm);

  const jobLeadsQuery = useJobLeads({
    source: filters.source !== ALL_SOURCES ? filters.source : undefined,
    status: filters.status !== ALL_STATUSES ? filters.status : undefined,
    query: filters.query || undefined,
    sort: filters.sort,
    limit: 50,
  });
  const sourcesStatusQuery = useDiscoverySourcesStatus();
  const fetchJobLeadsNow = useFetchJobLeadsNow();
  const rankJobLeads = useRankJobLeads();
  const createJobLead = useCreateJobLead();
  const deleteJobLeads = useDeleteJobLeads();
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const scoreJobLead = useScoreJobLead();
  const updateJobLeadStatus = useUpdateJobLeadStatus();
  const createApplication = useCreateApplication();
  const emailTemplatesQuery = useEmailTemplates();

  const jobLeads = jobLeadsQuery.data ?? [];
  const emailTemplates = emailTemplatesQuery.data ?? [];
  const totals = useMemo(() => {
    return JOB_LEAD_STATUSES.reduce<Record<JobLeadStatus, number>>(
      (counts, status) => {
        counts[status] = jobLeads.filter((lead) => lead.status === status).length;
        return counts;
      },
      {
        Discovered: 0,
        Qualified: 0,
        Rejected: 0,
        Applied: 0,
        Ignored: 0,
      },
    );
  }, [jobLeads]);

  async function handleCreateLead(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      await createJobLead.mutateAsync({
        source: leadForm.source,
        title: leadForm.title,
        company: leadForm.company,
        location: leadForm.location || undefined,
        url: leadForm.url,
        remote: leadForm.remote,
        salaryMin: toOptionalNumber(leadForm.salaryMin),
        salaryMax: toOptionalNumber(leadForm.salaryMax),
        description: leadForm.description || undefined,
      });

      setLeadForm(emptyLeadForm);
      toast({
        title: "Job lead saved",
        description: `${leadForm.company} - ${leadForm.title} was added to discovery.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save job lead",
        description: getErrorMessage(error, "Check the lead details and try again."),
        variant: "error",
      });
    }
  }

  async function handleFetchNow() {
    try {
      const result = await fetchJobLeadsNow.mutateAsync({
        query: fetchForm.query.trim() || undefined,
        greenhouseBoards: toList(fetchForm.greenhouseBoards),
        leverCompanies: toList(fetchForm.leverCompanies),
        includeEmailAlerts: true,
        limit: 25,
      });

      const errorNote = result.errors.length ? ` (${result.errors.length} warning${result.errors.length === 1 ? "" : "s"})` : "";
      toast({
        title: "Job fetch complete",
        description: `Discovered ${result.discovered}, saved ${result.saved} jobs${errorNote}.`,
        variant: result.errors.length && result.saved === 0 ? "error" : "success",
      });
    } catch (error) {
      toast({
        title: "Could not fetch jobs",
        description: getErrorMessage(error, "Check your IMAP or ATS board configuration and try again."),
        variant: "error",
      });
    }
  }

  async function handleRankQueue() {
    try {
      const result = await rankJobLeads.mutateAsync({
        ...toCriteriaInput(criteriaForm),
        useLlm: useLlmRanking,
        topN: 10,
        limit: 50,
      });

      setFilters((current) => ({ ...current, sort: "score" }));
      toast({
        title: "Queue ranked",
        description: `Ranked ${result.rankedCount} leads (${result.filteredOut} filtered out by rules${result.llmUsed ? ", AI re-ranking applied" : ""}).`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not rank queue",
        description: getErrorMessage(error, "Review your fit criteria and try again."),
        variant: "error",
      });
    }
  }

  async function handleScoreLead(lead: JobLead) {
    try {
      await scoreJobLead.mutateAsync({
        id: lead.id,
        payload: toCriteriaInput(criteriaForm),
      });

      toast({
        title: "Fit score updated",
        description: `${lead.company} was scored against your criteria.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not score job lead",
        description: getErrorMessage(error, "Review the scoring criteria and try again."),
        variant: "error",
      });
    }
  }

  async function handleCreateApplication(lead: JobLead) {
    if (autoFollowupForm.enabled && autoFollowupForm.templateId === NO_TEMPLATE) {
      toast({
        title: "Select a follow-up template",
        description: "Automatic follow-up scheduling requires an email template.",
        variant: "error",
      });
      return;
    }

    if (autoFollowupForm.enabled && !autoFollowupForm.recipientEmail.trim()) {
      toast({
        title: "Enter a follow-up recipient",
        description: "Lead-created applications need a recipient email for automatic follow-ups.",
        variant: "error",
      });
      return;
    }

    try {
      await createApplication.mutateAsync({
        company: lead.company,
        role: lead.title,
        status: "Applied",
        jobLink: lead.url,
        salaryMin: lead.salaryMin,
        salaryMax: lead.salaryMax,
        notes: lead.description ? `Created from job lead.\n\n${lead.description}` : "Created from job lead.",
        autoFollowup: autoFollowupForm.enabled
          ? {
              templateId: autoFollowupForm.templateId,
              delayDays: toOptionalNumber(autoFollowupForm.delayDays) ?? 7,
              recipientEmail: autoFollowupForm.recipientEmail || undefined,
              notes: autoFollowupForm.notes || undefined,
            }
          : undefined,
      });

      await updateJobLeadStatus.mutateAsync({
        id: lead.id,
        status: "Applied",
      });

      toast({
        title: "Application created",
        description: autoFollowupForm.enabled ? `${lead.company} was added and a follow-up was scheduled.` : `${lead.company} was added to your application pipeline.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not create application",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleIgnoreLead(lead: JobLead) {
    try {
      await updateJobLeadStatus.mutateAsync({
        id: lead.id,
        status: "Ignored",
      });
      toast({
        title: "Job lead ignored",
        description: `${lead.company} - ${lead.title} was hidden from active review.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not update job lead",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  function updateFilters(patch: Partial<typeof filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setSelectedLeadIds([]);
  }

  function toggleLeadSelection(id: string) {
    setSelectedLeadIds((current) => (current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id]));
  }

  function toggleAllVisibleLeads() {
    const visibleIds = jobLeads.map((lead) => lead.id);
    const allVisibleSelected = visibleIds.every((id) => selectedLeadIds.includes(id));
    setSelectedLeadIds((current) => (allVisibleSelected ? current.filter((id) => !visibleIds.includes(id)) : [...new Set([...current, ...visibleIds])]));
  }

  async function handleRemoveSelectedLeads(leadIds?: string[]) {
    const ids = leadIds ?? jobLeads.filter((lead) => selectedLeadIds.includes(lead.id)).map((lead) => lead.id);
    if (!ids.length) return;

    const approved = await confirm({
      title: `Remove ${ids.length} saved job${ids.length === 1 ? "" : "s"}?`,
      description: "This permanently removes the selected saved jobs. Application tracker records remain unchanged.",
      confirmLabel: "Remove jobs",
      variant: "destructive",
    });
    if (!approved) return;

    try {
      const result = await deleteJobLeads.mutateAsync(ids);
      setSelectedLeadIds([]);
      toast({
        title: "Saved jobs removed",
        description: `${result.deleted} job${result.deleted === 1 ? " was" : "s were"} removed.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not remove saved jobs",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 md:grid-cols-5">
        {JOB_LEAD_STATUSES.map((status) => (
          <div key={status} className="rounded-xl border border-border bg-background/60 px-4 py-3">
            <div className="text-xs font-medium text-muted-foreground">{status}</div>
            <div className="mt-1 text-2xl font-bold text-foreground">{totals[status]}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-background/50 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-medium">Job Sources &amp; Live Fetch</div>
            <div className="text-sm text-muted-foreground">
              Ingest job-alert emails (IMAP) and public Greenhouse / Lever ATS boards without browser scraping.
            </div>
          </div>
          <Button type="button" onClick={() => void handleFetchNow()} disabled={fetchJobLeadsNow.isPending}>
            {fetchJobLeadsNow.isPending ? "Fetching..." : "Fetch Now"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1">
            IMAP Alerts: {sourcesStatusQuery.data?.imapConfigured ? "Configured" : "Not configured"}
          </span>
          <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1">
            Greenhouse Boards: {sourcesStatusQuery.data?.greenhouseBoards.length ?? 0}
          </span>
          <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1">
            Lever Companies: {sourcesStatusQuery.data?.leverCompanies.length ?? 0}
          </span>
          <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1">
            Hourly Poll: {sourcesStatusQuery.data?.pollingEnabled ? "Enabled" : "Manual only"}
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="fetch-query">Keyword Filter (Optional)</Label>
            <Input
              id="fetch-query"
              value={fetchForm.query}
              onChange={(event) => setFetchForm((current) => ({ ...current, query: event.target.value }))}
              placeholder="e.g. Backend Engineer"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fetch-gh-boards">Greenhouse Board Tokens</Label>
            <Input
              id="fetch-gh-boards"
              value={fetchForm.greenhouseBoards}
              onChange={(event) => setFetchForm((current) => ({ ...current, greenhouseBoards: event.target.value }))}
              placeholder="e.g. stripe, figma, vercel"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fetch-lever-companies">Lever Company Slugs</Label>
            <Input
              id="fetch-lever-companies"
              value={fetchForm.leverCompanies}
              onChange={(event) => setFetchForm((current) => ({ ...current, leverCompanies: event.target.value }))}
              placeholder="e.g. netflix, plaid"
            />
          </div>
        </div>
      </div>

      <form className="grid gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleCreateLead}>
        <div>
          <div className="font-medium">Add Job Lead</div>
          <div className="text-sm text-muted-foreground">Use this manual entry point until site discovery adapters are wired in.</div>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="job-lead-source">Source</Label>
            <Select value={leadForm.source} onValueChange={(value) => setLeadForm((current) => ({ ...current, source: value as JobLeadSource }))}>
              <SelectTrigger id="job-lead-source">
                <SelectValue placeholder="Select source" />
              </SelectTrigger>
              <SelectContent>
                {JOB_LEAD_SOURCES.map((source) => (
                  <SelectItem key={source} value={source}>
                    {formatSource(source)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-lead-company">Company</Label>
            <Input id="job-lead-company" value={leadForm.company} onChange={(event) => setLeadForm((current) => ({ ...current, company: event.target.value }))} placeholder="Acme Corp" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-lead-title">Role</Label>
            <Input id="job-lead-title" value={leadForm.title} onChange={(event) => setLeadForm((current) => ({ ...current, title: event.target.value }))} placeholder="Senior Backend Engineer" required />
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="job-lead-location">Location</Label>
            <Input id="job-lead-location" value={leadForm.location} onChange={(event) => setLeadForm((current) => ({ ...current, location: event.target.value }))} placeholder="Remote, Bengaluru" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-lead-salary-min">Salary Min</Label>
            <Input id="job-lead-salary-min" value={leadForm.salaryMin} onChange={(event) => setLeadForm((current) => ({ ...current, salaryMin: event.target.value }))} inputMode="numeric" placeholder="Optional" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-lead-salary-max">Salary Max</Label>
            <Input id="job-lead-salary-max" value={leadForm.salaryMax} onChange={(event) => setLeadForm((current) => ({ ...current, salaryMax: event.target.value }))} inputMode="numeric" placeholder="Optional" />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="job-lead-url">Job URL</Label>
          <Input id="job-lead-url" value={leadForm.url} onChange={(event) => setLeadForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://..." type="url" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="job-lead-description">Description</Label>
          <Textarea id="job-lead-description" value={leadForm.description} onChange={(event) => setLeadForm((current) => ({ ...current, description: event.target.value }))} className="min-h-24" placeholder="Paste the job description or key requirements" />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={leadForm.remote} onChange={(event) => setLeadForm((current) => ({ ...current, remote: event.target.checked }))} />
          Remote role
        </label>
        <Button type="submit" disabled={createJobLead.isPending}>
          {createJobLead.isPending ? "Saving..." : "Save Job Lead"}
        </Button>
      </form>

      <div className="grid gap-3 rounded-xl border border-border bg-background/50 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="font-medium">Auto Follow-up On Application Create</div>
            <div className="text-sm text-muted-foreground">When enabled, creating an application from a lead also schedules a follow-up through the existing follow-up queue.</div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={autoFollowupForm.enabled} onChange={(event) => setAutoFollowupForm((current) => ({ ...current, enabled: event.target.checked }))} />
            Enable
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="auto-followup-template">Template</Label>
            <Select value={autoFollowupForm.templateId} onValueChange={(value) => setAutoFollowupForm((current) => ({ ...current, templateId: value }))} disabled={!autoFollowupForm.enabled || emailTemplates.length === 0}>
              <SelectTrigger id="auto-followup-template">
                <SelectValue placeholder="Select template" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_TEMPLATE}>No template selected</SelectItem>
                {emailTemplates.map((template) => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="auto-followup-delay">Delay Days</Label>
            <Input id="auto-followup-delay" value={autoFollowupForm.delayDays} onChange={(event) => setAutoFollowupForm((current) => ({ ...current, delayDays: event.target.value }))} inputMode="numeric" disabled={!autoFollowupForm.enabled} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="auto-followup-recipient">Recipient Email</Label>
            <Input id="auto-followup-recipient" value={autoFollowupForm.recipientEmail} onChange={(event) => setAutoFollowupForm((current) => ({ ...current, recipientEmail: event.target.value }))} placeholder="recruiter@example.com" type="email" disabled={!autoFollowupForm.enabled} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="auto-followup-notes">Follow-up Notes</Label>
          <Input id="auto-followup-notes" value={autoFollowupForm.notes} onChange={(event) => setAutoFollowupForm((current) => ({ ...current, notes: event.target.value }))} disabled={!autoFollowupForm.enabled} />
        </div>
        {autoFollowupForm.enabled && emailTemplates.length === 0 ? <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">Create an email template before enabling automatic follow-ups.</div> : null}
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-background/50 p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-medium">Fit Criteria &amp; Queue Ranking</div>
            <div className="text-sm text-muted-foreground">
              Deterministic rule filters run first; optional AI re-ranking refines only the top rule-passing matches.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={useLlmRanking}
                onChange={(event) => setUseLlmRanking(event.target.checked)}
              />
              AI re-rank top 10
            </label>
            <Button type="button" onClick={() => void handleRankQueue()} disabled={rankJobLeads.isPending}>
              {rankJobLeads.isPending ? "Ranking..." : "Rank Queue"}
            </Button>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <CriteriaInput id="target-roles" label="Target Roles" value={criteriaForm.targetRoles} onChange={(value) => setCriteriaForm((current) => ({ ...current, targetRoles: value }))} />
          <CriteriaInput id="locations" label="Preferred Locations" value={criteriaForm.locations} onChange={(value) => setCriteriaForm((current) => ({ ...current, locations: value }))} />
          <CriteriaInput id="required-skills" label="Required Skills" value={criteriaForm.requiredSkills} onChange={(value) => setCriteriaForm((current) => ({ ...current, requiredSkills: value }))} />
          <CriteriaInput id="preferred-skills" label="Preferred Skills" value={criteriaForm.preferredSkills} onChange={(value) => setCriteriaForm((current) => ({ ...current, preferredSkills: value }))} />
          <CriteriaInput id="excluded-keywords" label="Excluded Keywords" value={criteriaForm.excludedKeywords} onChange={(value) => setCriteriaForm((current) => ({ ...current, excludedKeywords: value }))} />
          <div className="grid gap-2">
            <Label htmlFor="minimum-salary">Minimum Salary</Label>
            <Input id="minimum-salary" value={criteriaForm.minimumSalary} onChange={(event) => setCriteriaForm((current) => ({ ...current, minimumSalary: event.target.value }))} inputMode="numeric" placeholder="Optional" />
          </div>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-background/50 p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="grid gap-2">
            <Label htmlFor="job-leads-sort">Queue Order</Label>
            <Select value={filters.sort} onValueChange={(value) => updateFilters({ sort: value as "score" | "recent" })}>
              <SelectTrigger id="job-leads-sort">
                <SelectValue placeholder="Sort order" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="score">Best Match (Ranked)</SelectItem>
                <SelectItem value="recent">Most Recent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-leads-source-filter">Source Filter</Label>
            <Select value={filters.source} onValueChange={(value) => updateFilters({ source: value as typeof ALL_SOURCES | JobLeadSource })}>
              <SelectTrigger id="job-leads-source-filter">
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SOURCES}>All sources</SelectItem>
                {JOB_LEAD_SOURCES.map((source) => (
                  <SelectItem key={source} value={source}>
                    {formatSource(source)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-leads-status-filter">Status Filter</Label>
            <Select value={filters.status} onValueChange={(value) => updateFilters({ status: value as typeof ALL_STATUSES | JobLeadStatus })}>
              <SelectTrigger id="job-leads-status-filter">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
                {JOB_LEAD_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="job-leads-query">Search</Label>
            <Input id="job-leads-query" value={filters.query} onChange={(event) => updateFilters({ query: event.target.value })} placeholder="Company, role, keyword" />
          </div>
        </div>

        {jobLeadsQuery.isLoading ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading job leads...</div>
        ) : jobLeadsQuery.error ? (
          <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Could not load job leads.</div>
        ) : jobLeads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No job leads found.</div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={jobLeads.every((lead) => selectedLeadIds.includes(lead.id))} onChange={toggleAllVisibleLeads} aria-label="Select all visible saved jobs" />
                Select all {jobLeads.length} loaded jobs
              </label>
              {selectedLeadIds.length ? (
                <Button type="button" variant="destructive" onClick={() => void handleRemoveSelectedLeads()} disabled={deleteJobLeads.isPending}>
                  {deleteJobLeads.isPending ? "Removing..." : `Remove selected (${selectedLeadIds.length})`}
                </Button>
              ) : null}
            </div>
            {jobLeads.map((lead, index) => {
              const latestScore = getLatestScore(lead);

              return (
                <div key={lead.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                      <input type="checkbox" className="size-4 accent-primary" checked={selectedLeadIds.includes(lead.id)} onChange={() => toggleLeadSelection(lead.id)} aria-label={`Select ${lead.company} - ${lead.title}`} />
                      Select job
                    </label>
                    {filters.sort === "score" ? (
                      <span className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground">
                        Rank #{index + 1}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div>
                        <div className="text-lg font-semibold text-foreground">{lead.company}</div>
                        <div className="text-sm text-muted-foreground">{lead.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {formatSource(lead.source)} | {lead.status}
                          {lead.location ? ` | ${lead.location}` : ""}
                          {lead.remote ? " | Remote" : ""}
                        </div>
                      </div>
                      {lead.description ? <div className="max-w-3xl text-sm text-muted-foreground line-clamp-3">{lead.description}</div> : null}
                      <a className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={lead.url} target="_blank" rel="noreferrer">
                        Open job posting
                      </a>
                    </div>
                    <FitScoreSummary fitScore={latestScore} />
                  </div>

                  {latestScore ? <FitScoreBreakdown fitScore={latestScore} /> : null}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={scoreJobLead.isPending}
                      onClick={() => {
                        void handleScoreLead(lead);
                      }}
                    >
                      {scoreJobLead.isPending ? "Scoring..." : "Score Fit"}
                    </Button>
                    <Button
                      type="button"
                      disabled={createApplication.isPending || lead.status === "Applied"}
                      onClick={() => {
                        void handleCreateApplication(lead);
                      }}
                    >
                      {lead.status === "Applied" ? "Application Created" : "Create Application"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={updateJobLeadStatus.isPending || lead.status === "Ignored"}
                      onClick={() => {
                        void handleIgnoreLead(lead);
                      }}
                    >
                      Ignore
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => void handleRemoveSelectedLeads([lead.id])} disabled={deleteJobLeads.isPending}>
                      Remove
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function CriteriaInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Comma-separated values" />
    </div>
  );
}

function FitScoreSummary({ fitScore }: { fitScore?: FitScore }) {
  if (!fitScore) {
    return <div className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">No fit score yet</div>;
  }

  return (
    <div className="min-w-36 rounded-xl border border-border bg-muted/30 px-4 py-3 text-right">
      <div className="text-3xl font-bold text-foreground">{fitScore.score}</div>
      <div className="text-xs font-medium text-muted-foreground">{fitScore.recommendation}</div>
      <div className="mt-1 text-xs text-muted-foreground">{new Date(fitScore.createdAt).toLocaleString()}</div>
    </div>
  );
}

function FitScoreBreakdown({ fitScore }: { fitScore: FitScore }) {
  return (
    <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {fitScore.breakdown.map((item) => (
        <div key={item.category} className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="font-medium">{item.category}</div>
            <div className="text-xs text-muted-foreground">
              {item.score}
              {item.maxScore > 0 ? `/${item.maxScore}` : ""}
            </div>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">{item.note}</div>
          {item.matched.length > 0 ? <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">Matched: {item.matched.join(", ")}</div> : null}
          {item.missing.length > 0 ? <div className="mt-1 text-xs text-amber-700 dark:text-amber-300">Missing: {item.missing.join(", ")}</div> : null}
        </div>
      ))}
    </div>
  );
}

function getLatestScore(lead: JobLead) {
  return lead.latestFitScore ?? lead.fitScores?.[0];
}

function toOptionalNumber(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return undefined;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function toCriteriaInput(form: CriteriaFormState): FitScoreCriteriaInput {
  return {
    targetRoles: toList(form.targetRoles),
    requiredSkills: toList(form.requiredSkills),
    preferredSkills: toList(form.preferredSkills),
    excludedKeywords: toList(form.excludedKeywords),
    locations: toList(form.locations),
    minimumSalary: toOptionalNumber(form.minimumSalary),
  };
}

function toList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatSource(source: JobLeadSource) {
  if (source === "linkedin") {
    return "LinkedIn";
  }

  if (source === "naukri") {
    return "Naukri";
  }

  if (source === "greenhouse") {
    return "Greenhouse";
  }

  if (source === "lever") {
    return "Lever";
  }

  return source.charAt(0).toUpperCase() + source.slice(1);
}
