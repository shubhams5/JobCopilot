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
  RECRUITER_RESPONSE_OUTCOMES,
  RECRUITER_RESPONSE_TYPES,
  type RecruiterResponseOutcome,
  type RecruiterResponseType,
  useApplications,
  useCreateRecruiterResponse,
  useRecruiterResponses,
  useRecruiters,
  useSentEmails,
} from "./api";

const ALL_OUTCOMES = "__all_outcomes__";
const NO_RECRUITER = "__no_recruiter__";
const NO_SENT_EMAIL = "__no_sent_email__";

export default function RecruiterResponsesOverview() {
  const applicationsQuery = useApplications();
  const recruitersQuery = useRecruiters();
  const sentEmailsQuery = useSentEmails();
  const recruiterResponsesQuery = useRecruiterResponses({ limit: 25 });
  const createRecruiterResponse = useCreateRecruiterResponse();
  const { toast } = useFeedback();

  const applications = applicationsQuery.data ?? [];
  const recruiters = recruitersQuery.data ?? [];
  const sentEmails = sentEmailsQuery.data ?? [];
  const responses = recruiterResponsesQuery.data ?? [];

  const [outcomeFilter, setOutcomeFilter] = useState<typeof ALL_OUTCOMES | RecruiterResponseOutcome>(ALL_OUTCOMES);
  const [form, setForm] = useState({
    applicationId: "",
    recruiterId: NO_RECRUITER,
    sentEmailId: NO_SENT_EMAIL,
    responseType: "Email" as RecruiterResponseType,
    receivedAt: "",
    outcome: "Positive" as RecruiterResponseOutcome,
    notes: "",
  });

  const filteredResponses = useMemo(() => {
    if (outcomeFilter === ALL_OUTCOMES) {
      return responses;
    }

    return responses.filter((response) => response.outcome === outcomeFilter);
  }, [outcomeFilter, responses]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      await createRecruiterResponse.mutateAsync({
        applicationId: form.applicationId,
        recruiterId: form.recruiterId !== NO_RECRUITER ? form.recruiterId : undefined,
        sentEmailId: form.sentEmailId !== NO_SENT_EMAIL ? form.sentEmailId : undefined,
        responseType: form.responseType,
        receivedAt: new Date(form.receivedAt).toISOString(),
        outcome: form.outcome,
        notes: form.notes || undefined,
      });

      setForm({
        applicationId: "",
        recruiterId: NO_RECRUITER,
        sentEmailId: NO_SENT_EMAIL,
        responseType: "Email",
        receivedAt: "",
        outcome: "Positive",
        notes: "",
      });

      toast({
        title: "Recruiter response saved",
        description: "The response was linked to the application.",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save recruiter response",
        description: getErrorMessage(error, "Check the form details and try again."),
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-4">
      <form className="grid gap-3 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSubmit}>
        <div>
          <div className="font-medium">Log Recruiter Response</div>
          <div className="text-sm text-muted-foreground">Capture manual replies and link them to applications, recruiters, and sent emails.</div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="response-application">Application</Label>
            <Select value={form.applicationId} onValueChange={(value) => setForm((current) => ({ ...current, applicationId: value }))} required>
              <SelectTrigger id="response-application">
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
            <Label htmlFor="response-recruiter">Recruiter</Label>
            <Select value={form.recruiterId} onValueChange={(value) => setForm((current) => ({ ...current, recruiterId: value }))}>
              <SelectTrigger id="response-recruiter">
                <SelectValue placeholder="Use application recruiter" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_RECRUITER}>Use application recruiter</SelectItem>
                {recruiters.map((recruiter) => (
                  <SelectItem key={recruiter.id} value={recruiter.id}>
                    {recruiter.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="response-type">Response Type</Label>
            <Select value={form.responseType} onValueChange={(value) => setForm((current) => ({ ...current, responseType: value as RecruiterResponseType }))}>
              <SelectTrigger id="response-type">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {RECRUITER_RESPONSE_TYPES.map((responseType) => (
                  <SelectItem key={responseType} value={responseType}>
                    {responseType}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="response-outcome">Outcome</Label>
            <Select value={form.outcome} onValueChange={(value) => setForm((current) => ({ ...current, outcome: value as RecruiterResponseOutcome }))}>
              <SelectTrigger id="response-outcome">
                <SelectValue placeholder="Select outcome" />
              </SelectTrigger>
              <SelectContent>
                {RECRUITER_RESPONSE_OUTCOMES.map((outcome) => (
                  <SelectItem key={outcome} value={outcome}>
                    {outcome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="response-received-at">Received At</Label>
            <Input id="response-received-at" type="datetime-local" value={form.receivedAt} onChange={(event) => setForm((current) => ({ ...current, receivedAt: event.target.value }))} required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="response-sent-email">Related Sent Email</Label>
          <Select value={form.sentEmailId} onValueChange={(value) => setForm((current) => ({ ...current, sentEmailId: value }))}>
            <SelectTrigger id="response-sent-email">
              <SelectValue placeholder="No related sent email" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_SENT_EMAIL}>No related sent email</SelectItem>
              {sentEmails.map((sentEmail) => (
                <SelectItem key={sentEmail.id} value={sentEmail.id}>
                  {sentEmail.subject} ({sentEmail.recipientEmail})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="response-notes">Notes</Label>
          <Textarea id="response-notes" className="min-h-20" placeholder="Paste or summarize the recruiter reply" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
        </div>
        <Button type="submit" disabled={createRecruiterResponse.isPending || applications.length === 0}>
          {createRecruiterResponse.isPending ? "Saving..." : "Save Response"}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="response-outcome-filter">Filter Outcome</Label>
        <Select value={outcomeFilter} onValueChange={(value) => setOutcomeFilter(value as typeof ALL_OUTCOMES | RecruiterResponseOutcome)}>
          <SelectTrigger id="response-outcome-filter" className="w-[220px]">
            <SelectValue placeholder="All outcomes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_OUTCOMES}>All outcomes</SelectItem>
            {RECRUITER_RESPONSE_OUTCOMES.map((outcome) => (
              <SelectItem key={outcome} value={outcome}>
                {outcome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {recruiterResponsesQuery.isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading recruiter responses...</div>
      ) : recruiterResponsesQuery.error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Failed to load recruiter responses.</div>
      ) : filteredResponses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No recruiter responses logged yet.</div>
      ) : (
        <ul className="grid gap-3">
          {filteredResponses.map((response) => (
            <li key={response.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
              <div className="font-medium text-foreground">
                {response.company} - {response.role}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {response.outcome} | {response.responseType} | {new Date(response.receivedAt).toLocaleString()}
                {response.recruiterName ? ` | ${response.recruiterName}` : ""}
                {response.sentEmailSubject ? ` | Re: ${response.sentEmailSubject}` : ""}
              </div>
              {response.notes ? <div className="mt-2 text-sm text-muted-foreground">{response.notes}</div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
