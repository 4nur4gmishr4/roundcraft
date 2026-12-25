import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInterviewStore } from '../../store/interviewStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useVoice } from '../../hooks/useVoice';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { interviewAPI } from '../../api/client';
import { safeId } from '../../utils/safeId';
import {
  Brand,
  Panel,
  Icon,
  Loading,
  Notice,
  message,
  Consent,
} from '../../components/common/Workbench';
type Confidence = 'low' | 'medium' | 'high';
type Phase = 'question' | 'feedback' | 'finalize';
export default function MockInterview() {
  const navigate = useNavigate();
  const {
    sessionId,
    status,
    questions,
    answers,
    currentQuestionIndex,
    addAnswer,
    nextQuestion,
    endSession,
    restoreSession,
  } = useInterviewStore();
  const { strictTiming, audioFeedback } = useSettingsStore();
  const [text, setText] = useState(''),
    [confidence, setConfidence] = useState<Confidence>('medium'),
    [phase, setPhase] = useState<Phase>('question'),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState(''),
    [restoring, setRestoring] = useState(!sessionId),
    [consent, setConsent] = useState(false),
    [answerConsent, setAnswerConsent] = useState(false),
    [restoreError, setRestoreError] = useState(''),
    [restoreAttempt, setRestoreAttempt] = useState(0),
    [feedback, setFeedback] = useState<{
      score: number | null;
      feedback: string;
      skipped?: boolean;
    } | null>(null),
    [time, setTime] = useState(0);
  const {
    speak,
    stop,
    isSpeaking,
    isSupported: voiceSupported,
  } = useVoice({ initialEnabled: true });
  const {
    isListening,
    transcript,
    startListening,
    stopListening,
    resetTranscript,
    isSupported: micSupported,
    error: micError,
  } = useSpeechToText({
    onResult: (t) => setText((previous) => previous + (previous ? ' ' : '') + t),
  });
  const q = questions[currentQuestionIndex];
  const previousQuestion = useRef<string | null>(null);
  useEffect(() => {
    if (sessionId && status === 'completed')
      navigate('/feedback/' + encodeURIComponent(sessionId), { replace: true });
  }, [sessionId, status, navigate]);
  const questionCount = questions.length,
    isLast = currentQuestionIndex === questions.length - 1;
  const submittedRef = useRef(false),
    startRef = useRef(Date.now()),
    pausedRef = useRef(0),
    liveRef = useRef(true),
    textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (sessionId && questions.length) {
      setRestoring(false);
      return;
    }
    let active = true;
    setRestoring(true);
    setRestoreError('');
    restoreSession(sessionId ?? undefined)
      .catch((e) => {
        if (active) setRestoreError(message(e, 'Could not restore your session.'));
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId, questions.length, restoreSession, restoreAttempt]);
  useEffect(() => {
    if (!sessionId || !q || phase !== 'question') return;
    const questionId = q.id;
    if (previousQuestion.current !== questionId) {
      pausedRef.current = 0;
      previousQuestion.current = questionId;
    }
    startRef.current = Date.now() - pausedRef.current * 1000;
    const tick = () => setTime(Math.max(0, Math.floor((Date.now() - startRef.current) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => {
      window.clearInterval(timer);
      pausedRef.current = Math.floor((Date.now() - startRef.current) / 1000);
    };
  }, [q?.id, sessionId, phase]);
  const limit = q?.timeLimit && q.timeLimit > 0 ? q.timeLimit : 180;
  const remaining = Math.max(0, limit - time),
    expired = strictTiming && remaining === 0;
  useEffect(() => {
    if (expired && isListening) stopListening();
  }, [expired, isListening, stopListening]);
  const finished = questionCount > 0 && answers.length >= questionCount;
  useEffect(() => {
    if (finished && phase === 'question') setPhase('finalize');
  }, [finished, phase]);
  const stopAll = useCallback(() => {
    stop();
    stopListening();
  }, [stop, stopListening]);
  const submit = async (skip = false) => {
    if (!q || submitting || submittedRef.current || phase !== 'question') return;
    if (!skip && (!text.trim() || !answerConsent)) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError('');
    stopAll();
    try {
      const seconds = Math.max(0, Math.floor((Date.now() - startRef.current) / 1000));
      const requestText = skip ? '' : text.trim();
      const { data } = await interviewAPI.submitAnswer(q.id, {
        text: requestText,
        confidence,
        duration: strictTiming ? Math.min(limit, seconds) : seconds,
        skipped: skip || undefined,
        consent: !skip && answerConsent,
      });
      if (!liveRef.current) return;
      addAnswer({
        id: data?.id || safeId(),
        questionId: q.id,
        text: requestText,
        confidence,
        duration: strictTiming ? Math.min(limit, seconds) : seconds,
        score: data?.score ?? undefined,
        feedback: data?.feedback ?? '',
        skipped: skip,
      });
      setFeedback({
        score: typeof data?.score === 'number' ? data.score : null,
        feedback: data?.feedback || '',
        skipped: skip,
      });
      setPhase('feedback');
      if (audioFeedback && data?.feedback) speak(data.feedback);
    } catch (e) {
      if (liveRef.current) setError(message(e, 'Your answer was not evaluated. Retry when ready.'));
    } finally {
      submittedRef.current = false;
      if (liveRef.current) setSubmitting(false);
    }
  };
  const advance = () => {
    stopAll();
    resetTranscript();
    setText('');
    setConfidence('medium');
    setError('');
    setFeedback(null);
    pausedRef.current = 0;
    setTime(0);
    if (isLast) setPhase('finalize');
    else {
      nextQuestion();
      setPhase('question');
    }
  };
  const finalize = async () => {
    if (!consent || !sessionId || submitting || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError('');
    stopAll();
    try {
      const { data } = await interviewAPI.finalize(sessionId, true);
      endSession(typeof data?.overallScore === 'number' ? data.overallScore : 0);
      navigate('/feedback/' + encodeURIComponent(sessionId), { replace: true });
    } catch (e) {
      setError(
        message(e, 'Could not finish the interview. Your submitted answers are saved; try again.'),
      );
    } finally {
      submittedRef.current = false;
      setSubmitting(false);
    }
  };
  const timeStr = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  return (
    <>
      <header className="interview-top">
        <Brand />
        <div className="row">
          <span className="eyebrow">Practice room</span>
          <Link className="button secondary" to="/dashboard" onClick={stopAll}>
            Leave room <Icon name="arrow" />
          </Link>
        </div>
      </header>
      <main id="main-content" className="interview-content">
        {restoring ? (
          <Loading label="Restoring your practice session…" />
        ) : !sessionId || !questionCount ? (
          <Panel title={restoreError ? 'Session unavailable' : 'No active interview'}>
            {restoreError ? (
              <div className="stack">
                <Notice kind="error">{restoreError}</Notice>
                <button
                  className="button secondary"
                  onClick={() => setRestoreAttempt((v) => v + 1)}
                >
                  Retry restore
                </button>
              </div>
            ) : (
              <p>Start a new session to get your practice questions.</p>
            )}
            <Link className="button" to="/interview/setup" style={{ marginTop: 14 }}>
              Configure practice <Icon name="arrow" />
            </Link>
          </Panel>
        ) : (
          <>
            <header className="page-heading">
              <div>
                <div className="eyebrow">
                  Interview /{' '}
                  {phase === 'finalize'
                    ? 'Review'
                    : `Question ${currentQuestionIndex + 1} of ${questionCount}`}
                </div>
                <h1>
                  {phase === 'finalize' ? 'Round complete.' : 'Take your time. Think clearly.'}
                </h1>
              </div>
              <div className="tag">
                {answers.length} / {questionCount} submitted
              </div>
            </header>
            <div className="practice-grid">
              <Panel title="Questions">
                <div className="progress-track" aria-hidden="true" style={{ marginBottom: 17 }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, (answers.length / questionCount) * 100)}%` }}
                  />
                </div>
                <ol className="question-list">
                  {questions.map((x, i) => (
                    <li
                      className={
                        currentQuestionIndex === i && phase !== 'finalize' ? 'current' : ''
                      }
                      key={x.id}
                      aria-current={
                        currentQuestionIndex === i && phase !== 'finalize' ? 'step' : undefined
                      }
                    >
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <span style={{ flex: 1 }}>{x.category || 'Practice'}</span>
                      {answers.some((a) => a.questionId === x.id) && (
                        <Icon name="check" size={15} />
                      )}
                    </li>
                  ))}
                </ol>
              </Panel>
              <Panel className="stack">
                {phase === 'finalize' ? (
                  <>
                    <div className="eyebrow">Session review</div>
                    <h2 style={{ font: '400 35px var(--display)' }}>Reflect on the round.</h2>
                    <p>
                      All {questionCount} questions have been submitted or skipped. Finish the
                      session to generate a consolidated report.
                    </p>
                    <Consent provider checked={consent} onChange={setConsent}>
                      I agree to send my submitted answers to the configured model provider for the final feedback report.
                    </Consent>
                    {error && <Notice kind="error">{error}</Notice>}
                    <button
                      className="button"
                      type="button"
                      disabled={!consent || submitting}
                      onClick={finalize}
                    >
                      {submitting ? 'Creating report…' : 'Finish interview'} <Icon name="arrow" />
                    </button>
                  </>
                ) : (
                  q && (
                    <>
                      <div className="row between">
                        <span className="tag">{q.category}</span>
                        {phase === 'question' && (
                          <span className={`timer ${expired ? 'expired' : ''}`}>
                            <Icon name="clock" size={20} />
                            {timeStr(strictTiming ? remaining : time)}
                          </span>
                        )}
                      </div>
                      <h2 className="question-text">{q.text}</h2>
                      {q.subPrompt && <p>{q.subPrompt}</p>}
                      {phase === 'question' ? (
                        <>
                          <div className="row">
                            {voiceSupported && (
                              <button
                                className="button secondary"
                                type="button"
                                onClick={() => (isSpeaking ? stop() : speak(q.text))}
                                disabled={submitting}
                              >
                                <Icon name="volume" />
                                {isSpeaking ? 'Stop reading' : 'Read question aloud'}
                              </button>
                            )}
                            {micSupported && (
                              <button
                                className="button secondary"
                                type="button"
                                disabled={submitting || expired}
                                aria-pressed={isListening}
                                onClick={() => {
                                  stop();
                                  isListening ? stopListening() : startListening();
                                }}
                              >
                                <Icon name="mic" />
                                {isListening ? 'Stop microphone' : 'Dictate answer'}
                              </button>
                            )}
                          </div>
                          {micError && <Notice kind="error">{micError}</Notice>}
                          {micSupported && !isListening && (
                            <p className="helper">
                              Dictation uses your browser's speech service, which may process audio
                              remotely.
                            </p>
                          )}
                          {isListening && (
                            <Notice>
                              Microphone active. Browser speech processing may be remote. Review the
                              text before submitting.
                            </Notice>
                          )}
                          {expired && (
                            <Notice>
                              Suggested time has ended. Submit the answer you've written, or skip to
                              continue.
                            </Notice>
                          )}
                          <label className="field">
                            <span>Your answer</span>
                            <textarea
                              ref={textRef}
                              className="answer-input"
                              maxLength={12000}
                              readOnly={expired}
                              disabled={submitting}
                              value={text}
                              onChange={(e) => setText(e.target.value)}
                              placeholder="Explain your reasoning and include concrete details."
                            />
                            <small>
                              {text.length.toLocaleString()} / 12,000 characters{' '}
                              {isListening && transcript ? '· Listening…' : ''}
                            </small>
                          </label>
                          <div>
                            <div className="eyebrow" style={{ marginBottom: 7 }}>
                              How confident do you feel?
                            </div>
                            <div className="segmented">
                              {(['low', 'medium', 'high'] as const).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  disabled={submitting}
                                  aria-pressed={confidence === c}
                                  onClick={() => setConfidence(c)}
                                >
                                  {c[0].toUpperCase() + c.slice(1)}
                                </button>
                              ))}
                            </div>
                          </div>
                          {!answerConsent && (
                            <Consent provider checked={answerConsent} onChange={setAnswerConsent}>
                              I agree to send the answers I submit to the configured model provider
                              for this practice round.
                            </Consent>
                          )}
                          {error && <Notice kind="error">{error}</Notice>}
                          <div className="row between">
                            <button
                              className="button secondary"
                              type="button"
                              disabled={submitting}
                              onClick={() => void submit(true)}
                            >
                              Skip question
                            </button>
                            <button
                              className="button"
                              type="button"
                              disabled={submitting || !text.trim() || !answerConsent}
                              onClick={() => void submit()}
                            >
                              {submitting ? 'Reviewing answer…' : 'Submit answer'}
                              <Icon name="arrow" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="notice">
                            <strong>
                              {feedback?.skipped
                                ? 'Question skipped'
                                : feedback?.score === null
                                  ? 'Answer reviewed'
                                  : `Practice score: ${feedback?.score}/100`}
                            </strong>
                          </div>
                          <h3>Feedback</h3>
                          <p className="report-text">
                            {feedback?.feedback || 'No additional feedback for this answer.'}
                          </p>
                          <button type="button" className="button" onClick={advance}>
                            {isLast ? 'Review round' : 'Next question'} <Icon name="arrow" />
                          </button>
                        </>
                      )}
                    </>
                  )
                )}
              </Panel>
            </div>
          </>
        )}
      </main>
    </>
  );
}
