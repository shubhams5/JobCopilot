# JobCopilot – Requirements & Roadmap

## Overview
JobCopilot is a personal job application management system designed to track applications, automate follow-ups, and assist users with AI-powered communication and preparation.

## Current Repository Status
The current checked-in repository includes the core API, web dashboard, browser capture extension, shared DTO definitions, local Docker infrastructure, and placeholder `types` and `utils` packages. Application tracking, recruiter management, email templates, follow-up automation, email sending, AI drafting, job summaries, and resume review are implemented. The next major roadmap item is the agent workflow: discover jobs, score fit, assist with form filling, track recruiter responses, and suggest next actions.

---

# Phase 1 – MVP (Core Features)

## 1. Application Management
- Create application (company, role, status)
- Update application status
- Delete application
- View list of applications
- Filter by status
- Sort by date

### Status Flow
- Applied
- HR Screening
- Interview
- Offer
- Rejected

---

## 2. Recruiter Management
- Add recruiter
- Link recruiter to application
- View recruiter details
- Store recruiter notes

---

## 3. Email Templates
- Create and store templates
- Types:
  - Cold outreach
  - Follow-up
  - Thank you email
- Dynamic placeholders:
  - {company}
  - {role}
  - {name}

---

## 4. Email Sending (Basic)
- Send email manually
- Attach resume
- Save sent emails

---

## 5. UI (Frontend)
- Applications table view
- Status filter dropdown
- Basic dashboard (counts)

---

# Phase 2 – Automation

## 1. Follow-up Automation
- Schedule follow-ups
- Auto-send after X days
- Mark follow-up as sent

---

## 2. Background Jobs
- Queue system (BullMQ)
- Worker for sending emails
- Retry mechanism

---

## 3. Status Automation
- Update status based on reply
- Trigger follow-ups if no response

---

# Phase 3 – AI Features

## 1. Email Generator
- Generate cold outreach emails
- Generate follow-up emails
- Tone selection (formal, casual)

---

## 2. Resume Matching
- Paste job description
- Extract keywords
- Suggest improvements

---

## 3. Job Summary
- Summarize job descriptions
- Highlight required skills

---

# Phase 4 – UX Improvements

## 1. Dashboard
- Total applications
- Response rate
- Interview rate
- Offer rate

---

## 2. Search & Filters
- Search by company
- Filter by status/date

---

## 3. Notes System
- Add notes per application
- Timeline view

---

# Phase 5 – Advanced Features

## 1. Chrome Extension
- Save jobs from LinkedIn
- Auto-fill job details

---

## 2. Resume Versioning
- Upload multiple resumes
- Tag by role (backend, frontend, etc.)

---

## 3. Recruiter CRM
- Track conversations
- History per recruiter

---

# Future Enhancements

## AI Enhancements
- Interview question generator
- System design prep assistant
- Personalized job recommendations

---

## Integrations
- Gmail / Outlook sync
- LinkedIn integration
- Calendar sync for interviews

---

## Analytics
- Application success rate
- Best-performing resume tracking
- Time-to-offer metrics

---

## Collaboration (Optional)
- Share applications with mentors
- Feedback system

---

# Technical Considerations

## Architecture
- Monorepo (pnpm + turborepo)
- Apps:
  - Web (Next.js)
  - API (NestJS)
  - Browser extension
- Shared packages:
  - DTOs
  - Types (scaffold)
  - Utils (scaffold)
  - UI (planned)

---

## Backend
- NestJS
- PostgreSQL
- TypeORM
- BullMQ for jobs

---

## Frontend
- Next.js (App Router)
- Tailwind
- Zustand / React Query

---

## AI Layer
- OpenAI or open-source LLM

---

# Development Strategy

## Priority Order
1. Applications CRUD
2. Recruiter linking
3. Email templates
4. Basic UI
5. Follow-up automation
6. AI features

---

## Principles
- Keep MVP simple
- Avoid over-engineering early
- Build end-to-end features
- Focus on usability

---

# Final Goal
A centralized system that:
- Tracks job applications
- Automates communication
- Improves response rate
- Assists with preparation using AI

