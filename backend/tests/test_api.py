"""Local API regression tests. Synthetic documents, isolated SQLite, no real AI."""
import io
import json
import asyncio
from concurrent.futures import ThreadPoolExecutor
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

_DB = tempfile.TemporaryDirectory()
os.environ["APP_ENV"] = "test"
os.environ["NODE_ENV"] = "test"
os.environ["RENDER"] = "false"
os.environ["DATABASE_URL"] = f"sqlite:///{_DB.name}/test.db"
os.environ["SECRET_KEY"] = "test-only-secret-not-for-production-2026"
for key in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "CEREBRAS_API_KEY", "FIREBASE_SERVICE_ACCOUNT"):
    os.environ[key] = ""

import jwt
from docx import Document
from fastapi.testclient import TestClient
from app.main import app
from app.db.database import SessionLocal
from app.models.models import InterviewSession, Answer, AIUsage, Resume, GlobalAIUsage
from app.core.config import settings
from app.core.security import auth_limiter, request_limiter
from app.services import ai_service

QUESTIONS = [{"category": "Technical", "text": f"Practice question {i}", "sub_prompt": "Explain your reasoning.",
              "time_limit": 120} for i in range(5)]
EVAL = {"score": 80, "feedback": "Good practice answer.", "strengths": ["Clear"], "improvements": ["Add examples"]}
FEEDBACK = {"overallAssessment": "Practice result.", "strengths": [{"title": "Clear", "description": "Good structure"}],
            "improvements": [{"title": "Examples", "description": "Add examples"}],
            "recommendedActions": [{"title": "Practice", "link": "#"}]}
RESUME = {"atsScore": 80, "impactScore": 75, "brevityScore": 70, "latexStructureScore": 60,
          "overallSummary": "Review of text", "voiceSummary": "Review", "strengths": ["Clarity"],
          "weaknesses": [], "metricsDetected": [], "allLinksFound": [], "projects": [],
          "recommendedRoles": ["Developer"], "criticalFixes": []}


class APITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.serial = 0

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)

    def setUp(self):
        auth_limiter.buckets.clear()
        request_limiter.buckets.clear()

    def register(self):
        APITest.serial += 1
        email = f"test{self.serial}@example.com"
        result = self.client.post("/api/auth/register", json={
            "email": email, "password": "Safe-test123!", "firstName": "Test", "lastName": "User",
        })
        self.assertEqual(result.status_code, 201, result.text)
        return {"Authorization": "Bearer " + result.json()["access_token"]}, result.json()["user"]

    def setup(self, headers):
        with patch.object(ai_service, "generate_interview_questions", new=AsyncMock(return_value=QUESTIONS)):
            response = self.client.post("/api/interview/setup", headers=headers, json={
                "role": "Developer", "company": "Example", "persona": "Friendly", "rigorLevel": 3, "consent": True,
            })
        self.assertEqual(response.status_code, 200, response.text)
        session_id = response.json()["sessionId"]
        return session_id, self.client.get(f"/api/interview/{session_id}/questions", headers=headers).json()

    def test_global_quota_rolls_back_user_reservation(self):
        headers,user=self.register()
        day=datetime.now(timezone.utc).date().isoformat()
        with SessionLocal() as db:
            row=db.get(GlobalAIUsage,day)
            if row is None:
                db.add(GlobalAIUsage(day=day,count=1))
                db.commit()
        with patch.object(settings,"AI_GLOBAL_DAILY_LIMIT",1), patch.object(
            ai_service,"generate_interview_questions",new=AsyncMock(return_value=QUESTIONS)) as fake:
            resp=self.client.post("/api/interview/setup",headers=headers,json={"role":"Dev","company":"Demo","persona":"Coach","rigorLevel":3,"consent":True})
        self.assertEqual(resp.status_code,429)
        fake.assert_not_awaited()
        with SessionLocal() as db:
            self.assertIsNone(db.get(AIUsage,(user["id"],day)))

    def test_health_and_auth_boundary(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "healthy"})
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.get("/api/ai/status").status_code, 401)

    def test_login_and_normalized_email(self):
        headers, user = self.register()
        login = self.client.post("/api/auth/login", json={"email": user["email"].upper(), "password": "Safe-test123!"})
        self.assertEqual(login.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).json()["id"], user["id"])
        duplicate = self.client.post("/api/auth/register", json={"email": user["email"].upper(),
            "password": "Safe-test123!", "firstName": "Other", "lastName": "User"})
        self.assertEqual(duplicate.status_code, 409)

    def test_expired_and_missing_exp_claim(self):
        _, user = self.register()
        for expired in [True, False]:
            claims = {"sub": user["id"], "iss": settings.JWT_ISSUER, "aud": settings.JWT_AUDIENCE,
                      "iat": datetime.now(timezone.utc) - timedelta(hours=2)}
            if expired:
                claims["exp"] = datetime.now(timezone.utc) - timedelta(hours=1)
            tok = jwt.encode(claims, settings.SECRET_KEY, algorithm="HS256")
            self.assertEqual(self.client.get("/api/auth/me", headers={"Authorization": "Bearer " + tok}).status_code, 401)

    def test_redacted_validation_and_rate_limit(self):
        bad = self.client.post("/api/auth/register", json={"email": "secret-invalid-candidate",
            "password": "secret-invalid-password", "firstName": "Test", "lastName": "User"})
        self.assertEqual(bad.status_code, 422)
        self.assertNotIn("secret-invalid", bad.text)
        for _ in range(15):
            self.client.post("/api/auth/login", json={"email": "dummy@example.com", "password": "wrong"})
        self.assertEqual(self.client.post("/api/auth/login", json={"email": "dummy@example.com", "password": "wrong"}).status_code, 429)

    def test_no_provider_status_does_not_call_ai(self):
        headers, _ = self.register()
        with patch.object(ai_service, "call_provider", new=AsyncMock(side_effect=AssertionError("network forbidden"))) as mock:
            response = self.client.get("/api/ai/status", headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(all(x["status"] == "not_configured" for x in response.json()["providers"].values()))
        mock.assert_not_awaited()

    def test_setup_consent_and_failed_ai_no_phantom_session(self):
        headers, user = self.register()
        payload = {"role": "Dev", "company": "Example", "persona": "Coach", "rigorLevel": 3}
        self.assertEqual(self.client.post("/api/interview/setup", headers=headers, json=payload).status_code, 400)
        with patch.object(ai_service, "generate_interview_questions", new=AsyncMock(side_effect=ai_service.AIProviderError())):
            self.assertEqual(self.client.post("/api/interview/setup", headers=headers, json={**payload,"consent":True}).status_code, 503)
        with SessionLocal() as db:
            self.assertEqual(db.query(InterviewSession).filter_by(user_id=user["id"]).count(), 0)

    def test_interview_lifecycle_and_ownership(self):
        owner, _ = self.register()
        other, _ = self.register()
        sid, questions = self.setup(owner)
        self.assertEqual(len(questions), 5)
        self.assertEqual(self.client.get(f"/api/interview/{sid}/session", headers=other).status_code, 404)
        self.assertEqual(self.client.get(f"/api/interview/{sid}/feedback", headers=owner).status_code, 409)
        self.assertEqual(self.client.post(f"/api/interview/{sid}/finalize", headers=owner, json={"consent":True}).status_code,409)
        for i,q in enumerate(questions):
            path = f"/api/interview/answer/{q['id']}"
            body = {"text": f"Practice answer {i}", "confidence": "medium", "duration": 30, "consent": True}
            if i == 4:
                body.update(text="", skipped=True)
            with patch.object(ai_service, "evaluate_answer", new=AsyncMock(return_value=EVAL)) as evaluation:
                self.assertEqual(self.client.post(path, headers=other, json=body).status_code, 404)
                first = self.client.post(path, headers=owner, json=body)
                self.assertEqual(first.status_code, 200, first.text)
                retry = self.client.post(path, headers=owner, json=body)
                self.assertEqual(first.json(), retry.json())
                self.assertEqual(evaluation.await_count, int(i!=4))
        with patch.object(ai_service, "generate_session_feedback", new=AsyncMock(return_value=FEEDBACK)) as model:
            final = self.client.post(f"/api/interview/{sid}/finalize", headers=owner, json={"consent": True})
            self.assertEqual(final.status_code, 200, final.text)
            self.assertEqual(final.json()["overallScore"], 64)
            self.assertEqual(final.json()["confidenceSource"], "self_reported")
            self.assertEqual(self.client.post(f"/api/interview/{sid}/finalize", headers=owner, json={"consent": True}).json(),final.json())
            self.assertEqual(model.await_count,1)
        self.assertEqual(self.client.get(f"/api/interview/{sid}/feedback", headers=owner).json(),final.json())
        history = self.client.get("/api/analytics/history",headers=owner).json()
        self.assertEqual(history[0]["duration"],150)
        self.assertEqual(self.client.get("/api/analytics/history",headers=other).json(),[])
        readiness = self.client.get("/api/analytics/readiness",headers=owner).json()
        self.assertEqual(readiness["avgDurationSeconds"],150)
        self.assertFalse(readiness["trendAvailable"])
        with SessionLocal() as db:
            self.assertEqual(db.query(Answer).filter(Answer.question_id.in_([q["id"] for q in questions])).count(),5)

    def test_concurrent_answer_reserves_provider_once(self):
        owner, _ = self.register()
        sid, questions = self.setup(owner)
        path = f"/api/interview/answer/{questions[0]['id']}"
        payload = {"text":"Synthetic answer", "confidence":"medium", "duration":30, "consent":True}
        async def evaluate(**kwargs):
            await asyncio.sleep(0.35)
            return EVAL
        with patch.object(ai_service,"evaluate_answer",new=AsyncMock(side_effect=evaluate)) as model:
            with ThreadPoolExecutor(max_workers=2) as pool:
                rs = list(pool.map(lambda _: self.client.post(path,headers=owner,json=payload),range(2)))
            self.assertIn(200,[r.status_code for r in rs])
            self.assertTrue(all(r.status_code in {200,409} for r in rs))
            self.assertEqual(model.await_count,1)
            self.assertEqual(self.client.post(path,headers=owner,json=payload).status_code,200)
            self.assertEqual(model.await_count,1)

    def test_invalid_and_cross_user_upload_delete(self):
        owner, _ = self.register()
        other, _ = self.register()
        self.assertEqual(self.client.post("/api/resume/upload", headers=owner,
            data={"consent":"true"}, files={"file":("bad.pdf",b"not pdf","application/pdf")}).status_code,422)
        document = Document(); document.add_paragraph("Python JavaScript candidate@example.com")
        stream = io.BytesIO(); document.save(stream)
        response = self.client.post("/api/resume/upload", headers=owner, data={"consent":"true"},
            files={"file":("../unsafe.docx",stream.getvalue(),"application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
        self.assertEqual(response.status_code,200,response.text)
        data = response.json(); rid=data["id"]
        self.assertEqual(data["fileName"],"unsafe.docx")
        self.assertIn("JavaScript",data["skills"])
        self.assertNotIn("Java",data["skills"])
        self.assertEqual(self.client.get("/api/resume/latest",headers=owner).json()["id"],rid)
        self.assertIsNone(self.client.get("/api/resume/latest",headers=other).json())
        self.assertEqual(self.client.delete(f"/api/resume/{rid}",headers=other).status_code,404)
        self.assertEqual(self.client.post(f"/api/resume/analyze/{rid}",headers=owner,json={"consent":False}).status_code,400)
        with patch.object(ai_service, "analyze_resume",new=AsyncMock(return_value=RESUME)) as model:
            analyzed = self.client.post(f"/api/resume/analyze/{rid}",headers=owner,json={"consent":True})
            self.assertEqual(analyzed.status_code,200,analyzed.text)
            self.assertNotIn("candidate@example.com",model.call_args.args[0])
        self.assertEqual(self.client.delete(f"/api/resume/{rid}",headers=owner).status_code,204)
        self.assertIsNone(self.client.get("/api/resume/latest",headers=owner).json())

    def test_pdf_upload_extracts_text_and_rejects_unsafe_documents(self):
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
        from app.resume.files import MAX_PAGES, MAX_UNCOMPRESSED, extract_document
        import zipfile

        def pdf_bytes(page_count=1, password=None):
            writer = PdfWriter()
            for _ in range(page_count):
                page = writer.add_blank_page(width=300, height=300)
                font = DictionaryObject({
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                    NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
                })
                page[NameObject("/Resources")] = DictionaryObject({
                    NameObject("/Font"): DictionaryObject({NameObject("/F1"): font}),
                })
                contents = DecodedStreamObject()
                contents.set_data(b"BT /F1 12 Tf 20 220 Td (Python and React) Tj ET")
                page[NameObject("/Contents")] = contents
            if password:
                writer.encrypt(password)
            result = io.BytesIO(); writer.write(result)
            return result.getvalue()

        owner, _ = self.register()
        def upload(name, data, mime="application/pdf"):
            return self.client.post("/api/resume/upload", headers=owner,
                data={"consent": "true"}, files={"file": (name, data, mime)})
        content = pdf_bytes()
        self.assertEqual(extract_document(content, ".pdf"), "Python and React")
        response = upload("resume.pdf", content)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("Python", response.json()["skills"])
        self.assertEqual(upload("malformed.pdf", b"%PDF-1.7\ninvalid").status_code, 422)
        self.assertEqual(upload("encrypted.pdf", pdf_bytes(password="test only")).status_code, 422)
        self.assertEqual(upload("too-many-pages.pdf", pdf_bytes(MAX_PAGES+1)).status_code, 422)
        stream=io.BytesIO()
        with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("word/document.xml", b"x"*(MAX_UNCOMPRESSED+1))
        self.assertEqual(upload("oversized.docx", stream.getvalue(),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document").status_code, 422)
        latest = self.client.get("/api/resume/latest", headers=owner).json()
        self.assertEqual(latest["id"], response.json()["id"])

    def test_resume_replace_does_not_keep_hidden_versions(self):
        owner, user = self.register()
        document = Document(); document.add_paragraph("Python and React")
        stream = io.BytesIO(); document.save(stream)
        def upload(filename, content):
            return self.client.post("/api/resume/upload",headers=owner,data={"consent":"true"},
                                    files={"file":(filename,content,"application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
        first = upload("first.docx",stream.getvalue()).json()
        self.assertEqual(upload("invalid.docx",b"not a zip").status_code,422)
        self.assertEqual(self.client.get("/api/resume/latest",headers=owner).json()["id"],first["id"])
        second = upload("second.docx",stream.getvalue()).json()
        self.assertNotEqual(first["id"],second["id"])
        with SessionLocal() as db:
            rows = db.query(Resume).filter_by(user_id=user["id"]).all()
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0].file_path,"")
        self.assertEqual(self.client.delete(f"/api/resume/{second['id']}",headers=owner).status_code,204)
        self.assertIsNone(self.client.get("/api/resume/latest",headers=owner).json())

    def test_firebase_identity_requires_verified_email_and_no_implicit_link(self):
        from app.auth import routes
        from firebase_admin import auth
        import base64,json
        enc = lambda obj: base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()
        # Header only; all cryptographic checks are deliberately mocked for this local identity test.
        fake_token = enc({"alg":"RS256","typ":"JWT"})+"."+enc({})+".demo"
        headers={"Authorization":"Bearer "+fake_token}
        _, local = self.register()
        with patch.object(routes,"firebase_is_configured",return_value=True), \
             patch.object(auth,"verify_id_token",return_value={"uid":"firebase-synthetic","email":local["email"],"email_verified":True}):
            self.assertEqual(self.client.get("/api/auth/me",headers=headers).status_code,409)
        with patch.object(routes,"firebase_is_configured",return_value=True), \
             patch.object(auth,"verify_id_token",return_value={"uid":"firebase-synthetic","email":"unverified@example.com","email_verified":False}):
            self.assertEqual(self.client.get("/api/auth/me",headers=headers).status_code,401)
        with patch.object(routes,"firebase_is_configured",return_value=True), \
             patch.object(auth,"verify_id_token",return_value={"uid":"firebase-synthetic","email":"verified@example.com","email_verified":True}):
            first=self.client.get("/api/auth/me",headers=headers)
            again=self.client.get("/api/auth/me",headers=headers)
            self.assertEqual(first.status_code,200,first.text)
            self.assertEqual(first.json()["id"],again.json()["id"])

    def test_body_limit(self):
        self.assertEqual(self.client.post("/api/auth/login", content=b"x"*100000).status_code,413)
        self.assertEqual(self.client.post("/api/resume/upload", content=b"x"*(settings.MAX_REQUEST_SIZE+1)).status_code,413)

    def test_account_delete(self):
        owner, _ = self.register()
        self.setup(owner)
        self.assertEqual(self.client.delete("/api/auth/me",headers=owner).status_code,204)
        self.assertEqual(self.client.get("/api/auth/me",headers=owner).status_code,401)

    def test_ai_quota(self):
        headers,user=self.register()
        with SessionLocal() as db:
            db.add(AIUsage(user_id=user["id"],day=datetime.now(timezone.utc).date().isoformat(),count=settings.AI_DAILY_LIMIT))
            db.commit()
        with patch.object(ai_service,"generate_interview_questions",new=AsyncMock(return_value=QUESTIONS)) as fake:
            resp=self.client.post("/api/interview/setup",headers=headers,json={"role":"Dev","company":"Demo","persona":"Coach","rigorLevel":3,"consent":True})
        self.assertEqual(resp.status_code,429)
        fake.assert_not_awaited()


class AIValidationTest(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_provider_shape_falls_back(self):
        corrupt = ai_service.AIResponse('{"score":999}',"demo","","0")
        valid = ai_service.AIResponse('{"score":70,"feedback":"Practice","strengths":[],"improvements":[]}',"demo","","0")
        with patch.object(ai_service,"providers",return_value=[("first","demo","model"),("second","demo","model")]), \
             patch.object(ai_service,"call_provider",new=AsyncMock(side_effect=[corrupt,valid])) as mock:
            output = await ai_service.evaluate_answer("Q","A","Dev","Demo")
        self.assertEqual(output["score"],70)
        self.assertEqual(mock.await_count,2)

    async def test_provider_errors_sanitized(self):
        with patch.object(ai_service,"providers",return_value=[("first","demo","model")]), \
             patch.object(ai_service,"call_provider",new=AsyncMock(side_effect=RuntimeError("do not disclose test secret"))):
            with self.assertRaises(ai_service.AIProviderError) as raised:
                await ai_service.evaluate_answer("Q","A","Dev","Demo")
        self.assertNotIn("secret",str(raised.exception))

    async def test_per_attempt_timeout_falls_back(self):
        calls = []
        async def stall(name,*args):
            calls.append(name)
            await asyncio.sleep(5)
        with patch.object(ai_service,"providers",return_value=[("first","demo","model"),("second","demo","model")]), \
             patch.object(ai_service,"call_provider",new=AsyncMock(side_effect=stall)), \
             patch.object(settings,"AI_DEADLINE_SECONDS",30), patch.object(settings,"AI_ATTEMPT_SECONDS",0.05):
            with self.assertRaises(ai_service.AIProviderError):
                await ai_service.evaluate_answer("Q","A","Dev","Demo")
            self.assertEqual(calls,["first","second"])

    async def test_absolute_deadline_prevents_late_attempt(self):
        now=[100.]
        calls=[]
        async def fail(name,*args):
            calls.append(name)
            now[0]+=settings.AI_DEADLINE_SECONDS+1
            raise ai_service.AIProviderError()
        with patch.object(ai_service,"providers",return_value=[("first","demo","model"),("second","demo","model")]), \
             patch.object(ai_service,"call_provider",new=AsyncMock(side_effect=fail)), \
             patch.object(ai_service,"monotonic",side_effect=lambda:now[0]):
            with self.assertRaises(ai_service.AIProviderError):
                await ai_service.evaluate_answer("Q","A","Dev","Demo")
            self.assertEqual(calls,["first"])

    async def test_outbound_redaction_nested_and_before_json(self):
        from types import SimpleNamespace
        from app.core.security import redact_identity
        candidate = SimpleNamespace(first_name="Test", last_name="User")
        self.assertNotIn("Test", redact_identity("Test\nUser", candidate))
        valid = ai_service.AIResponse(json.dumps(EVAL), "demo", "", 0)
        with patch.object(ai_service, "providers", return_value=[("first", "demo", "model")]), \
             patch.object(ai_service, "call_provider", new=AsyncMock(return_value=valid)) as model:
            await ai_service.generate_structured(ai_service.Evaluation, "Practice.", {
                "entries": [{"answer": "candidate@example.com +1 (123) 456-7890 https://example.com/private"}],
            })
        prompt = model.await_args.args[4]
        self.assertNotIn("candidate@example.com", prompt)
        self.assertNotIn("456-7890", prompt)
        self.assertNotIn("example.com/private", prompt)
        self.assertIn("[email removed]", prompt)
        self.assertIn("[link removed]", prompt)

    async def test_resume_provider_receives_opaque_links_only(self):
        source = "Portfolio https://example.com/private-project. Email candidate@example.com"
        alias = "https://roundcraft.invalid/link-1"
        response = dict(RESUME, allLinksFound=[alias, "https://invented.example/"],
                        projects=[{"name": "Project", "github": alias, "live": "https://invented.example/",
                                   "stack": "Python", "impact": "Practice"}])
        with patch.object(ai_service, "providers", return_value=[("first", "demo", "model")]), \
             patch.object(ai_service, "call_provider", new=AsyncMock(return_value=ai_service.AIResponse(
                 json.dumps(response), "demo", "", 0))) as model:
            output = await ai_service.analyze_resume(source)
        prompt = model.await_args.args[4]
        self.assertNotIn("example.com/private-project", prompt)
        self.assertNotIn("candidate@example.com", prompt)
        self.assertIn(alias, prompt)
        self.assertEqual(output["allLinksFound"], ["https://example.com/private-project"])
        self.assertEqual(output["projects"][0]["github"], "https://example.com/private-project")
        self.assertEqual(output["projects"][0]["live"], "Not Found")

    async def test_malicious_link_removed(self):
        self.assertEqual(ai_service.safe_link("javascript:alert(1)"),"#")
        self.assertEqual(ai_service.safe_link("https://example.com/"),"https://example.com/")
        output = ai_service.restrict_resume_links({"allLinksFound":["https://example.com/","https://invented.example/"],"projects":[{"github":"https://invented.example/","live":"https://example.com/"}]}, "Portfolio https://example.com/")
        self.assertEqual(output["allLinksFound"], ["https://example.com/"])
        self.assertEqual(output["projects"][0]["github"], "Not Found")


class MigrationTest(unittest.TestCase):
    def test_existing_schema_migration_preserves_rows(self):
        from sqlalchemy import create_engine, text
        from app.db.database import init_db
        with tempfile.TemporaryDirectory() as folder:
            engine = create_engine("sqlite:///" + folder + "/legacy.db")
            # Original schema snapshot shape; only affected columns are absent.
            with engine.begin() as conn:
                conn.execute(text("CREATE TABLE users (id VARCHAR PRIMARY KEY,email VARCHAR UNIQUE,hashed_password VARCHAR,first_name VARCHAR,last_name VARCHAR,avatar_url VARCHAR, created_at DATETIME)"))
                conn.execute(text("INSERT INTO users (id,email,hashed_password,first_name,last_name) VALUES ('legacy-user','legacy@example.com','test','Legacy','User')"))
                conn.execute(text("CREATE TABLE resumes (id VARCHAR PRIMARY KEY,user_id VARCHAR,file_name VARCHAR,file_path VARCHAR,file_size INTEGER,skills JSON,experience JSON,uploaded_at DATETIME)"))
                conn.execute(text("CREATE TABLE answers (id VARCHAR PRIMARY KEY,question_id VARCHAR,text TEXT,confidence VARCHAR,duration INTEGER,score FLOAT,feedback_text TEXT,created_at DATETIME)"))
                conn.execute(text("CREATE TABLE feedback_reports (id VARCHAR PRIMARY KEY,session_id VARCHAR,overall_score FLOAT,overall_assessment TEXT,strengths JSON,improvements JSON,recommended_actions JSON,created_at DATETIME)"))
            init_db(engine)
            init_db(engine)
            with engine.connect() as conn:
                self.assertEqual(conn.execute(text("SELECT email,auth_provider FROM users WHERE id='legacy-user'")).one(),("legacy@example.com","local"))
                columns = [row[1] for row in conn.execute(text("PRAGMA table_info(feedback_reports)"))]
                self.assertIn("report_version",columns)
                self.assertEqual(conn.execute(text("SELECT COUNT(*) FROM schema_version")).scalar(),2)
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
