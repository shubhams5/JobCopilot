export function buildExtractPrompt(args: {
  jobTitle?: string;
  companyName?: string;
  jobDescription: string;
  source: string;
}) {
  return `Extract structured fields from this job description.

Source: ${args.source}
Job title: ${args.jobTitle ?? 'Unknown'}
Company: ${args.companyName ?? 'Unknown'}

Job description:
${args.jobDescription}

Respond with a JSON object using exactly these keys:
{
  "summary": "2-4 sentence human-readable overview",
  "requiredSkills": ["string"],
  "preferredSkills": ["string"],
  "responsibilities": ["string"],
  "yearsOfExperience": "string or null",
  "education": "string or null",
  "location": "string or null",
  "salary": "string or null",
  "employmentType": "string or null",
  "technologies": ["string"]
}

Rules:
- Use empty arrays when unknown; use null for unknown scalar strings.
- Do not invent salary or experience if not stated.
- Keep skills and technologies short and specific.`;
}

export function buildAnalyzePrompt(args: {
  jobTitle?: string;
  companyName?: string;
  jobDescription: string;
  source: string;
  candidateContext: string;
}) {
  return `Analyze this job description for a candidate and return structured JSON.

Source: ${args.source}
Job title: ${args.jobTitle ?? 'Unknown'}
Company: ${args.companyName ?? 'Unknown'}

Job description:
${args.jobDescription}

Candidate profile:
${args.candidateContext}

Respond with a JSON object using exactly these keys:
{
  "summary": "2-4 sentence human-readable overview",
  "requiredSkills": ["string"],
  "preferredSkills": ["string"],
  "responsibilities": ["string"],
  "yearsOfExperience": "string or null",
  "education": "string or null",
  "location": "string or null",
  "salary": "string or null",
  "employmentType": "string or null",
  "technologies": ["string"],
  "fitScore": 0,
  "missingSkills": ["string"],
  "strengths": ["string"],
  "recommendation": "Apply"
}

Rules:
- fitScore is an integer from 0 to 100 based on Candidate profile vs JD.
- recommendation must be exactly one of: Apply, Maybe, Skip.
- missingSkills = required skills the candidate appears to lack.
- strengths = candidate strengths that match the JD.
- Use empty arrays when unknown; use null for unknown scalar strings.
- Do not invent salary or experience if not stated.`;
}
