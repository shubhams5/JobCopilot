"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import KanbanBoard from "./kanban-board";
import ApplicationTrends from "./widgets/application-trends";
import AiAssistant from "./widgets/ai-assistant";
import RecruiterStats from "./widgets/recruiter-stats";
import UpcomingFollowups from "./widgets/upcoming-followups";
import RecruiterResponsesOverview from "./widgets/recruiter-responses-overview";
import NextActionsOverview from "./widgets/next-actions-overview";
import ApplySessionsOverview from "./widgets/apply-sessions-overview";
import EmailTemplatesOverview from "./widgets/email-templates-overview";
import JobLeadsOverview from "./widgets/job-leads-overview";
import CandidateMemoryEditor from "./widgets/candidate-memory";
import { ModeToggle } from "@/components/mode-toggle";
import { APPLICATION_STATUSES, getErrorMessage, type ApplicationStatus, useApplications, useCreateApplication, useCreateRecruiter, useDeleteApplication, useRecruiters, useUpdateApplication } from "./widgets/api";

const EMPTY_RECRUITER = "none";

const DASHBOARD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "pipeline", label: "Pipeline" },
  { id: "leads", label: "Job Leads" },
  { id: "apply", label: "Apply" },
  { id: "outreach", label: "Outreach" },
  { id: "ai", label: "AI" },
  { id: "candidate-memory", label: "Candidate Memory" },
] as const;

type DashboardTab = (typeof DASHBOARD_TABS)[number]["id"];

const statusCardStyles: Record<ApplicationStatus, { card: string; badge: string }> = {
  Applied: {
    card: "border-sky-500/25 bg-sky-500/10",
    badge: "bg-sky-500 text-white",
  },
  HR: {
    card: "border-amber-500/25 bg-amber-500/10",
    badge: "bg-amber-500 text-black",
  },
  Interview: {
    card: "border-emerald-500/25 bg-emerald-500/10",
    badge: "bg-emerald-500 text-white",
  },
  Offer: {
    card: "border-fuchsia-500/25 bg-fuchsia-500/10",
    badge: "bg-fuchsia-500 text-white",
  },
  Rejected: {
    card: "border-rose-500/25 bg-rose-500/10",
    badge: "bg-rose-500 text-white",
  },
};

export default function Dashboard() {
  const applicationsQuery = useApplications();
  const recruitersQuery = useRecruiters();
  const createApplication = useCreateApplication();
  const updateApplication = useUpdateApplication();
  const deleteApplication = useDeleteApplication();
  const createRecruiter = useCreateRecruiter();
  const { toast, confirm } = useFeedback();

  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [selectedStatus, setSelectedStatus] = useState<"All" | ApplicationStatus>("All");
  const [applicationForm, setApplicationForm] = useState({
    id: "",
    company: "",
    role: "",
    status: "Applied" as ApplicationStatus,
    recruiterId: EMPTY_RECRUITER,
    notes: "",
  });
  const [recruiterForm, setRecruiterForm] = useState({
    name: "",
    email: "",
    company: "",
  });

  const applications = applicationsQuery.data ?? [];
  const recruiters = recruitersQuery.data ?? [];
  const filteredApplications = selectedStatus === "All" ? applications : applications.filter((application) => application.status === selectedStatus);

  const statusCounts = APPLICATION_STATUSES.reduce<Record<ApplicationStatus, number>>(
    (counts, status) => {
      counts[status] = applications.filter((application) => application.status === status).length;
      return counts;
    },
    {
      Applied: 0,
      HR: 0,
      Interview: 0,
      Offer: 0,
      Rejected: 0,
    },
  );

  async function handleApplicationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const payload = {
      company: applicationForm.company,
      role: applicationForm.role,
      status: applicationForm.status,
      recruiterId: applicationForm.recruiterId !== EMPTY_RECRUITER ? applicationForm.recruiterId : undefined,
      notes: applicationForm.notes || undefined,
    };

    try {
      if (applicationForm.id) {
        await updateApplication.mutateAsync({
          id: applicationForm.id,
          payload,
        });

        toast({
          title: "Application updated",
          description: `${applicationForm.company} was updated successfully.`,
          variant: "success",
        });
      } else {
        await createApplication.mutateAsync(payload);

        toast({
          title: "Application created",
          description: `${applicationForm.company} was added to the pipeline.`,
          variant: "success",
        });
      }

      setApplicationForm({
        id: "",
        company: "",
        role: "",
        status: "Applied",
        recruiterId: EMPTY_RECRUITER,
        notes: "",
      });
    } catch (error) {
      toast({
        title: "Could not save application",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleRecruiterSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const recruiter = await createRecruiter.mutateAsync({
        name: recruiterForm.name,
        email: recruiterForm.email,
        company: recruiterForm.company || undefined,
      });

      setRecruiterForm({ name: "", email: "", company: "" });
      setApplicationForm((current) => ({ ...current, recruiterId: recruiter.id }));
      toast({
        title: "Recruiter created",
        description: `${recruiter.name} is now available for applications.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not create recruiter",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleDeleteApplication(id: string, company: string) {
    const confirmed = await confirm({
      title: "Delete application?",
      description: `This will permanently remove ${company} from the pipeline.`,
      confirmLabel: "Delete",
      variant: "destructive",
    });

    if (!confirmed) {
      return;
    }

    try {
      await deleteApplication.mutateAsync(id);
      toast({
        title: "Application deleted",
        description: `${company} was removed from the pipeline.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not delete application",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleStatusChange(id: string, company: string, status: ApplicationStatus) {
    try {
      await updateApplication.mutateAsync({
        id,
        payload: { status },
      });
      toast({
        title: "Status updated",
        description: `${company} moved to ${status}.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not update status",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  function handleEditApplication(application: (typeof applications)[number]) {
    setApplicationForm({
      id: application.id,
      company: application.company,
      role: application.role,
      status: application.status,
      recruiterId: application.recruiter?.id ?? EMPTY_RECRUITER,
      notes: application.notes ?? "",
    });
    setActiveTab("pipeline");
  }

  function resetApplicationForm() {
    setApplicationForm({
      id: "",
      company: "",
      role: "",
      status: "Applied",
      recruiterId: EMPTY_RECRUITER,
      notes: "",
    });
  }

  return (
    <div className="min-h-screen bg-background p-8 relative">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Image src="/brand/logo.png" alt="JobCopilot" width={48} height={48} className="size-12 rounded-xl shadow-sm" priority />
          <div>
            <p className="text-sm font-medium text-muted-foreground">JobCopilot</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Job Application Dashboard</h1>
          </div>
        </div>
        <div className="absolute top-8 right-8">
          <ModeToggle />
        </div>
      </div>

      <div className="sticky top-4 z-20 mb-8 flex justify-center">
        <nav aria-label="Dashboard sections" className="w-full max-w-md rounded-2xl border border-border/70 bg-background/80 p-2 shadow-lg shadow-black/5 backdrop-blur-md md:flex md:w-fit md:max-w-full md:overflow-x-auto md:rounded-full md:p-1.5">
          <div className="grid w-full grid-cols-2 items-center gap-1 md:flex md:min-w-max md:w-auto">
            {DASHBOARD_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn("min-h-10 rounded-full px-2 py-2 text-xs font-medium transition-colors md:min-h-0 md:px-4 md:text-sm md:whitespace-nowrap", isActive ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}
                  aria-current={isActive ? "page" : undefined}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {activeTab === "overview" ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-6">
            {APPLICATION_STATUSES.map((status) => (
              <Card key={status} className={cn("border shadow-sm backdrop-blur-sm", "bg-card/70 text-card-foreground", statusCardStyles[status].card)}>
                <CardHeader>
                  <CardTitle>{status}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-3xl font-extrabold">{statusCounts[status]}</div>
                    <span className={cn("inline-flex min-w-10 items-center justify-center rounded-full px-3 py-1 text-xs font-semibold", statusCardStyles[status].badge)}>{statusCounts[status]}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Application Trends</CardTitle>
              </CardHeader>
              <CardContent>
                <ApplicationTrends />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Recruiter Stats</CardTitle>
              </CardHeader>
              <CardContent>
                <RecruiterStats />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Next Actions</CardTitle>
            </CardHeader>
            <CardContent>
              <NextActionsOverview />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "pipeline" ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Create Recruiter</CardTitle>
              </CardHeader>
              <CardContent>
                <form className="grid gap-3" onSubmit={handleRecruiterSubmit}>
                  <div className="grid gap-2">
                    <Label htmlFor="recruiter-name">Recruiter Name</Label>
                    <Input id="recruiter-name" placeholder="Recruiter name" value={recruiterForm.name} onChange={(event) => setRecruiterForm((current) => ({ ...current, name: event.target.value }))} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="recruiter-email">Recruiter Email</Label>
                    <Input id="recruiter-email" placeholder="Recruiter email" type="email" value={recruiterForm.email} onChange={(event) => setRecruiterForm((current) => ({ ...current, email: event.target.value }))} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="recruiter-company">Company</Label>
                    <Input id="recruiter-company" placeholder="Company" value={recruiterForm.company} onChange={(event) => setRecruiterForm((current) => ({ ...current, company: event.target.value }))} />
                  </div>
                  <Button type="submit" disabled={createRecruiter.isPending}>
                    {createRecruiter.isPending ? "Saving..." : "Add Recruiter"}
                  </Button>
                </form>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{applicationForm.id ? "Edit Application" : "Create Application"}</CardTitle>
              </CardHeader>
              <CardContent>
                <form className="grid gap-3" onSubmit={handleApplicationSubmit}>
                  <div className="grid gap-2">
                    <Label htmlFor="application-company">Company</Label>
                    <Input id="application-company" placeholder="Company" value={applicationForm.company} onChange={(event) => setApplicationForm((current) => ({ ...current, company: event.target.value }))} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="application-role">Role</Label>
                    <Input id="application-role" placeholder="Role" value={applicationForm.role} onChange={(event) => setApplicationForm((current) => ({ ...current, role: event.target.value }))} required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="application-status">Status</Label>
                    <Select
                      value={applicationForm.status}
                      onValueChange={(value) =>
                        setApplicationForm((current) => ({
                          ...current,
                          status: value as ApplicationStatus,
                        }))
                      }
                    >
                      <SelectTrigger id="application-status">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        {APPLICATION_STATUSES.map((status) => (
                          <SelectItem key={status} value={status}>
                            {status}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="application-recruiter">Recruiter</Label>
                    <Select
                      value={applicationForm.recruiterId}
                      onValueChange={(value) =>
                        setApplicationForm((current) => ({
                          ...current,
                          recruiterId: value,
                        }))
                      }
                    >
                      <SelectTrigger id="application-recruiter">
                        <SelectValue placeholder="Select recruiter" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EMPTY_RECRUITER}>No recruiter</SelectItem>
                        {recruiters.map((recruiter) => (
                          <SelectItem key={recruiter.id} value={recruiter.id}>
                            {recruiter.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="application-notes">Notes</Label>
                    <Textarea id="application-notes" className="min-h-24" placeholder="Notes" value={applicationForm.notes} onChange={(event) => setApplicationForm((current) => ({ ...current, notes: event.target.value }))} />
                  </div>
                  <Button type="submit" disabled={createApplication.isPending}>
                    {createApplication.isPending || updateApplication.isPending ? "Saving..." : applicationForm.id ? "Update Application" : "Add Application"}
                  </Button>
                  {applicationForm.id ? (
                    <Button type="button" variant="outline" onClick={resetApplicationForm}>
                      Cancel Edit
                    </Button>
                  ) : null}
                </form>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Applications Board</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-wrap gap-3 items-center">
                <Label className="text-muted-foreground" htmlFor="status-filter">
                  Status Filter
                </Label>
                <Select value={selectedStatus} onValueChange={(value) => setSelectedStatus(value as "All" | ApplicationStatus)}>
                  <SelectTrigger id="status-filter" className="w-[180px]">
                    <SelectValue placeholder="Filter by status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All</SelectItem>
                    {APPLICATION_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {status}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <KanbanBoard applications={filteredApplications} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Applications List</CardTitle>
            </CardHeader>
            <CardContent>
              {applicationsQuery.isLoading ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading applications...</div>
              ) : applicationsQuery.error ? (
                <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load applications.</div>
              ) : filteredApplications.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">No applications found.</div>
              ) : (
                <div className="grid gap-3">
                  {filteredApplications.map((application) => (
                    <div key={application.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <div className="text-lg font-semibold text-foreground">{application.company}</div>
                          <div className="text-sm text-muted-foreground">{application.role}</div>
                          <div className="text-sm text-muted-foreground">Recruiter: {application.recruiter?.name ?? "Unassigned"}</div>
                          {application.notes ? <div className="mt-2 text-sm text-muted-foreground">{application.notes}</div> : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value={application.status}
                            onValueChange={(value) => {
                              void handleStatusChange(application.id, application.company, value as ApplicationStatus);
                            }}
                          >
                            <SelectTrigger className="w-[160px]">
                              <SelectValue placeholder="Update status" />
                            </SelectTrigger>
                            <SelectContent>
                              {APPLICATION_STATUSES.map((status) => (
                                <SelectItem key={status} value={status}>
                                  {status}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            variant="outline"
                            onClick={() => {
                              handleEditApplication(application);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="destructive"
                            onClick={() => {
                              void handleDeleteApplication(application.id, application.company);
                            }}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "leads" ? (
        <Card>
          <CardHeader>
            <CardTitle>Job Leads & Fit Scores</CardTitle>
          </CardHeader>
          <CardContent>
            <JobLeadsOverview />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "apply" ? (
        <Card>
          <CardHeader>
            <CardTitle>Apply Sessions</CardTitle>
          </CardHeader>
          <CardContent>
            <ApplySessionsOverview />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "outreach" ? (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Upcoming Follow-ups</CardTitle>
              </CardHeader>
              <CardContent>
                <UpcomingFollowups />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Recruiter Responses</CardTitle>
              </CardHeader>
              <CardContent>
                <RecruiterResponsesOverview />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Email Templates Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <EmailTemplatesOverview />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "ai" ? (
        <Card>
          <CardHeader>
            <CardTitle>AI Assistant</CardTitle>
          </CardHeader>
          <CardContent>
            <AiAssistant />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "candidate-memory" ? (
        <Card>
          <CardHeader>
            <CardTitle>Candidate Memory</CardTitle>
          </CardHeader>
          <CardContent>
            <CandidateMemoryEditor />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
