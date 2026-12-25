import { useState, useEffect, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { companyAPI } from '../../api/client';
import {
  PageHeading,
  Panel,
  Consent,
  Notice,
  Loading,
  Icon,
  message,
} from '../../components/common/Workbench';
interface Prep {
  company: string;
  description: string;
  corePhilosophy?: { title: string; desc: string }[];
  targetedScenarios?: { title: string; category: string; time: string; desc: string }[];
  isFallback?: boolean;
}
export default function CompanyPrep() {
  const [params, setParams] = useSearchParams(),
    [company, setCompany] = useState(params.get('company') || ''),
    [consent, setConsent] = useState(false),
    [data, setData] = useState<Prep | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const [controller, setController] = useState<AbortController | null>(null);
  useEffect(() => () => controller?.abort(), [controller]);
  const generate = async (e: FormEvent) => {
    e.preventDefault();
    if (!consent || !company.trim() || loading) return;
    const c = new AbortController();
    setController(c);
    setLoading(true);
    setError('');
    setData(null);
    try {
      const { data: r } = await companyAPI.getPrep(company.trim(), true, c.signal);
      if (!c.signal.aborted) {
        setData(r);
        setParams({ company: company.trim() }, { replace: true });
      }
    } catch (e) {
      if (!c.signal.aborted) setError(message(e, 'Could not generate a practice brief.'));
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  };
  return (
    <>
      <PageHeading
        kicker="Preparation"
        title="Company preparation"
        description="Generate a practice plan for a target organization. This is model-generated guidance, not verified company research."
      />
      <div className="grid-two">
        <Panel title="Prepare for a company">
          <form className="stack" onSubmit={generate}>
            <label className="field">
              <span>Company name</span>
              <input
                value={company}
                onChange={(e) => {
                  setCompany(e.target.value);
                  setData(null);
                  setConsent(false);
                }}
                placeholder="e.g. Atlassian"
                maxLength={120}
                required
                disabled={loading}
              />
            </label>
            <Consent provider checked={consent} onChange={setConsent}>
              I agree to send the company name to the model provider to generate this brief.
            </Consent>
            {error && <Notice kind="error">{error}</Notice>}
            <button className="button" disabled={loading || !consent || !company.trim()}>
              {loading ? 'Generating brief…' : 'Generate brief'} <Icon name="arrow" />
            </button>
          </form>
        </Panel>
        <Panel title="How to use a brief">
          <p>
            Use the practice topics as prompts. Confirm company details and actual interview
            processes from the employer's own materials before relying on them.
          </p>
        </Panel>
      </div>
      {loading ? (
        <Panel className="stack" title="Generating your brief">
          <Loading label="Preparing topics and scenarios…" />
        </Panel>
      ) : (
        data && (
          <div className="stack" style={{ marginTop: 18 }}>
            <Panel
              title={data.company || company}
              note={data.isFallback ? 'General practice brief' : 'Generated practice brief'}
              action={
                <Link
                  className="button"
                  to={'/interview/setup?company=' + encodeURIComponent(data.company || company)}
                >
                  Practice for this company <Icon name="arrow" />
                </Link>
              }
            >
              <p className="report-text">{data.description}</p>
            </Panel>
            {Array.isArray(data.corePhilosophy) && data.corePhilosophy.length > 0 && (
              <Panel title="Suggested focus areas">
                <ul className="feature-list">
                  {data.corePhilosophy.map((x, i) => (
                    <li key={i}>
                      <span className="tag">{i + 1}</span>
                      <div>
                        <strong>{x.title}</strong>
                        <p>{x.desc}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {Array.isArray(data.targetedScenarios) && data.targetedScenarios.length > 0 && (
              <Panel title="Practice scenarios">
                <ul className="feature-list">
                  {data.targetedScenarios.map((x, i) => (
                    <li key={i}>
                      <span className="tag">{x.category}</span>
                      <div>
                        <strong>{x.title}</strong>
                        <p>{x.desc}</p>
                        <small className="helper">{x.time}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )
      )}
    </>
  );
}
