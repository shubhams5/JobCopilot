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
import ApplySessionsOverview from "./widgets/apply-sessions-overview";
import JobLeadsOverview from "./widgets/job-leads-overview";
import CandidateMemoryEditor from "./widgets/candidate-memory";
import SettingsOverview from "./widgets/settings-overview";
import { ModeToggle } from "@/components/mode-toggle";
import {
  APPLICATION_STATUSES,
  getErrorMessage,
  type ApplicationStatus,
  useApplications,
  useCreateApplication,
  useDeleteApplication,
  useUpdateApplication,
} from "./widgets/api";

const DASHBOARD_TABS = [
  { id: "find-jobs", label: "Find Jobs" },
  { id: "my-profile", label: "My Profile" },
  { id: "applications", label: "Applications" },
  { id: "settings", label: "Settings" },
] as const;

type DashboardTab = (typeof DASHBOARD_TABS)[number]["id"];

export default function Dashboard() {
  const createApplication = useCreateApplication();
  const updateApplication = useUpdateApplication();
  const deleteApplication = useDeleteApplication();
  const { toast, confirm } = useFeedback();

  const [activeTab, setActiveTab] = useState<DashboardTab>("find-jobs");
  const [findJobsSection, setFindJobsSection] = useState<"queue" | "sessions">("queue");
  const [selectedStatus, setSelectedStatus] = useState<"All" | ApplicationStatus>("All");
  const [dueTodayOnly, setDueTodayOnly] = useState(false);
  const [applicationForm, setApplicationForm] = useState({
    id: "",
    company: "",
    role: "",
    status: "Applied" as ApplicationStatus,
    dueDate: "",
    notes: "",
  });

  const applicationsQuery = useApplications({ dueToday: dueTodayOnly });
  const applications = applicationsQuery.data ?? [];
  const filteredApplications =
    selectedStatus === "All"
      ? applications
      : applications.filter((application) => application.status === selectedStatus);

  async function handleApplicationSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const payload = {
      company: applicationForm.company,
      role: applicationForm.role,
      status: applicationForm.status,
      dueDate: applicationForm.dueDate || null,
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
          description: `${applicationForm.company} was added to your applications.`,
          variant: "success",
        });
      }

      setApplicationForm({
        id: "",
        company: "",
        role: "",
        status: "Applied",
        dueDate: "",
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

  async function handleDeleteApplication(id: string, company: string) {
    const confirmed = await confirm({
      title: "Delete application?",
      description: `This will permanently remove ${company} from your applications.`,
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
        description: `${company} was removed.`,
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
      dueDate: application.dueDate ? application.dueDate.slice(0, 10) : "",
      notes: application.notes ?? "",
    });
    setActiveTab("applications");
  }

  function resetApplicationForm() {
    setApplicationForm({
      id: "",
      company: "",
      role: "",
      status: "Applied",
      dueDate: "",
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
                  className={cn(
                    "min-h-10 rounded-full px-2 py-2 text-xs font-medium transition-colors md:min-h-0 md:px-4 md:text-sm md:whitespace-nowrap",
                    isActive
                      ? "bg-foreground text-background shadow-sm"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                  aria-current={isActive ? "page" : undefined}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {activeTab === "find-jobs" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={findJobsSection === "queue" ? "default" : "outline"}
              onClick={() => setFindJobsSection("queue")}
            >
              Ranked Job Queue
            </Button>
            <Button
              type="button"
              variant={findJobsSection === "sessions" ? "default" : "outline"}
              onClick={() => setFindJobsSection("sessions")}
            >
              Apply Sessions
            </Button>
          </div>

          {findJobsSection === "queue" ? (
            <Card>
              <CardHeader>
                <CardTitle>Find Jobs &amp; Ranked Queue</CardTitle>
              </CardHeader>
              <CardContent>
                <JobLeadsOverview />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Apply Sessions</CardTitle>
              </CardHeader>
              <CardContent>
                <ApplySessionsOverview />
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      {activeTab === "my-profile" ? (
        <Card>
          <CardHeader>
            <CardTitle>My Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <CandidateMemoryEditor />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "applications" ? (
        <div className="space-y-8">
          <Card>
            <CardHeader>
              <CardTitle>{applicationForm.id ? "Edit Application" : "Add Application"}</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="grid gap-3 md:grid-cols-2" onSubmit={handleApplicationSubmit}>
                <div className="grid gap-2">
                  <Label htmlFor="application-company">Company</Label>
                  <Input
                    id="application-company"
                    placeholder="Company"
                    value={applicationForm.company}
                    onChange={(event) => setApplicationForm((current) => ({ ...current, company: event.target.value }))}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="application-role">Role</Label>
                  <Input
                    id="application-role"
                    placeholder="Role"
                    value={applicationForm.role}
                    onChange={(event) => setApplicationForm((current) => ({ ...current, role: event.target.value }))}
                    required
                  />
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
                  <Label htmlFor="application-due-date">Due Date</Label>
                  <Input
                    id="application-due-date"
                    type="date"
                    value={applicationForm.dueDate}
                    onChange={(event) => setApplicationForm((current) => ({ ...current, dueDate: event.target.value }))}
                  />
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="application-notes">Notes</Label>
                  <Textarea
                    id="application-notes"
                    className="min-h-20"
                    placeholder="Notes"
                    value={applicationForm.notes}
                    onChange={(event) => setApplicationForm((current) => ({ ...current, notes: event.target.value }))}
                  />
                </div>
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  <Button type="submit" disabled={createApplication.isPending || updateApplication.isPending}>
                    {createApplication.isPending || updateApplication.isPending
                      ? "Saving..."
                      : applicationForm.id
                        ? "Update Application"
                        : "Add Application"}
                  </Button>
                  {applicationForm.id ? (
                    <Button type="button" variant="outline" onClick={resetApplicationForm}>
                      Cancel Edit
                    </Button>
                  ) : null}
                </div>
              </form>
            </CardContent>
          </Card>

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
                <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={dueTodayOnly}
                    onChange={(event) => setDueTodayOnly(event.target.checked)}
                  />
                  Due today
                </label>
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
                          {application.dueDate ? (
                            <div className="text-xs text-muted-foreground">Due: {application.dueDate.slice(0, 10)}</div>
                          ) : null}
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
                          <Button variant="outline" onClick={() => handleEditApplication(application)}>
                            Edit
                          </Button>
                          <Button variant="destructive" onClick={() => void handleDeleteApplication(application.id, application.company)}>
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

      {activeTab === "settings" ? (
        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
          </CardHeader>
          <CardContent>
            <SettingsOverview />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
