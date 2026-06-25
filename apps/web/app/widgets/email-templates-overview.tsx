"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFeedback } from "@/components/ui/feedback-provider";
import { getErrorMessage, useApplications, useCreateEmailTemplate, useDeleteEmailTemplate, useEmailTemplates, useSendEmailTemplate, useSentEmails, useUpdateEmailTemplate, type EmailAttachmentInput } from "./api";

const NO_APPLICATION = "__none__";

export default function EmailTemplatesOverview() {
  const { data, isLoading, error } = useEmailTemplates();
  const sentEmailsQuery = useSentEmails();
  const applicationsQuery = useApplications();
  const createTemplate = useCreateEmailTemplate();
  const updateTemplate = useUpdateEmailTemplate();
  const deleteTemplate = useDeleteEmailTemplate();
  const sendTemplate = useSendEmailTemplate();
  const { toast, confirm } = useFeedback();
  const templates = data ?? [];
  const sentEmails = sentEmailsQuery.data ?? [];
  const applications = applicationsQuery.data ?? [];
  const defaultTemplateId = templates[0]?.id ?? "";

  const [templateForm, setTemplateForm] = useState({
    id: "",
    name: "",
    subject: "",
    body: "",
    description: "",
  });
  const [sendForm, setSendForm] = useState({
    templateId: "",
    to: "",
    applicationId: NO_APPLICATION,
    company: "",
    role: "",
    name: "",
  });
  const [resumeAttachment, setResumeAttachment] = useState<EmailAttachmentInput | null>(null);

  const activeTemplateId = sendForm.templateId || defaultTemplateId;
  const selectedTemplate = useMemo(() => templates.find((template) => template.id === activeTemplateId), [templates, activeTemplateId]);
  const selectedApplication = useMemo(() => applications.find((application) => application.id === sendForm.applicationId), [applications, sendForm.applicationId]);

  const previewSubject = useMemo(() => {
    if (!selectedTemplate) {
      return "";
    }

    return renderPlaceholders(selectedTemplate.subject, selectedApplication, sendForm);
  }, [selectedApplication, selectedTemplate, sendForm]);

  const previewBody = useMemo(() => {
    if (!selectedTemplate) {
      return "";
    }

    return renderPlaceholders(selectedTemplate.body, selectedApplication, sendForm);
  }, [selectedApplication, selectedTemplate, sendForm]);

  async function handleCreateTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      name: templateForm.name,
      subject: templateForm.subject,
      body: templateForm.body,
      description: templateForm.description || undefined,
    };

    try {
      const createdTemplate = templateForm.id ? await updateTemplate.mutateAsync({ id: templateForm.id, payload }) : await createTemplate.mutateAsync(payload);

      setTemplateForm({ id: "", name: "", subject: "", body: "", description: "" });
      setSendForm((current) => ({ ...current, templateId: createdTemplate.id }));
      toast({
        title: templateForm.id ? "Template updated" : "Template created",
        description: `${createdTemplate.name} is ready to use.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not save template",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  async function handleSendTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!activeTemplateId) {
      return;
    }

    try {
      await sendTemplate.mutateAsync({
        id: activeTemplateId,
        payload: {
          to: sendForm.to,
          applicationId: sendForm.applicationId !== NO_APPLICATION ? sendForm.applicationId : undefined,
          placeholders:
            sendForm.company || sendForm.role || sendForm.name
              ? {
                  company: sendForm.company || undefined,
                  role: sendForm.role || undefined,
                  name: sendForm.name || undefined,
                }
              : undefined,
          attachments: resumeAttachment ? [resumeAttachment] : undefined,
        },
      });

      setSendForm({
        templateId: sendForm.templateId,
        to: "",
        applicationId: NO_APPLICATION,
        company: "",
        role: "",
        name: "",
      });
      setResumeAttachment(null);
      toast({
        title: "Email sent",
        description: `Template was sent to ${sendForm.to}.`,
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not send email",
        description: getErrorMessage(error, "Check SMTP settings and try again."),
        variant: "error",
      });
    }
  }

  async function handleResumeChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      setResumeAttachment(null);
      return;
    }

    const content = await readFileAsDataUrl(file);
    setResumeAttachment({
      filename: file.name,
      content,
      contentType: file.type || undefined,
    });
  }

  function handleEditTemplate(template: (typeof templates)[number]) {
    setTemplateForm({
      id: template.id,
      name: template.name,
      subject: template.subject,
      body: template.body,
      description: template.description ?? "",
    });
  }

  function resetTemplateForm() {
    setTemplateForm({ id: "", name: "", subject: "", body: "", description: "" });
  }

  async function handleDeleteTemplate(id: string, name: string) {
    const confirmed = await confirm({
      title: "Delete email template?",
      description: `This will permanently remove ${name}.`,
      confirmLabel: "Delete",
      variant: "destructive",
    });

    if (!confirmed) {
      return;
    }

    try {
      await deleteTemplate.mutateAsync(id);
      toast({
        title: "Template deleted",
        description: `${name} was removed.`,
        variant: "success",
      });

      if (templateForm.id === id) {
        resetTemplateForm();
      }
    } catch (error) {
      toast({
        title: "Could not delete template",
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-4">
      {isLoading ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-muted-foreground">Loading...</div>
      ) : error ? (
        <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-destructive">Error loading data</div>
      ) : (
        <div className="grid gap-4">
          <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">Total Templates: {templates.length}</div>

          <form className="grid gap-2 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleCreateTemplate}>
            <div className="grid gap-2">
              <Label htmlFor="template-name">Template Name</Label>
              <Input id="template-name" placeholder="Template name" value={templateForm.name} onChange={(event) => setTemplateForm((current) => ({ ...current, name: event.target.value }))} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="template-subject">Subject</Label>
              <Input id="template-subject" placeholder="Subject" value={templateForm.subject} onChange={(event) => setTemplateForm((current) => ({ ...current, subject: event.target.value }))} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="template-body">Body</Label>
              <Textarea id="template-body" className="min-h-24" placeholder="Body" value={templateForm.body} onChange={(event) => setTemplateForm((current) => ({ ...current, body: event.target.value }))} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="template-description">Description</Label>
              <Input id="template-description" placeholder="Description" value={templateForm.description} onChange={(event) => setTemplateForm((current) => ({ ...current, description: event.target.value }))} />
            </div>
            <Button type="submit" disabled={createTemplate.isPending}>
              {createTemplate.isPending || updateTemplate.isPending ? "Saving..." : templateForm.id ? "Update Template" : "Create Template"}
            </Button>
            {templateForm.id ? (
              <Button type="button" variant="outline" onClick={resetTemplateForm}>
                Cancel Edit
              </Button>
            ) : null}
          </form>

          <form className="grid gap-2 rounded-xl border border-border bg-background/50 p-4" onSubmit={handleSendTemplate}>
            <div className="grid gap-2">
              <Label htmlFor="send-template">Template</Label>
              <Select value={activeTemplateId} onValueChange={(value) => setSendForm((current) => ({ ...current, templateId: value }))} disabled={templates.length === 0}>
                <SelectTrigger id="send-template">
                  <SelectValue placeholder="Select template" />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="send-template-recipient">Recipient Email</Label>
              <Input id="send-template-recipient" placeholder="Recipient email" type="email" value={sendForm.to} onChange={(event) => setSendForm((current) => ({ ...current, to: event.target.value }))} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="send-template-application">Application Context</Label>
              <Select value={sendForm.applicationId} onValueChange={(value) => setSendForm((current) => ({ ...current, applicationId: value }))}>
                <SelectTrigger id="send-template-application">
                  <SelectValue placeholder="Select application" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_APPLICATION}>No linked application</SelectItem>
                  {applications.map((application) => (
                    <SelectItem key={application.id} value={application.id}>
                      {application.company} - {application.role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="send-template-company">Placeholder: Company</Label>
                <Input id="send-template-company" placeholder="Acme Corp" value={sendForm.company} onChange={(event) => setSendForm((current) => ({ ...current, company: event.target.value }))} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="send-template-role">Placeholder: Role</Label>
                <Input id="send-template-role" placeholder="Backend Engineer" value={sendForm.role} onChange={(event) => setSendForm((current) => ({ ...current, role: event.target.value }))} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="send-template-name">Placeholder: Name</Label>
                <Input id="send-template-name" placeholder="Jane Recruiter" value={sendForm.name} onChange={(event) => setSendForm((current) => ({ ...current, name: event.target.value }))} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="send-template-resume">Resume Attachment</Label>
              <Input id="send-template-resume" type="file" accept=".pdf,.doc,.docx" onChange={handleResumeChange} />
              {resumeAttachment ? <div className="text-xs text-muted-foreground">Attached: {resumeAttachment.filename}</div> : null}
            </div>
            {selectedTemplate ? (
              <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
                <div className="font-medium">{previewSubject}</div>
                <div className="mt-1 whitespace-pre-wrap text-muted-foreground">{previewBody}</div>
              </div>
            ) : null}
            <Button type="submit" disabled={templates.length === 0 || sendTemplate.isPending}>
              {sendTemplate.isPending ? "Sending..." : "Send Email"}
            </Button>
          </form>

          <div className="grid gap-2">
            {templates.map((template) => (
              <div key={template.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                <div className="font-medium">{template.name}</div>
                <div className="text-sm text-muted-foreground">{template.subject}</div>
                {template.description ? <div className="text-xs text-muted-foreground">{template.description}</div> : null}
                <div className="mt-3 flex gap-2">
                  <Button type="button" variant="outline" onClick={() => handleEditTemplate(template)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      void handleDeleteTemplate(template.id, template.name);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-2 rounded-xl border border-border bg-background/50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium">Recent Sent Emails</div>
                <div className="text-sm text-muted-foreground">Latest email deliveries recorded by the backend.</div>
              </div>
              <div className="text-xs text-muted-foreground">Showing {sentEmails.length}</div>
            </div>

            {sentEmailsQuery.isLoading ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">Loading sent email history...</div>
            ) : sentEmailsQuery.error ? (
              <div className="rounded-xl border border-dashed border-destructive/40 bg-destructive/5 px-4 py-8 text-center text-sm text-destructive">Could not load sent email history.</div>
            ) : sentEmails.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">No sent emails recorded yet.</div>
            ) : (
              <div className="grid gap-3">
                {sentEmails.map((sentEmail) => (
                  <div key={sentEmail.id} className="rounded-xl border border-border bg-background/60 p-4 shadow-sm">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-1">
                        <div className="font-medium">{sentEmail.subject}</div>
                        <div className="text-sm text-muted-foreground">To: {sentEmail.recipientEmail}</div>
                        <div className="text-sm text-muted-foreground">{sentEmail.company && sentEmail.role ? `${sentEmail.company} - ${sentEmail.role}` : (sentEmail.templateName ?? "Direct send")}</div>
                        {sentEmail.recruiterName ? <div className="text-xs text-muted-foreground">Recruiter: {sentEmail.recruiterName}</div> : null}
                        <div className="text-xs text-muted-foreground">Sent {new Date(sentEmail.sentAt).toLocaleString()}</div>
                        {sentEmail.attachments.length > 0 ? <div className="text-xs text-muted-foreground">Attachments: {sentEmail.attachments.map((attachment) => attachment.filename).join(", ")}</div> : null}
                      </div>
                      <div className="max-w-xl text-sm text-muted-foreground">
                        <div className="line-clamp-4 whitespace-pre-wrap">{sentEmail.body}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function renderPlaceholders(template: string, application: { company: string; role: string; recruiter?: { name?: string } | null } | undefined, form: { company: string; role: string; name: string }) {
  const placeholderValues = {
    company: form.company || application?.company || "",
    role: form.role || application?.role || "",
    name: form.name || application?.recruiter?.name || "",
  };

  return template.replace(/\{(company|role|name)\}/gi, (_match, key) => {
    const normalizedKey = key.toLowerCase() as keyof typeof placeholderValues;
    return placeholderValues[normalizedKey] ?? "";
  });
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not read file"));
        return;
      }

      resolve(reader.result);
    };

    reader.onerror = () => {
      reject(new Error("Could not read file"));
    };

    reader.readAsDataURL(file);
  });
}
