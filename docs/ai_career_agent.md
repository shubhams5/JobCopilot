Implement the AI Career Agent.

Goal:

JobCopilot should behave like an AI Career Operating System rather than a collection of AI endpoints.

Current modules already exist:

- Candidate Memory
- Applications
- Recruiters
- Job Leads
- AI Service
- Follow-ups
- Apply Sessions

Create an orchestration layer called Career Agent.

Responsibilities:

1. Accept high-level goals.

Examples:

"Find Backend jobs in Pune"

"Prepare this application"

"Help me switch jobs"

"Review today's opportunities"

2. Plan tasks.

Break requests into workflows.

Examples:

Search Jobs

↓

Analyze Jobs

↓

Score Jobs

↓

Recommend

↓

Prepare Resume

↓

Generate Cover Letter

↓

Generate Screening Answers

↓

Launch Apply Session

3. Build reusable Tool interface.

Agent should call existing services instead of duplicating logic.

Tools include:

- Candidate Memory
- Applications
- Recruiters
- Job Analysis
- Resume
- AI
- Apply Engine
- Browser
- Follow-up

4. Implement Agent Memory.

Remember:

- Preferred roles
- Preferred companies
- Skills to improve
- Previously rejected companies
- Recent applications
- Previous AI decisions

5. Recommendation Engine.

Generate:

- Jobs worth applying
- Resume improvements
- Skill gaps
- Interview preparation
- Follow-up suggestions

6. Daily Career Summary.

Generate:

- New matching jobs
- Pending applications
- Follow-ups due
- Recruiter replies
- Interview reminders

7. Future-ready architecture.

Agent should support multiple specialized agents later.

Examples:
Job Discovery Agent
Application Agent
Resume Agent
Interview Agent
Career Advisor Agent

Current implementation should focus on orchestration.

Do not duplicate business logic.

Reuse existing modules.

Design for future extensibility.
