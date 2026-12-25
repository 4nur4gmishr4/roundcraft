import { lazy, Suspense } from 'react';
import { createBrowserRouter, Outlet } from 'react-router-dom';
import Navbar from '../components/common/Navbar';
import Footer from '../components/common/Footer';
import ScrollToTop from '../components/common/ScrollToTop';
import ToastContainer from '../components/common/ToastContainer';
import { Loading } from '../components/common/Workbench';
import AppLayout from '../layouts/AppLayout';
import AuthLayout from '../layouts/AuthLayout';
import InterviewLayout from '../layouts/InterviewLayout';
import Landing from '../pages/Landing';
import StaticPage from '../pages/Static';
import NotFound from '../pages/NotFound';

const Login = lazy(() => import('../pages/Auth/Login')),
  Signup = lazy(() => import('../pages/Auth/Signup')),
  Forgot = lazy(() => import('../pages/Auth/ForgotPassword'));
const Dashboard = lazy(() => import('../pages/Dashboard')),
  Resume = lazy(() => import('../pages/ResumeUpload')),
  Setup = lazy(() => import('../pages/InterviewSetup')),
  Mock = lazy(() => import('../pages/MockInterview')),
  Feedback = lazy(() => import('../pages/Feedback')),
  Analytics = lazy(() => import('../pages/Analytics')),
  Settings = lazy(() => import('../pages/Settings')),
  Company = lazy(() => import('../pages/CompanyPrep'));

const staticPages = [
  [
    'terms',
    'Terms of service',
    `Roundcraft is a practice and educational tool. It cannot guarantee employment, an interview outcome, or the correctness of generated content.

1. Accounts
Use accurate information, protect your password and account credentials, and notify the maintainer if you believe your account has been compromised.

2. Acceptable use
Do not disrupt the service, upload malicious files, or use Roundcraft for unlawful purposes. Do not submit confidential third-party information or content you do not have permission to share.

3. Your content and intellectual property
Your resumes and practice responses remain yours. You authorize the service to process the content you submit for requested features. Existing software and design rights are retained by their respective owners.

4. Practice results
Generated suggestions and scores are not professional recruiting decisions or independently verified facts. The service is provided as available; features may change or be unavailable.`,
  ],
  [
    'privacy',
    'Privacy and your data',
    `Roundcraft processes the information you choose to enter. Review the explanation below before uploading a resume or submitting practice answers.

1. Account and application data
Your account identifier, name and email support sign-in and ownership checks. Interview answers, preferences, results, extracted resume text and metadata may be stored to provide your account workspace. New original resume files are not retained after parsing; legacy uploads may have different retention.

2. Model providers
When you explicitly request a generated session, answer review, resume analysis or company brief, the relevant text may be sent to a configured external model provider (Gemini, Groq, OpenRouter or Cerebras). Basic contact and known-account-name redaction is best effort and does not make text anonymous. Resume links are replaced with opaque references for model review. Free providers may retain inputs or outputs and use them to improve their services or models; Google Gemini unpaid services may use submitted content for product improvement and human quality review. Provider fallback can share the same content with multiple services. Use anonymized, non-confidential practice content only. Remove names, personal links, addresses, phone numbers, proprietary work and other sensitive material before submitting documents or answers.

3. Voice
Optional speech recognition and synthesis use your browser's speech capability. Some browsers may process audio remotely through their own service. Enable the microphone only when you want to dictate; text entry is always available.

4. Deletion and access
You can inspect your profile and saved results, export feedback, delete a stored resume from the resume page, or delete Roundcraft account data in Settings. Deleting Roundcraft data does not delete your external Firebase identity or records held by external providers. Only use Roundcraft with information you are comfortable submitting.

5. Browser storage
Preferences such as theme may persist locally. Authentication and saved work are handled by your selected sign-in method and the application. Signing out clears the current workspace from view.`,
  ],
  [
    'cookie-policy',
    'Browser storage',
    `Roundcraft uses browser storage to remember display and practice preferences. Sign-in services may use their own session storage. You can clear local website data using your browser settings; this will not automatically delete records stored on the server.`,
  ],
  [
    'system-design',
    'System design guide',
    `A structured approach is more useful than a memorized diagram.

1. Requirements
Clarify functional and nonfunctional needs, scale, latency targets and availability.

2. Estimate
Calculate the workload and storage requirements to justify architectural decisions.

3. Design
Start with the simplest workable components and describe one end-to-end request.

4. Trade-offs
Explain failure modes, security, consistency, caching and the cost of adding complexity. State assumptions and revise them when necessary.`,
  ],
  [
    'behavioral',
    'Behavioral interview guide',
    `Use concrete examples drawn from your own experience.

1. Situation
Describe the setting and why the problem mattered.

2. Task
Explain your responsibility.

3. Action
Explain the decisions you made, including what did not work.

4. Result
Describe the outcome and what you learned. Use genuine, supportable evidence rather than estimated results.`,
  ],
  [
    'blog',
    'Practice notes',
    `Practice guides are available in the system design and behavioral sections. Additional articles will appear when they are published.`,
  ],
  [
    'help',
    'Help center',
    `1. Starting a session
Sign in, open Practice and choose your role, company and difficulty. Review the data processing notice, then generate your questions.

2. What the scores mean
Scores and feedback are generated practice suggestions. They are not objective hiring predictions or speech measurements.

3. Resume review
Use PDF or DOCX. Only upload content you are comfortable sharing. If a file cannot be read, try a text-selectable document.

4. Voice troubleshooting
Your browser must support the Web Speech API and allow audio or microphone use. If not, type your answers directly.

5. Connectivity
If an operation fails, the workspace displays an error and allows you to retry when possible.`,
  ],
  [
    'contact',
    'Contact',
    `Roundcraft is maintained by Anurag Mishra. No dedicated support mailbox or response-time guarantee is currently published.`,
  ],
  ['careers', 'Careers', `No open roles are currently listed for Roundcraft.`],
  [
    'about',
    'Practice with purpose',
    `Roundcraft is an interview practice project maintained by Anurag Mishra.

1. The idea
Interview practice should help you notice patterns, build a stronger explanation and reflect on honest feedback.

2. The application
The project combines role-specific generated questions, optional browser speech controls, feedback reports, resume review and session history in a focused workspace. Generated suggestions are not independently verified recruiting judgements.`,
  ],
] as const;

function RouteUnavailable() {
  return (
    <main className="public-content" style={{ paddingBlock: 80 }}>
      <div className="panel stack">
        <h1>We could not open this page.</h1>
        <p>Reload to try again. Your saved results remain available in your account.</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Reload page
        </button>
        <a href="/">Return to home</a>
      </div>
    </main>
  );
}

function Root() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<Loading label="Opening page…" />}>
        <Outlet />
      </Suspense>
      <ToastContainer />
    </>
  );
}
function PublicLayout() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Navbar />
      <div className="public-content">
        <Outlet />
      </div>
      <Footer />
    </>
  );
}
export const router = createBrowserRouter([
  {
    element: <Root />,
    errorElement: <RouteUnavailable />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { path: '/', element: <Landing /> },
          ...staticPages.map(([route, title, content]) => ({
            path: '/' + route,
            element: <StaticPage title={title} content={content} />,
          })),
          {
            element: <AuthLayout />,
            children: [
              { path: '/login', element: <Login /> },
              { path: '/signup', element: <Signup /> },
              { path: '/forgot', element: <Forgot /> },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
      {
        element: <AppLayout />,
        children: [
          { path: '/dashboard', element: <Dashboard /> },
          { path: '/resume', element: <Resume /> },
          { path: '/interview/setup', element: <Setup /> },
          { path: '/feedback/:id', element: <Feedback /> },
          { path: '/analytics', element: <Analytics /> },
          { path: '/settings', element: <Settings /> },
          { path: '/company-prep', element: <Company /> },
        ],
      },
      {
        element: <InterviewLayout />,
        children: [{ path: '/interview/session', element: <Mock /> }],
      },
    ],
  },
]);
