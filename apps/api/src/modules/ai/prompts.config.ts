type Tone = 'formal' | 'casual';

function toneInstruction(tone?: Tone) {
  if (!tone) {
    return 'Use a professional tone.';
  }

  return tone === 'casual'
    ? 'Use a friendly but still professional casual tone.'
    : 'Use a polished formal tone.';
}

export const prompts = {
  outreach: (company: string, role: string, tone?: Tone) =>
    `Write an outreach email to apply for the ${role} position at ${company}. ${toneInstruction(tone)} Return only the email body.`,
  followUp: (company: string, role: string, tone?: Tone) =>
    `Write a follow-up email regarding my application for the ${role} position at ${company}. ${toneInstruction(tone)} Return only the email body.`,
  summarizeJob: (description: string) =>
    `Summarize the following job description in 3 concise bullet points and then list the key required skills:\n${description}`,
  resume: (resume: string, job: string) =>
    `Suggest improvements for this resume to better fit the following job description. First extract the important keywords from the job description, then provide concrete resume improvement suggestions.\nResume:\n${resume}\nJob Description:\n${job}`,
};
