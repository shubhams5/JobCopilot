import { useCallback, useMemo, useState, type MouseEvent } from 'react';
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
  auditEmptyRequiredFields,
  filterFieldsByFillScope,
  isFieldEmptyOnPage,
  type AssistFillScope,
} from '../form/detect-fill';
import { extractJobPageMeta, mapSiteToApplySource } from '../sites/detect';

type Props = {
  job: JobPageMeta;
};

/** Review / fill one page at a time so long Lever forms stay usable. */
const REVIEW_BATCH_SIZE = 10;

function confidenceFor(source: ApplyFieldAnswer['source']): number {
  if (source === 'memory' || source === 'lexicon') return 0.92;
  if (source === 'user') return 1;
  return 0.65;
}

function isSkippableField(field: NormalizedField): boolean {
  // Keep cover-letter textareas mappable so we can generate + fill them.
  // Only skip resume/CV file uploads.
  return (
    field.type === 'file' ||
    (/resume|curriculum|c\.?v\.?/i.test(field.label) && field.type === 'file')
  );
}

function prioritizeFields(fields: NormalizedField[]): NormalizedField[] {
  const rank = (field: NormalizedField) => {
    if (/salary|ctc|compensation/i.test(field.label)) return 0;
    if (field.type === 'radio' || /yes\s*\/\s*no/i.test(field.label)) return 1;
    if (/summary/i.test(field.label)) return 2;
    if (/cover\s*letter/i.test(field.label)) return 3;
    return 4;
  };
  return [...fields].sort((a, b) => rank(a) - rank(b));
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
  /** Index into `answers` for the current review/fill page. */
  const [batchOffset, setBatchOffset] = useState(0);
  const [filledFieldIds, setFilledFieldIds] = useState<string[]>([]);
  /** Prefer gaps left by site resume autofill; switch to Fill all to overwrite. */
  const [fillScope, setFillScope] = useState<AssistFillScope>('unfilled');
  const logo = useMemo(() => iconUrl('icon-48.png'), []);

  const mappableFields = useMemo(
    () => fields.filter((field) => !isSkippableField(field)),
    [fields],
  );

  const answeredIds = useMemo(
    () => new Set(answers.map((answer) => answer.fieldId)),
    [answers],
  );

  const unansweredFields = useMemo(
    () => mappableFields.filter((field) => !answeredIds.has(field.id)),
    [mappableFields, answeredIds],
  );

  const currentBatch = useMemo(
    () => answers.slice(batchOffset, batchOffset + REVIEW_BATCH_SIZE),
    [answers, batchOffset],
  );

  const remainingAfterBatch = Math.max(
    0,
    answers.length - (batchOffset + currentBatch.length),
  );
  const hasMoreToMap = unansweredFields.length > 0;
  const hasMoreToFill =
    remainingAfterBatch > 0 ||
    answers.some(
      (answer, index) =>
        index >= batchOffset + currentBatch.length &&
        !filledFieldIds.includes(answer.fieldId),
    );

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
      setBatchOffset(0);
      setFilledFieldIds([]);
      setAnswers([]);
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

      updateStep('detect', 'pending', 'Detecting form fields…');
      const detectStarted = Date.now();
      const detected = await detectFormFieldsWithRetry(6, 200);
      console.log(
        `[ApplyAssist] form detection: ${Date.now() - detectStarted}ms (fields=${detected.length})`,
      );
      const scoped = filterFieldsByFillScope(detected, fillScope);
      setFields(scoped);
      updateStep(
        'detect',
        scoped.length || detected.length ? 'done' : 'error',
        fillScope === 'unfilled'
          ? `Detected ${detected.length} fields · ${scoped.length} still empty`
          : `Detected ${detected.length} fields (fill all)`,
      );
      if (!detected.length) {
        throw new Error(
          'No application form fields detected. Open the apply form, then click Assist Apply again. JobCopilot never clicks Apply/Submit.',
        );
      }
      if (!scoped.length) {
        throw new Error(
          'All detected fields already look filled. Switch to “Fill all” if you want to overwrite site autofill.',
        );
      }

      const mappable = prioritizeFields(
        scoped.filter((field) => !isSkippableField(field)),
      );
      if (!mappable.length) {
        throw new Error(
          fillScope === 'unfilled'
            ? 'No empty mappable fields left (resume/file/cover skipped). Try Fill all, or Map next after opening more questions.'
            : 'No mappable fields found.',
        );
      }
      updateStep(
        'map',
        'pending',
        `Mapping all ${mappable.length} fields…`,
      );
      const mapStarted = Date.now();
      const mapped = await apiRequest<MapFieldsResult>(
        `/extension/assist-sessions/${session.id}/fields`,
        { body: { fields: mappable } },
      );
      console.log(
        `[ApplyAssist] field mapping (API): ${Date.now() - mapStarted}ms (answers=${mapped.answers.length})`,
      );

      const withConfidence: ApplyFieldAnswer[] = mapped.answers.map((a) => ({
        ...a,
        confidence: a.confidence ?? confidenceFor(a.source),
      }));
      setAnswers(withConfidence);
      setCoverLetter(mapped.coverLetter ?? '');
      setBatchOffset(0);
      updateStep(
        'map',
        'done',
        `Mapped ${withConfidence.length} of ${mappable.length} fields`,
      );
      updateStep('review', 'waiting', 'Waiting for review…');
      setReviewMode(true);
      return `Mapped ${withConfidence.length} answers (${fillScope === 'unfilled' ? 'unfilled only' : 'fill all'}). Review in batches of ${REVIEW_BATCH_SIZE}, then Confirm & fill — nothing is submitted.`;
    });
  };

  const mapNextBatch = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void run('map-next', async () => {
      if (!sessionId) throw new Error('No assist session');
      // Remap only newly appeared / still-unmapped fields (e.g. multi-step forms).
      const nextFields = prioritizeFields(
        unansweredFields.filter(
          (field) => fillScope === 'all' || isFieldEmptyOnPage(field),
        ),
      );
      if (!nextFields.length) {
        throw new Error(
          fillScope === 'unfilled'
            ? 'No remaining empty fields to map. Switch to Fill all to overwrite autofilled fields.'
            : 'No remaining fields to map.',
        );
      }

      updateStep('map', 'pending', `Mapping ${nextFields.length} remaining fields…`);
      const mapStarted = Date.now();
      const mapped = await apiRequest<MapFieldsResult>('/extension/map-fields', {
        body: { fields: nextFields },
      });
      console.log(
        `[ApplyAssist] remap: ${Date.now() - mapStarted}ms (fields=${nextFields.length})`,
      );

      const incoming: ApplyFieldAnswer[] = mapped.answers.map((a) => ({
        ...a,
        confidence: a.confidence ?? confidenceFor(a.source),
      }));

      let mergedAnswers: ApplyFieldAnswer[] = [];
      setAnswers((current) => {
        const byId = new Map(current.map((row) => [row.fieldId, row]));
        for (const row of incoming) {
          byId.set(row.fieldId, row);
        }
        mergedAnswers = Array.from(byId.values());
        return mergedAnswers;
      });

      const firstNew = mergedAnswers.findIndex((row) =>
        incoming.some((item) => item.fieldId === row.fieldId),
      );
      setBatchOffset(
        firstNew >= 0
          ? firstNew
          : Math.max(0, mergedAnswers.length - REVIEW_BATCH_SIZE),
      );

      if (mapped.coverLetter) {
        setCoverLetter(mapped.coverLetter);
      }

      updateStep(
        'map',
        'done',
        `Mapped +${incoming.length} · ${mergedAnswers.length} total answers`,
      );
      updateStep('review', 'waiting', 'Review next batch…');
      setReviewMode(true);
      return `Mapped ${incoming.length} more answers. Review this batch, then Confirm & fill.`;
    });
  };

  const confirmFill = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void run('fill', async () => {
      if (!sessionId) throw new Error('No assist session');
      const batch = answers.slice(batchOffset, batchOffset + REVIEW_BATCH_SIZE);
      if (!batch.length) {
        throw new Error('No answers in this batch to fill.');
      }

      updateStep('review', 'done', 'Review confirmed');
      updateStep('fill', 'pending', `Filling ${batch.length} fields…`);

      await apiRequest(`/extension/assist-sessions/${sessionId}/confirm-fill`, {
        body: {
          answers: batch,
          coverLetter: coverLetter || undefined,
        },
      });

      const coverField = fields.find((f) =>
        /cover\s*letter/i.test(f.label + (f.name ?? '')),
      );
      const payload = batch
        .map((a) => {
          const field = fields.find((f) => f.id === a.fieldId);
          return {
            fieldId: a.fieldId,
            selector: field?.selector,
            value: a.value,
            field,
          };
        })
        .filter((row) => {
          if (fillScope === 'all' || !row.field) return true;
          // Re-check live DOM so we don't overwrite resume autofill that appeared mid-flow.
          return isFieldEmptyOnPage(row.field);
        })
        .map(({ fieldId, selector, value }) => ({ fieldId, selector, value }));

      if (coverLetter && coverField && batchOffset === 0) {
        if (fillScope === 'all' || isFieldEmptyOnPage(coverField)) {
          payload.push({
            fieldId: coverField.id,
            selector: coverField.selector,
            value: coverLetter,
          });
        }
      }

      if (!payload.length) {
        updateStep(
          'fill',
          'done',
          'Nothing to fill — batch fields already have values on the page',
        );
        return 'Skipped fill: those fields are already filled (unfilled-only mode). Switch to Fill all to overwrite.';
      }

      const fillStarted = Date.now();
      const { filled, skippedFiles, failed, stats } = await fillFormFields(
        payload,
        fields,
      );
      console.log(
        `[ApplyAssist] browser filling: ${Date.now() - fillStarted}ms (filled=${filled.length} text=${stats.text} location=${stats.location} fallbackChars=${stats.fallbackChars})`,
      );
      setFilledFieldIds((current) => [
        ...new Set([...current, ...batch.map((row) => row.fieldId)]),
      ]);

      updateStep(
        'fill',
        failed.length ? 'error' : 'done',
        `Filled ${filled.length} fields this batch` +
          (failed.length ? ` · ${failed.length} did not stick` : '') +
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

      const emptyRequired = auditEmptyRequiredFields(fields);
      if (emptyRequired.length) {
        updateStep(
          'audit',
          'waiting',
          `Still empty on page: ${emptyRequired
            .slice(0, 6)
            .map((item) => item.label)
            .join(' · ')}${emptyRequired.length > 6 ? '…' : ''}`,
        );
      } else {
        updateStep('audit', 'done', 'No empty required fields detected');
      }

      const moreAnswers =
        answers.length > batchOffset + REVIEW_BATCH_SIZE;
      const moreUnmapped =
        mappableFields.filter(
          (field) =>
            !answers.some((a) => a.fieldId === field.id) &&
            !batch.some((a) => a.fieldId === field.id),
        ).length > 0;

      if (moreAnswers || moreUnmapped) {
        updateStep(
          'next',
          'waiting',
          moreUnmapped
            ? 'More fields appeared — click Map remaining'
            : 'More answers left — click Fill next batch',
        );
      } else {
        updateStep(
          'submit',
          'waiting',
          'Never auto-submit — click Apply on the site yourself',
        );
      }

      const auditLine = emptyRequired.length
        ? `\nStill empty required: ${emptyRequired
            .map((item) => item.label)
            .join(', ')}`
        : '\nNo empty required fields detected.';
      const failLine = failed.length
        ? `\nDid not stick: ${failed.join(', ')}`
        : '';

      return moreAnswers || moreUnmapped
        ? `Filled ${filled.length} fields. Use Fill next for remaining mapped answers${moreUnmapped ? ', or Map remaining for new fields' : ''}.${failLine}${auditLine}`
        : `Filled ${filled.length} fields. Submit the form yourself when ready.${failLine}${auditLine}`;
    });
  };

  const fillNextBatch = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const nextOffset = batchOffset + REVIEW_BATCH_SIZE;
    if (nextOffset >= answers.length) {
      if (unansweredFields.length > 0) {
        mapNextBatch(event);
        return;
      }
      setResult('All mapped answers have been reviewed. Submit on the site yourself.');
      return;
    }
    setBatchOffset(nextOffset);
    updateStep(
      'review',
      'waiting',
      `Reviewing fields ${nextOffset + 1}–${Math.min(nextOffset + REVIEW_BATCH_SIZE, answers.length)}`,
    );
    setResult(
      `Showing next batch (${Math.min(REVIEW_BATCH_SIZE, answers.length - nextOffset)} answers). Review, then Confirm & fill.`,
    );
  };

  return (
    <div className="jc-root" data-jobcopilot-widget="true">
      {open ? (
        <div className="jc-panel">
          <header className="jc-header">
            <div className="jc-brand">
              {logo ? (
                <img
                  className="jc-logo"
                  src={logo}
                  alt=""
                  width={36}
                  height={36}
                />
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

          <div className="jc-scope" role="group" aria-label="Assist fill scope">
            <span className="jc-scope-label">Assist target</span>
            <div className="jc-scope-toggles">
              <button
                type="button"
                className={
                  fillScope === 'unfilled' ? 'jc-scope-btn is-active' : 'jc-scope-btn'
                }
                disabled={!!busy}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setFillScope('unfilled');
                }}
              >
                Unfilled only
              </button>
              <button
                type="button"
                className={
                  fillScope === 'all' ? 'jc-scope-btn is-active' : 'jc-scope-btn'
                }
                disabled={!!busy}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setFillScope('all');
                }}
              >
                Fill all
              </button>
            </div>
            <p className="jc-scope-hint">
              {fillScope === 'unfilled'
                ? 'Skip fields the site already filled from your resume.'
                : 'Overwrite every mapped field, including autofilled ones.'}
            </p>
          </div>

          {steps.length > 0 ? <ProgressList steps={steps} /> : null}

          {reviewMode ? (
            <div className="jc-review">
              <h3>Review before fill</h3>
              <p className="jc-hint">
                Edit suggestions, then confirm. JobCopilot never clicks Apply /
                Submit.
              </p>
              <p className="jc-batch-meta">
                Mode: {fillScope === 'unfilled' ? 'unfilled only' : 'fill all'} · Batch{' '}
                {Math.floor(batchOffset / REVIEW_BATCH_SIZE) + 1} · showing{' '}
                {currentBatch.length} of {answers.length} mapped
                {mappableFields.length
                  ? ` · ${mappableFields.length} fields in scope`
                  : ''}
                {unansweredFields.length
                  ? ` · ${unansweredFields.length} still unmapped`
                  : ''}
              </p>
              {currentBatch.map((answer) => {
                const globalIndex = answers.findIndex(
                  (row) => row.fieldId === answer.fieldId,
                );
                return (
                  <label key={answer.fieldId} className="jc-field">
                    <span>
                      {answer.label}{' '}
                      <em>
                        {answer.source} ·{' '}
                        {Math.round((answer.confidence ?? 0.5) * 100)}%
                        {filledFieldIds.includes(answer.fieldId)
                          ? ' · filled'
                          : ''}
                      </em>
                    </span>
                    <input
                      value={answer.value}
                      onChange={(event) => {
                        const value = event.target.value;
                        setAnswers((current) =>
                          current.map((row, i) =>
                            i === globalIndex
                              ? { ...row, value, source: 'user', confidence: 1 }
                              : row,
                          ),
                        );
                      }}
                    />
                  </label>
                );
              })}
              {batchOffset === 0 ? (
                <label className="jc-field">
                  <span>Cover letter</span>
                  <textarea
                    rows={4}
                    value={coverLetter}
                    onChange={(event) => setCoverLetter(event.target.value)}
                  />
                </label>
              ) : null}
              <div className="jc-fill-actions">
                <button
                  type="button"
                  className="jc-primary"
                  disabled={!!busy || currentBatch.length === 0}
                  onClick={confirmFill}
                >
                  Confirm & fill this batch ({currentBatch.length})
                </button>
                {hasMoreToFill || remainingAfterBatch > 0 ? (
                  <button
                    type="button"
                    className="jc-secondary"
                    disabled={!!busy}
                    onClick={fillNextBatch}
                  >
                    Fill next batch
                    {remainingAfterBatch > 0
                      ? ` (${remainingAfterBatch} mapped left)`
                      : ''}
                  </button>
                ) : null}
                {hasMoreToMap ? (
                  <button
                    type="button"
                    className="jc-secondary"
                    disabled={!!busy}
                    onClick={mapNextBatch}
                  >
                    Map remaining ({unansweredFields.length})
                  </button>
                ) : null}
              </div>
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
