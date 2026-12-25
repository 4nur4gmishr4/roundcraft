import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { resumeAPI } from '../../api/client';
import { useResumeStore } from '../../store/resumeStore';
import { useVoice } from '../../hooks/useVoice';
import {
  PageHeading,
  Panel,
  Consent,
  Notice,
  Icon,
  Metric,
  SafeLink,
  message,
  Loading,
} from '../../components/common/Workbench';
export default function ResumeUpload() {
  const store = useResumeStore();
  const {
    id,
    file,
    parsedData,
    analysis,
    matchAnalysis,
    isUploading,
    isAnalyzing,
    isMatching,
    loadLatest,
    applyUpload,
    deleteResume,
    setUploading,
    setAnalyzing,
    setMatching,
    setAnalysis,
    setMatchAnalysis,
  } = store;
  const [uploadConsent, setUploadConsent] = useState(false),
    [analyzeConsent, setAnalyzeConsent] = useState(false),
    [matchConsent, setMatchConsent] = useState(false),
    [job, setJob] = useState(''),
    [error, setError] = useState(''),
    [status, setStatus] = useState(''),
    [deleting, setDeleting] = useState(false),
    [dragOver, setDragOver] = useState(false),
    [initialLoading, setInitialLoading] = useState(true),
    [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null),
    busyRef = useRef(false);
  const { speak, stop, isSpeaking, isSupported } = useVoice({ initialEnabled: true });
  useEffect(() => {
    let alive = true;
    loadLatest()
      .catch((e) => {
        if (alive) setError(message(e, 'Could not load your saved resume.'));
      })
      .finally(() => {
        if (alive) setInitialLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [loadLatest]);
  const upload = async (file: File) => {
    if (!uploadConsent || busyRef.current) return;
    if (!/\.(pdf|docx)$/i.test(file.name) || file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setError('Select a non-empty PDF or DOCX file up to 5 MB.');
      return;
    }
    busyRef.current = true;
    setUploading(true);
    setError('');
    setStatus('');
    stop();
    try {
      const { data } = await resumeAPI.upload(file, true);
      applyUpload(data, file.size);
      setAnalyzeConsent(false);
      setMatchConsent(false);
      setStatus('Resume text saved. You can request analysis separately.');
      setUploadConsent(false);
    } catch (e) {
      setError(message(e, 'Could not upload or read this document.'));
    } finally {
      setUploading(false);
      busyRef.current = false;
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const remove = async () => {
    if (!id || deleting) return;
    setDeleting(true);
    setError('');
    setStatus('');
    try {
      await deleteResume();
      setStatus('Resume deleted from your account.');
      setConfirmDelete(false);
      setAnalyzeConsent(false);
      setMatchConsent(false);
      setJob('');
    } catch (e) {
      setError(message(e, 'Could not delete the saved resume.'));
    } finally {
      setDeleting(false);
    }
  };
  const analyze = async () => {
    if (!id || !analyzeConsent || busyRef.current) return;
    busyRef.current = true;
    setAnalyzing(true);
    setError('');
    try {
      const { data } = await resumeAPI.analyze(id, true);
      setAnalysis(data);
    } catch (e) {
      setError(message(e, 'Could not generate a resume review.'));
    } finally {
      busyRef.current = false;
      setAnalyzing(false);
    }
  };
  const compare = async () => {
    if (!id || !matchConsent || !job.trim() || busyRef.current) return;
    busyRef.current = true;
    setMatching(true);
    setError('');
    setMatchAnalysis(null);
    try {
      const { data } = await resumeAPI.match(id, job.trim(), true);
      setMatchAnalysis(data);
    } catch (e) {
      setError(message(e, 'Could not compare the resume and job.'));
    } finally {
      busyRef.current = false;
      setMatching(false);
    }
  };
  const busy = isUploading || isAnalyzing || isMatching || deleting || initialLoading;
  const list = (title: string, values: string[] | undefined) =>
    Array.isArray(values) && values.length > 0 ? (
      <div className="report-section">
        <h3>{title}</h3>
        <ul>
          {values.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </div>
    ) : null;
  const score = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) + '/100' : '—';
  return (
    <>
      <PageHeading
        kicker="Prepare / Career documents"
        title="Resume review"
        description="Review your resume, make the story clearer and compare skills with a job description. This is generated guidance, not an employer's ATS result."
      />
      {error && (
        <div style={{ marginBottom: 15 }}>
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {status && (
        <div style={{ marginBottom: 15 }}>
          <Notice kind="success">{status}</Notice>
        </div>
      )}
      <div className="grid-two">
        <div className="stack">
          <Panel title="01 / Your resume" note="PDF or DOCX · up to 5 MB">
            <div className="stack">
              {initialLoading ? (
                <Loading label="Finding your saved resume…" />
              ) : file && id ? (
                <>
                  <div className="file-line">
                    <span className="action-icon">
                      <Icon name="document" />
                    </span>
                    <div>
                      <strong>{file.name}</strong>
                      <p>{(file.size / 1024).toFixed(0)} KB · saved to account</p>
                    </div>
                  </div>
                  {confirmDelete ? (
                    <div className="notice stack">
                      <strong>Delete this saved resume and review?</strong>
                      <p>
                        This removes the saved resume versions and reviews from Roundcraft, not
                        interview answers or external provider records.
                      </p>
                      <div className="row">
                        <button
                          className="button danger"
                          type="button"
                          disabled={busy}
                          onClick={remove}
                        >
                          {deleting ? 'Deleting…' : 'Confirm deletion'}
                        </button>
                        <button
                          className="button secondary"
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      className="button danger"
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete resume
                    </button>
                  )}
                </>
              ) : null}
              <Consent checked={uploadConsent} onChange={setUploadConsent}>
                I agree to upload this document for server-side text extraction and storage of
                extracted text and metadata. The new resume replaces your previous stored resume
                after successful parsing. Original files are not retained. Remove sensitive
                information before uploading.
              </Consent>
              <label
                className={`dropzone ${dragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (uploadConsent && !busy) setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (uploadConsent && !busy && e.dataTransfer.files[0])
                    void upload(e.dataTransfer.files[0]);
                }}
              >
                <Icon name="upload" size={28} />
                <strong>{isUploading ? 'Reading document…' : 'Choose a PDF or DOCX file'}</strong>
                <p>
                  {uploadConsent
                    ? 'Select a file or drop it here'
                    : 'Acknowledge document storage first'}
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx"
                  aria-label="Choose a PDF or DOCX file"
                  disabled={!uploadConsent || busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                  }}
                />
              </label>
              <p className="helper">
                Uploading alone does not request a model review.{' '}
                <Link className="text-link" to="/privacy">
                  Data processing details
                </Link>
                .
              </p>
            </div>
          </Panel>
          <Panel title="02 / Request a review">
            <div className="stack">
              <p>Get suggestions about clarity, structure and experience relevance.</p>
              <Consent provider checked={analyzeConsent} onChange={setAnalyzeConsent}>
                I confirm this resume is anonymized and agree to send relevant extracted text to the configured model provider for
                this review.
              </Consent>
              <button
                className="button"
                type="button"
                disabled={busy || !id || !analyzeConsent}
                onClick={analyze}
              >
                {isAnalyzing ? 'Analyzing resume…' : 'Analyze resume'} <Icon name="arrow" />
              </button>
            </div>
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Extracted skills" note="Skills detected from the current document.">
            {parsedData?.skills?.length ? (
              <div className="tags">
                {parsedData.skills.map((s) => (
                  <span className="tag" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            ) : (
              <p>Upload a text-selectable resume to see extracted skills.</p>
            )}
          </Panel>
          <Panel title="03 / Compare with a job">
            <div className="stack">
              <label className="field">
                <span>Job description</span>
                <textarea
                  value={job}
                  onChange={(e) => {
                    setJob(e.target.value);
                    setMatchAnalysis(null);
                  }}
                  placeholder="Paste the responsibilities and requirements here."
                  maxLength={12000}
                />
              </label>
              <Consent provider checked={matchConsent} onChange={setMatchConsent}>
                I confirm the resume and job description are anonymized and agree to send relevant text to the model
                provider to generate a comparison.
              </Consent>
              <button
                className="button"
                type="button"
                disabled={busy || !id || !job.trim() || !matchConsent}
                onClick={compare}
              >
                {isMatching ? 'Comparing…' : 'Compare with job'} <Icon name="arrow" />
              </button>
            </div>
          </Panel>
        </div>
      </div>
      {analysis && (
        <div className="stack" style={{ marginTop: 18 }}>
          <Panel
            title="Resume review"
            note="Model-generated ratings are indicative, not measured ATS outcomes."
          >
            <div className="resume-metrics">
              <Metric label="Structure" value={score(analysis.atsScore)} />
              <Metric label="Impact" value={score(analysis.impactScore)} />
              <Metric label="Brevity" value={score(analysis.brevityScore)} />
              <Metric label="Text clarity" value={score(analysis.latexStructureScore)} />
            </div>
            <div className="stack" style={{ marginTop: 17 }}>
              <p className="report-text">{analysis.overallSummary}</p>
              {analysis.voiceSummary && isSupported && (
                <div>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => (isSpeaking ? stop() : speak(analysis.voiceSummary))}
                  >
                    <Icon name="volume" />
                    {isSpeaking ? 'Stop audio' : 'Read review aloud'}
                  </button>
                </div>
              )}
            </div>
          </Panel>
          <div className="equal-grid">
            <Panel title="Strengths">
              {list('Keep building on these', analysis.strengths) || <p>No strengths recorded.</p>}
            </Panel>
            <Panel title="Areas to improve">
              {list('Consider these changes', analysis.weaknesses) || <p>No changes recorded.</p>}
              {list('Priority changes', analysis.criticalFixes)}
            </Panel>
          </div>
          <Panel title="Resume details">
            <div className="stack">
              {list('Metrics detected', analysis.metricsDetected)}
              {list('Possible roles', analysis.recommendedRoles)}
              {Array.isArray(analysis.allLinksFound) && analysis.allLinksFound.length > 0 && (
                <div className="report-section">
                  <h3>Links found</h3>
                  {analysis.allLinksFound.map((x, i) => (
                    <SafeLink key={i} href={x}>
                      {x}
                    </SafeLink>
                  ))}
                </div>
              )}
              {Array.isArray(analysis.projects) && analysis.projects.length > 0 && (
                <div className="report-section">
                  <h3>Projects mentioned</h3>
                  <ul className="feature-list">
                    {analysis.projects.map((x, i) => (
                      <li key={i}>
                        <Icon name="document" />
                        <div>
                          <strong>{x.name}</strong>
                          <p>{x.stack}</p>
                          <p>{x.impact}</p>
                          <div className="row">
                            <SafeLink href={x.github}>Source</SafeLink>
                            <SafeLink href={x.live}>Live link</SafeLink>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Panel>
        </div>
      )}
      {matchAnalysis && (
        <div style={{ marginTop: 18 }}>
          <Panel
            title="Job comparison"
            note="Suggestions are generated from the submitted text, not a prediction of hiring or rejection."
          >
            <div className="stack">
              <Metric label="Indicative fit" value={score(matchAnalysis.matchScore)} />
              <p className="report-text">{matchAnalysis.killRatioVerdict}</p>
              {list('Potential gaps to address', matchAnalysis.topRejectionReasons)}
              {Array.isArray(matchAnalysis.gapReport) && matchAnalysis.gapReport.length > 0 && (
                <div className="report-section">
                  <h3>Suggested next steps</h3>
                  <ul className="feature-list">
                    {matchAnalysis.gapReport.map((g, i) => (
                      <li key={i}>
                        <span className="tag">{g.importance}</span>
                        <div>
                          <strong>{g.missingSkill}</strong>
                          <p>{g.fixAction}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
