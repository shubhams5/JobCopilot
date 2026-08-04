import { matchLexiconField, isCoverLetterField, isResumeField } from './field-lexicon';

describe('field-lexicon', () => {
  const candidate = {
    fullName: 'Alex Developer',
    email: 'alex@example.com',
    phone: '+919999999999',
    currentCompany: 'Acme',
    currentDesignation: 'Backend Engineer',
    totalExperienceMonths: 48,
    noticePeriodDays: 30,
    expectedCTC: 25,
    linkedinUrl: 'https://linkedin.com/in/alex',
    screeningAnswers: {
      'Notice Period': '30 days',
    },
  };

  it('maps common labels to candidate memory', () => {
    expect(matchLexiconField('Full Name', candidate)?.value).toBe('Alex Developer');
    expect(matchLexiconField('Email Address', candidate)?.value).toBe(
      'alex@example.com',
    );
    expect(matchLexiconField('Current Employer', candidate)?.value).toBe('Acme');
    expect(matchLexiconField('Years of Experience', candidate)?.value).toBe(
      '4',
    );
    expect(matchLexiconField('Notice Period', candidate)?.value).toBe(
      '30 days',
    );
  });

  it('detects cover letter and resume fields', () => {
    expect(isCoverLetterField('Cover Letter')).toBe(true);
    expect(isResumeField('Upload Resume', 'file')).toBe(true);
    expect(isResumeField('CV', 'text')).toBe(true);
  });
});
