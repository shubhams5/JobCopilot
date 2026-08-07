import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { apiRequest } from '../shared/api-client';
import type {
  ApplyFieldAnswer,
  AssistSessionView,
  JobPageMeta,
  MapFieldsResult,
  NormalizedField,
  ProgressStep,
} from '../shared/types';
import {
  detectFormFieldsWithRetry,
  fillFormFields,
  installClickShield,
} from '../form/detect-fill';
import { extractJobPageMeta, mapSiteToApplySource } from '../sites/detect';

type Props = {
  job: JobPageMeta;
};

function confidenceFor(source: ApplyFieldAnswer['source']): number {
  if (source === 'memory' || source === 'lexicon') return 0.92;
  if (source === 'user') return 1;
  return 0.65;
}

function iconUrl(file: string) {
  try {
    return browser.runtime.getURL(`icons/${file}`);
  } catch {
    return '';
  }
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

export function JobCopilotWidget({ job: initialJob }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [job, setJob] = useState(initialJob);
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
  const logo = useMemo(() => iconUrl('icon-48.png'), []);

  useEffect(() => {
    if (rootRef.current) {
      installClickShield(rootRef.current);
    }
  }, []);

  const refreshJob = useCallback(() => {
    const latest = extractJobPageMeta();
    if (latest) {
      setJob(latest);
      return latest;
    }
    return job;
  }, [job]);

  const updateStep = useCallback(
    (id: string, status: ProgressStep['status'], label?: string) => {
      setSteps((current) => {
        const existing = current.find((s) => s.id === id);
        if (!existing) {
          return [...current, { id, label: label || id, status }];
        }
        return current.map((s) =>
          s.id === id ? { ...s, status, label: label || s.label } : s,
        );
      });
    },
    [],
  );

  const run = useCallback(async (label: string, fn: () => Promise<string>) => {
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
  }, []);

  const analyze = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('analyze', async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        summary?: string;
      }>('/extension/analyze', {
        body: {
          jobTitle: current.title,
          companyName: current.company,
          jobDescription:
            current.description || `${current.title} at ${current.company}`,
          source: current.sourceLabel,
        },
      });
      return `Fit ${data.fitScore ?? '—'} · ${data.recommendation ?? 'Analyzed'}\n${data.summary ?? ''}`;
    });
  };

  const fitScore = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('fit', async () => {
      const data = await apiRequest<{
        fitScore?: number;
        recommendation?: string;
        missingSkills?: string[];
      }>('/extension/fit-score', {
        body: {
          jobTitle: current.title,
          companyName: current.company,
          jobDescription:
            current.description || `${current.title} at ${current.company}`,
          source: current.sourceLabel,
        },
      });
      const missing = data.missingSkills?.length
        ? `\nMissing: ${data.missingSkills.slice(0, 8).join(', ')}`
        : '';
      return `Fit score ${data.fitScore ?? '—'} · ${data.recommendation ?? ''}${missing}`;
    });
  };

  const summarize = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('summary', async () => {
      const data = await apiRequest<{ summary: string }>('/extension/summarize', {
        body: {
          description:
            current.description || `${current.title} at ${current.company}`,
        },
      });
      return data.summary;
    });
  };

  const saveJob = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('save', async () => {
      const data = await apiRequest<{ id: string }>('/extension/save-job', {
        body: {
          title: current.title,
          company: current.company,
          url: current.url,
          location: current.location,
          description: current.description,
          site: current.site,
        },
      });
      return `Saved job lead ${data.id}`;
    });
  };

  const track = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('track', async () => {
      const data = await apiRequest<{ id: string }>('/extension/track', {
        body: {
          company: current.company,
          role: current.title,
          jobLink: current.url,
          status: 'Applied',
          notes: 'Tracked from JobCopilot extension',
        },
      });
      return `Application tracked (${data.id})`;
    });
  };

  const assistApply = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const current = refreshJob();
    void run('assist', async () => {
      setReviewMode(false);
      setSteps([
        { id: 'session', label: 'Assist session started', status: 'pending' },
        { id: 'detect', label: 'Detect application form', status: 'pending' },
        {
          id: 'map',
          label: 'Map answers from Candidate Memory / AI',
          status: 'pending',
        },
        { id: 'review', label: 'Waiting for review…', status: 'waiting' },
      ]);

      const session = await apiRequest<AssistSessionView>(
        '/extension/assist-sessions',
        {
          body: {
            source: mapSiteToApplySource(current.site),
            jobUrl: current.url,
            jobTitle: current.title,
            companyName: current.company,
            jobDescription: current.description,
          },
        },
      );
      setSessionId(session.id);
      updateStep('session', 'done', 'Assist session started');

      // Wait for Naukri apply drawer / chat questionnaire inputs.
      const detected = await detectFormFieldsWithRetry(6, 450);
      setFields(detected);
      updateStep(
        'detect',
        detected.length ? 'done' : 'error',
        detected.length
          ? `Detected ${detected.length} fields`
          : 'No form fields found — open the apply/questions drawer first',
      );
      if (!detected.length) {
        throw new Error(
          'No application form fields detected. Open the Naukri questions panel, then click Assist Apply again. JobCopilot never clicks Apply/Submit.',
        );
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
      return `Mapped ${withConfidence.length} answers. Review before filling — nothing is submitted.`;
    });
  };

  const confirmFill = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void run('fill', async () => {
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
      updateStep(
        'submit',
        'waiting',
        'Never auto-submit — click Apply on Naukri yourself',
      );
      return `Filled ${filled.length} fields. Submit the form yourself when ready.`;
    });
  };

  return (
    <div
      ref={rootRef}
      className="jc-root"
      data-jobcopilot-widget="true"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {open ? (
        <div className="jc-panel">
          <header className="jc-header">
            <div className="jc-brand">
              {logo ? (
                <img className="jc-logo" src={logo} alt="" width={36} height={36} />
              ) : null}
              <div>
                <p className="jc-eyebrow">JobCopilot</p>
                <h2>{job.title}</h2>
                <p className="jc-sub">
                  {job.company}
                  {job.location ? ` · ${job.location}` : ''} · {job.site}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="jc-icon-btn"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
              }}
            >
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
                Edit suggestions, then confirm. JobCopilot never clicks Apply /
                Submit.
              </p>
              {answers.map((answer, index) => (
                <label key={answer.fieldId} className="jc-field">
                  <span>
                    {answer.label}{' '}
                    <em>
                      {answer.source} ·{' '}
                      {Math.round((answer.confidence ?? 0.5) * 100)}%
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
                disabled={!!busy || answers.length === 0}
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
      ) : null}

      <button
        type="button"
        className="jc-fab"
        title="JobCopilot"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          refreshJob();
          setOpen((value) => !value);
        }}
      >
        {logo ? <img src={logo} alt="JobCopilot" width={28} height={28} /> : 'JC'}
      </button>
    </div>
  );
}
