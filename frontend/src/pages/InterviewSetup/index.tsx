import { useState, useEffect, type FormEvent } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { interviewAPI } from '../../api/client';
import { useInterviewStore } from '../../store/interviewStore';
import { useResumeStore } from '../../store/resumeStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  PageHeading,
  Panel,
  Consent,
  Notice,
  Icon,
  message,
  Loading,
} from '../../components/common/Workbench';

const styles = [
  { id: 'conversational', title: 'Conversational', detail: 'Clear, approachable prompts.' },
  { id: 'analytical', title: 'Analytical', detail: 'Detailed reasoning and decisions.' },
  { id: 'challenging', title: 'Challenging', detail: 'More probing questions.' },
] as const;
export default function InterviewSetup() {
  const [params] = useSearchParams(),
    navigate = useNavigate();
  const { difficulty, targetRoles, strictTiming, audioFeedback } = useSettingsStore();
  const { setupSession, setQuestions, startSession, sessionId, status, reset, restoreSession } =
    useInterviewStore();
  const { parsedData, loadLatest } = useResumeStore();
  const [role, setRole] = useState(targetRoles[0] || 'Software Engineer'),
    [company, setCompany] = useState(params.get('company') || ''),
    [persona, setPersona] = useState('analytical'),
    [rigor, setRigor] = useState(difficulty === 'beginner' ? 1 : difficulty === 'advanced' ? 5 : 3),
    [includeSkills, setIncludeSkills] = useState(false),
    [consent, setConsent] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void loadLatest().catch(() => {});
  }, [loadLatest]);
  useEffect(() => {
    if (!sessionId) void restoreSession().catch(() => {});
  }, [restoreSession, sessionId]);
  const skills = parsedData?.skills ?? [];
  const begin = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || !role.trim() || !company.trim() || !consent) return;
    setLoading(true);
    setError('');
    try {
      const config = {
        role: role.trim(),
        company: company.trim(),
        persona,
        rigorLevel: rigor,
        skills: includeSkills ? skills : [],
        consent: true as const,
      };
      const { data } = await interviewAPI.setup(config);
      if (!data?.sessionId) throw new Error('Invalid session response');
      setupSession({
        sessionId: data.sessionId,
        role: config.role,
        company: config.company,
        persona,
      });
      const q = await interviewAPI.getQuestions(data.sessionId);
      if (!Array.isArray(q.data) || !q.data.length) throw new Error('No questions returned');
      setQuestions(q.data);
      startSession();
      navigate('/interview/session');
    } catch (e) {
      setError(message(e, 'Could not create practice questions. Please try again.'));
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <PageHeading
        kicker="Practice / Configuration"
        title="Set up your round."
        description="Choose the kind of practice you need today. Roundcraft generates a structured round based on these inputs."
      />
      {sessionId && status === 'active' && (
        <div className="notice row between" style={{ marginBottom: 18 }}>
          <span>You have a saved practice session.</span>
          <div className="row">
            <Link className="button secondary" to="/interview/session">
              Resume round
            </Link>
            <button className="button ghost" onClick={reset}>
              Leave session
            </button>
          </div>
        </div>
      )}
      <form className="grid-two" onSubmit={begin}>
        <div className="stack">
          <Panel title="01 / Interview target">
            <div className="stack">
              <label className="field">
                <span>Target role</span>
                <input
                  required
                  maxLength={120}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Software Engineer"
                  disabled={loading}
                />
              </label>
              <label className="field">
                <span>Company</span>
                <input
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="e.g. Google, or General practice"
                  maxLength={120}
                  disabled={loading}
                />
              </label>
              {targetRoles.length > 0 && (
                <div className="tags">
                  {targetRoles.map((r) => (
                    <button type="button" className="tag" onClick={() => setRole(r)} key={r}>
                      {r}
                    </button>
                  ))}
                </div>
              )}
              {skills.length > 0 && (
                <Consent checked={includeSkills} onChange={setIncludeSkills}>
                  Include the {skills.length} extracted resume skills in this practice request.
                </Consent>
              )}
            </div>
          </Panel>
          <Panel title="02 / Interview style" note="Choose how questions are framed.">
            <div className="choice-grid">
              {styles.map((s) => (
                <button
                  type="button"
                  className="choice"
                  key={s.id}
                  aria-pressed={persona === s.id}
                  onClick={() => setPersona(s.id)}
                  disabled={loading}
                >
                  <strong>{s.title}</strong>
                  <small>{s.detail}</small>
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="03 / Difficulty">
            <div className="segmented">
              {['Intro', 'Foundation', 'Standard', 'Advanced', 'Expert'].map((s, i) => (
                <button
                  type="button"
                  aria-pressed={rigor === i + 1}
                  key={s}
                  onClick={() => setRigor(i + 1)}
                  disabled={loading}
                >
                  {i + 1} · {s}
                </button>
              ))}
            </div>
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Session settings">
            <ul className="feature-list">
              <li>
                <Icon name="clock" />
                <div>
                  <strong>{strictTiming ? 'Timed questions' : 'Flexible timing'}</strong>
                  <p>
                    {strictTiming
                      ? 'Timer prompts you to conclude when the question time expires.'
                      : 'Use the suggested time as a guide, without a cutoff.'}
                  </p>
                </div>
              </li>
              <li>
                <Icon name="volume" />
                <div>
                  <strong>{audioFeedback ? 'Audio feedback on' : 'Text feedback'}</strong>
                  <p>
                    Change your default preferences in{' '}
                    <Link className="text-link" to="/settings">
                      Settings
                    </Link>
                    .
                  </p>
                </div>
              </li>
              <li>
                <Icon name="practice" />
                <div>
                  <strong>Structured practice</strong>
                  <p>
                    Questions are generated for this session. You can answer, skip and review the
                    round.
                  </p>
                </div>
              </li>
            </ul>
          </Panel>
          <Panel title="Ready to practice?">
            <div className="stack">
              <Consent provider checked={consent} onChange={setConsent}>
                I agree to send these interview settings, selected skills and the answers I submit
                to the configured model provider for practice and feedback.
              </Consent>
              <p className="helper">
                Do not include confidential information.{' '}
                <Link className="text-link" to="/privacy">
                  Data processing details
                </Link>
                .
              </p>
              {error && <Notice kind="error">{error}</Notice>}
              {loading ? (
                <Loading label="Generating questions…" />
              ) : (
                <button className="button" disabled={!consent || !role.trim() || !company.trim()}>
                  Generate practice session <Icon name="arrow" />
                </button>
              )}
            </div>
          </Panel>
        </div>
      </form>
    </>
  );
}
