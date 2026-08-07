import { useCallback, useMemo, useState } from 'react';
import { apiRequest } from '../shared/api-client';
import type {
  ApplyFieldAnswer,
  AssistSessionView,
  JobPageMeta,
  MapFieldsResult,
  NormalizedField,
  ProgressStep,
} from '../shared/types';
import { detectFormFields, fillFormFields } from '../form/detect-fill';
import { mapSiteToApplySource } from '../sites/detect';

type Props = {
  job: JobPageMeta;
};

function confidenceFor(source: ApplyFieldAnswer['source']): number {
  if (source === 'memory' || source === 'lexicon') return 0.92;
  if (source === 'user') return 1;
  return 0.65;
}

function ProgressList({ steps }: { steps: ProgressStep[] }) {
  return (
    <ul className="jc-progress">
      {steps.map((step) => (
        <li key={step.id} data-status={step.status}>
          {step.status === 'done'
            ? '✓'
            : step.status === 'waiting'
              ? '…'
              : step.status === 'error'
                ? '!'
                : '○'}{' '}
          {step.label}
        </li>
      ))}
    </ul>
  );
}

export function JobCopilotWidget({ job }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [fields, setFields] = useState<NormalizedField[]>([]);
  const [answers, setAnswers] = useState<ApplyFieldAnswer[]>([]);
  const [coverLetter, setCoverLetter] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [reviewMode, setReviewMode] = useState(false);

  const updateStep = useCallback((id: string, status: ProgressStep['status'], label?: string) => {
    setSteps((current) => {
      const existing = current.find((s) => s.id === id);
      if (!existing) {
        return [...current, { id, label: label || id, status }];
      }
      return current.map((s) =>
        s.id === id ? { ...s, status, label: label || s.label } : s,
      );
    });
  }, []);

  const run = useCallback(
    async (label: string, fn: () => Promise<string>) => {
      setBusy(label);
      setError(null);
      setResult(null);
      try {
        const message = await fn();
        setResult(message);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const analyze = () =>
    run('analyze', async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        summary?: string;
        missingSkills?: string[];
        strengths?: string[];
      }>('/extension/analyze', {
        body: {
          jobTitle: job.title,
          companyName: job.company,
          jobDescription: job.description || `${job.title} at ${job.company}`,
          source: job.sourceLabel,
        },
      });
      return `Fit ${data.fitScore ?? '—'} · ${data.recommendation ?? 'Analyzed'}\n${data.summary ?? ''}`;
    });

  const fitScore = () =>
    run('fit', async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        missingSkills?: string[];
      }>('/extension/fit-score', {
        body: {
          jobTitle: job.title,
          companyName: job.company,
          jobDescription: job.description || `${job.title} at ${job.company}`,
          source: job.sourceLabel,
        },
      });
      const missing = data.missingSkills?.length
        ? `\nMissing: ${data.missingSkills.slice(0, 8).join(', ')}`
        : '';
      return `Fit score ${data.fitScore ?? '—'} · ${data.recommendation ?? ''}${missing}`;
    });

  const summarize = () =>
    run('summary', async () => {
      const data = await apiRequest<{ summary: string }>('/extension/summarize', {
        body: {
          description: job.description || `${job.title} at ${job.company}`,
        },
      });
      return data.summary;
    });

  const saveJob = () =>
    run('save', async () => {
      const data = await apiRequest<{ id: string }>('/extension/save-job', {
        body: {
          title: job.title,
          company: job.company,
          url: job.url,
          location: job.location,
          description: job.description,
          site: job.site,
        },
      });
      return `Saved job lead ${data.id}`;
    });

  const track = () =>
    run('track', async () => {
      const data = await apiRequest<{ id: string }>('/extension/track', {
        body: {
          company: job.company,
          role: job.title,
          jobLink: job.url,
          status: 'Applied',
          notes: 'Tracked from JobCopilot extension',
        },
      });
      return `Application tracked (${data.id})`;
    });

  const assistApply = () =>
    run('assist', async () => {
      setReviewMode(false);
      setSteps([
        { id: 'session', label: 'Assist session started', status: 'pending' },
        { id: 'detect', label: 'Detect application form', status: 'pending' },
        { id: 'map', label: 'Map answers from Candidate Memory / AI', status: 'pending' },
        { id: 'review', label: 'Waiting for review…', status: 'waiting' },
      ]);

      const session = await apiRequest<AssistSessionView>(
        '/extension/assist-sessions',
        {
          body: {
            source: mapSiteToApplySource(job.site),
            jobUrl: job.url,
            jobTitle: job.title,
            companyName: job.company,
            jobDescription: job.description,
          },
        },
      );
      setSessionId(session.id);
      updateStep('session', 'done', 'Assist session started');

      const detected = detectFormFields();
      setFields(detected);
      updateStep(
        'detect',
        detected.length ? 'done' : 'error',
        detected.length
          ? `Detected ${detected.length} fields`
          : 'No form fields found on this page',
      );
      if (!detected.length) {
        throw new Error('No application form fields detected on this page.');
      }

      const mapped = await apiRequest<MapFieldsResult>(
        `/extension/assist-sessions/${session.id}/fields`,
        { body: { fields: detected } },
      );

      const withConfidence: ApplyFieldAnswer[] = mapped.answers.map((a) => ({
        ...a,
        confidence: a.confidence ?? confidenceFor(a.source),
      }));
      setAnswers(withConfidence);
      setCoverLetter(mapped.coverLetter ?? '');
      updateStep('map', 'done', 'Suggestions ready');
      updateStep('review', 'waiting', 'Waiting for review…');
      setReviewMode(true);
      return `Mapped ${withConfidence.length} answers. Review before filling.`;
    });

  const confirmFill = () =>
    run('fill', async () => {
      if (!sessionId) throw new Error('No assist session');
      updateStep('review', 'done', 'Review confirmed');
      updateStep('fill', 'pending', 'Filling fields…');

      await apiRequest(`/extension/assist-sessions/${sessionId}/confirm-fill`, {
        body: {
          answers,
          coverLetter: coverLetter || undefined,
        },
      });

      const coverField = fields.find((f) =>
        /cover\s*letter/i.test(f.label + (f.name ?? '')),
      );
      const payload = answers.map((a) => {
        const field = fields.find((f) => f.id === a.fieldId);
        return {
          fieldId: a.fieldId,
          selector: field?.selector,
          value: a.value,
        };
      });
      if (coverLetter && coverField) {
        payload.push({
          fieldId: coverField.id,
          selector: coverField.selector,
          value: coverLetter,
        });
      }

      const { filled, skippedFiles } = fillFormFields(payload, fields);
      updateStep(
        'fill',
        'done',
        `Filled ${filled.length} fields` +
          (skippedFiles.length
            ? ` · select resume manually (${skippedFiles.length})`
            : ''),
      );
      if (skippedFiles.length) {
        updateStep(
          'resume',
          'waiting',
          'Resume upload requires manual file selection',
        );
      } else {
        updateStep('resume', 'done', 'Resume selected / not required');
      }
      updateStep('submit', 'waiting', 'Never auto-submit — review & submit yourself');
      return `Filled ${filled.length} fields. Submit the form yourself when ready.`;
    });

  const panel = useMemo(
    () => (
      <div className="jc-panel">
        <header className="jc-header">
          <div>
            <p className="jc-eyebrow">JobCopilot</p>
            <h2>{job.title}</h2>
            <p className="jc-sub">
              {job.company}
              {job.location ? ` · ${job.location}` : ''} · {job.site}
            </p>
          </div>
          <button type="button" className="jc-icon-btn" onClick={() => setOpen(false)}>
            ×
          </button>
        </header>

        <div className="jc-actions">
          <button type="button" disabled={!!busy} onClick={analyze}>
            Analyze Job
          </button>
          <button type="button" disabled={!!busy} onClick={fitScore}>
            Fit Score
          </button>
          <button type="button" disabled={!!busy} onClick={summarize}>
            Generate Summary
          </button>
          <button type="button" disabled={!!busy} onClick={assistApply}>
            Assist Apply
          </button>
          <button type="button" disabled={!!busy} onClick={saveJob}>
            Save Job
          </button>
          <button type="button" disabled={!!busy} onClick={track}>
            Track Application
          </button>
        </div>

        {steps.length > 0 ? <ProgressList steps={steps} /> : null}

        {reviewMode ? (
          <div className="jc-review">
            <h3>Review before fill</h3>
            <p className="jc-hint">
              Edit suggestions, then confirm. JobCopilot never clicks Submit.
            </p>
            {answers.map((answer, index) => (
              <label key={answer.fieldId} className="jc-field">
                <span>
                  {answer.label}{' '}
                  <em>
                    {answer.source} · {Math.round((answer.confidence ?? 0.5) * 100)}%
                  </em>
                </span>
                <input
                  value={answer.value}
                  onChange={(event) => {
                    const value = event.target.value;
                    setAnswers((current) =>
                      current.map((row, i) =>
                        i === index
                          ? { ...row, value, source: 'user', confidence: 1 }
                          : row,
                      ),
                    );
                  }}
                />
              </label>
            ))}
            <label className="jc-field">
              <span>Cover letter</span>
              <textarea
                rows={4}
                value={coverLetter}
                onChange={(event) => setCoverLetter(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="jc-primary"
              disabled={!!busy}
              onClick={confirmFill}
            >
              Confirm & fill fields
            </button>
          </div>
        ) : null}

        {busy ? <p className="jc-status">Working: {busy}…</p> : null}
        {error ? <p className="jc-error">{error}</p> : null}
        {result ? <pre className="jc-result">{result}</pre> : null}
      </div>
    ),
    [
      answers,
      assistApply,
      analyze,
      busy,
      confirmFill,
      coverLetter,
      error,
      fitScore,
      job,
      result,
      reviewMode,
      saveJob,
      steps,
      summarize,
      track,
    ],
  );

  return (
    <div className="jc-root" data-jobcopilot-widget="true">
      {open ? panel : null}
      <button
        type="button"
        className="jc-fab"
        title="JobCopilot"
        onClick={() => setOpen((value) => !value)}
      >
        JC
      </button>
    </div>
  );
}
