# Graph Report - apps/web  (2026-10-11)

## Corpus Check
- Corpus is ~38,584 words - fits in a single context window. You may not need a graph.

## Summary
- 319 nodes · 660 edges · 17 communities (16 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Web Code 0|Web Code 0]]
- [[_COMMUNITY_Web Code 1|Web Code 1]]
- [[_COMMUNITY_Web Code 2|Web Code 2]]
- [[_COMMUNITY_Web Code 3|Web Code 3]]
- [[_COMMUNITY_Web Code 4|Web Code 4]]
- [[_COMMUNITY_Web Code 5|Web Code 5]]
- [[_COMMUNITY_Web Code 6|Web Code 6]]
- [[_COMMUNITY_Web Code 7|Web Code 7]]
- [[_COMMUNITY_Web Code 8|Web Code 8]]
- [[_COMMUNITY_Web Code 9|Web Code 9]]
- [[_COMMUNITY_Web Code 10|Web Code 10]]
- [[_COMMUNITY_Web Code 11|Web Code 11]]
- [[_COMMUNITY_Web Code 12|Web Code 12]]
- [[_COMMUNITY_Web Code 13|Web Code 13]]
- [[_COMMUNITY_Web Code 14|Web Code 14]]

## God Nodes (most connected - your core abstractions)
1. `cn()` - 38 edges
2. `useFeedback()` - 17 edges
3. `compilerOptions` - 16 edges
4. `useApplications()` - 13 edges
5. `Button()` - 13 edges
6. `ApplySessionsOverview()` - 12 edges
7. `Input()` - 10 edges
8. `Label()` - 10 edges
9. `SelectTrigger()` - 10 edges
10. `SelectContent()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `Dashboard()` --calls--> `useFeedback()`  [EXTRACTED]
  app/dashboard.tsx → components/ui/feedback-provider.tsx
- `ApplySessionsOverview()` --calls--> `useFeedback()`  [EXTRACTED]
  app/widgets/apply-sessions-overview.tsx → components/ui/feedback-provider.tsx
- `CandidateMemoryEditor()` --calls--> `useFeedback()`  [EXTRACTED]
  app/widgets/candidate-memory.tsx → components/ui/feedback-provider.tsx
- `EmailTemplatesOverview()` --calls--> `useFeedback()`  [EXTRACTED]
  app/widgets/email-templates-overview.tsx → components/ui/feedback-provider.tsx
- `JobLeadsOverview()` --calls--> `useFeedback()`  [EXTRACTED]
  app/widgets/job-leads-overview.tsx → components/ui/feedback-provider.tsx

## Communities (17 total, 1 thin omitted)

### Community 0 - "Web Code 0"
Cohesion: 0.07
Nodes (41): Dashboard(), DASHBOARD_TABS, DashboardTab, statusCardStyles, columns, ModeToggle(), cn(), Card() (+33 more)

### Community 1 - "Web Code 1"
Cohesion: 0.05
Nodes (36): AiHealth, ApplySession, ApplySessionItem, ApplySessionItemStatus, ApplySessionStatus, CandidateMemoryRecord, CreateApplicationInput, CreateApplySessionInput (+28 more)

### Community 2 - "Web Code 2"
Cohesion: 0.06
Nodes (33): dependencies, autoprefixer, class-variance-authority, clsx, lucide-react, next, next-themes, postcss (+25 more)

### Community 3 - "Web Code 3"
Cohesion: 0.09
Nodes (21): FitScore, FitScoreCriteriaInput, JOB_LEAD_SOURCES, JOB_LEAD_STATUSES, JobLead, JobLeadSource, JobLeadStatus, useCreateJobLead() (+13 more)

### Community 4 - "Web Code 4"
Cohesion: 0.10
Nodes (16): geistMono, geistSans, metadata, queryClient, ThemeProvider(), Button(), buttonVariants, ConfirmOptions (+8 more)

### Community 5 - "Web Code 5"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 6 - "Web Code 6"
Cohesion: 0.18
Nodes (18): useFeedback(), AiAssistant(), EmailDraftType, AiTone, getErrorMessage(), useAiHealth(), useApplications(), useCancelFollowup() (+10 more)

### Community 7 - "Web Code 7"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 8 - "Web Code 8"
Cohesion: 0.12
Nodes (12): APPLY_RELEVANCE_MODES, APPLY_SESSION_MODES, APPLY_SESSION_SOURCES, ApplyFieldAnswer, ApplyRelevanceMode, ApplySessionMode, ApplySessionSource, getApplySessionEventsUrl() (+4 more)

### Community 9 - "Web Code 9"
Cohesion: 0.15
Nodes (11): Select(), SelectValue(), CandidateMemory, UpdateCandidateMemoryInput, useCandidateMemory(), useImportCandidateMemoryResume(), usePatchCandidateMemory(), useSaveCandidateMemoryScreeningAnswer() (+3 more)

### Community 10 - "Web Code 10"
Cohesion: 0.22
Nodes (10): Input(), RECRUITER_RESPONSE_OUTCOMES, RECRUITER_RESPONSE_TYPES, RecruiterResponseOutcome, RecruiterResponseType, useCreateRecruiterResponse(), useRecruiterResponses(), useRecruiters() (+2 more)

### Community 11 - "Web Code 11"
Cohesion: 0.29
Nodes (8): EmailAttachmentInput, useCreateEmailTemplate(), useDeleteEmailTemplate(), useEmailTemplates(), useSendEmailTemplate(), useSentEmails(), useUpdateEmailTemplate(), EmailTemplatesOverview()

### Community 12 - "Web Code 12"
Cohesion: 0.22
Nodes (9): useApplySessions(), useCancelApplySession(), useCreateApplySession(), useDeleteApplySession(), useResumeApplySession(), useReviewApplySession(), useSubmitApplySession(), ApplySessionsOverview() (+1 more)

### Community 13 - "Web Code 13"
Cohesion: 0.67
Nodes (3): useNextActions(), actionStyles, NextActionsOverview()

## Knowledge Gaps
- **131 isolated node(s):** `$schema`, `style`, `rsc`, `tsx`, `config` (+126 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `cn()` connect `Web Code 0` to `Web Code 10`, `Web Code 4`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Why does `useFeedback()` connect `Web Code 6` to `Web Code 0`, `Web Code 3`, `Web Code 4`, `Web Code 8`, `Web Code 9`, `Web Code 10`, `Web Code 11`, `Web Code 12`?**
  _High betweenness centrality (0.009) - this node is a cross-community bridge._
- **What connects `$schema`, `style`, `rsc` to the rest of the system?**
  _131 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Web Code 0` be split into smaller, more focused modules?**
  _Cohesion score 0.06836055656382335 - nodes in this community are weakly interconnected._
- **Should `Web Code 1` be split into smaller, more focused modules?**
  _Cohesion score 0.05128205128205128 - nodes in this community are weakly interconnected._
- **Should `Web Code 2` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._
- **Should `Web Code 3` be split into smaller, more focused modules?**
  _Cohesion score 0.09116809116809117 - nodes in this community are weakly interconnected._

Scope note: structural code extraction only. Documents and images were not semantically extracted.
