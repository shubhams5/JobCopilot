"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import { getErrorMessage, useApplications, useCancelFollowup, useCompleteFollowup, useCreateFollowup, useEmailTemplates, useFollowups, useSendFollowupNow } from "./api";

const NO_TEMPLATE = "__none__";

export default function UpcomingFollowups() {
  const applicationsQuery = useApplications();
  const templatesQuery = useEmailTemplates();
  const { data, isLoading, error } = useFollowups();
  const createFollowup = useCreateFollowup();
  const completeFollowup = useCompleteFollowup();
  const cancelFollowup = useCancelFollowup();
  const sendFollowupNow = useSendFollowupNow();
  const { toast, confirm } = useFeedback();
  const applications = applicationsQuery.data ?? [];
  const templates = templatesQuery.data ?? [];

  const [form, setForm] = useState({
    applicationId: "",
    templateId: "",
    scheduledAt: "",
    recipientEmail: "",
    notes: "",
  });

  const upcomingItems = useMemo(() => {
    return (data ?? []).map((item) => ({
      ...item,
      formattedDate: new Date(item.scheduledAt).toLocaleString(),
    }));
  }, [data]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      await createFollowup.mutateAsync({
        applicationId: form.applicationId,
        templateId: form.templateId && form.templateId !== NO_TEMPLATE ? form.templateId : undefined,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        recipientEmail: form.recipientEmail || undefined,
        notes: form.notes || undefined,
      });

      setForm({
        applicationId: "",
        templateId: NO_TEMPLATE,
        scheduledAt: "",
        recipientEmail: "",
        notes: "",
      });
      toast({
        title: "Follow-up scheduled",
        description: "The follow-up was added successfully.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not schedule follow-up",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleCompleteFollowup(id: string, company: string) {
    try {
      await completeFollowup.mutateAsync(id);
      toast({
        title: "Follow-up completed",
        description: `${company} was marked complete.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not complete follow-up",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleCancelFollowup(id: string, company: string) {
    const confirmed = await confirm({
      title: "Cancel follow-up?",
      description: `This will cancel the scheduled follow-up for ${company}.`,
      confirmLabel: "Cancel follow-up",
      variant: "destructive",
    });

    if (!confirmed) {
      return;
    }

    try {
      await cancelFollowup.mutateAsync(id);
      toast({
        title: "Follow-up cancelled",
        description: `${company} was cancelled successfully.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not cancel follow-up",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleSendNow(id: string, company: string, recipientEmail?: string) {
    try {
      await sendFollowupNow.mutateAsync(id);
      toast({
        title: "Follow-up sent",
        description: recipientEmail ? `Email sent to ${recipientEmail} for ${company}.` : `${company} was sent successfully.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not send follow-up",
        description: getErrorMessage(error, "Check template and recipient settings."),
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-4">
      <form className="mb-4 grid gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="followup-application">Application</Label>
          <Select value={form.applicationId} onValueChange={(value) => setForm((current) => ({ ...current, applicationId: value }))} required>
            <SelectTrigger id="followup-application">
              <SelectValue placeholder="Select application" />
            </SelectTrigger>
            <SelectContent>
              {applications.map((application) => (
                <SelectItem key={application.id} value={application.id}>
                  {application.company} - {application.role}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="followup-template">Email Template</Label>
          <Select value={form.templateId} onValueChange={(value) => setForm((current) => ({ ...current, templateId: value }))}>
            <SelectTrigger id="followup-template">
              <SelectValue placeholder="No template" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_TEMPLATE}>No template</SelectItem>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="followup-date">Schedule Time</Label>
          <Input id="followup-date" type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm((current) => ({ ...current, scheduledAt: event.target.value }))} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="followup-recipient">Recipient Email</Label>
          <Input id="followup-recipient" placeholder="Recipient email (optional)" type="email" value={form.recipientEmail} onChange={(event) => setForm((current) => ({ ...current, recipientEmail: event.target.value }))} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="followup-notes">Notes</Label>
          <Textarea id="followup-notes" className="min-h-20" placeholder="Notes (optional)" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
        </div>
        <Button type="submit" disabled={createFollowup.isPending || applications.length === 0}>
          {createFollowup.isPending ? "Scheduling..." : "Schedule Follow-up"}
        </Button>
      </form>
      {isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading...</div>
      ) : error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Error loading data</div>
      ) : (
        <ul className="grid gap-3">
          {upcomingItems.length > 0 ? (
            upcomingItems.map((item) => (
              <li key={item.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                <div className="font-medium text-foreground">
                  {item.company} - {item.formattedDate}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {item.status} | {item.templateName ? `Template: ${item.templateName}` : "No template"}
                  {item.recipientEmail ? ` | To: ${item.recipientEmail}` : ""}
                </div>
                {item.notes ? <div className="mt-2 text-sm text-muted-foreground">{item.notes}</div> : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={item.status !== "Scheduled" || completeFollowup.isPending}
                    onClick={() => {
                      void handleCompleteFollowup(item.id, item.company);
                    }}
                  >
                    Complete
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={item.status !== "Scheduled" || cancelFollowup.isPending}
                    onClick={() => {
                      void handleCancelFollowup(item.id, item.company);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={item.status !== "Scheduled" || sendFollowupNow.isPending}
                    onClick={() => {
                      void handleSendNow(item.id, item.company, item.recipientEmail);
                    }}
                  >
                    Send Now
                  </Button>
                </div>
              </li>
            ))
          ) : (
            <li className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No upcoming follow-ups</li>
          )}
        </ul>
      )}
    </div>
  );
}
