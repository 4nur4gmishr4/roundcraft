from pathlib import Path
import re
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from app.db.database import get_db
from app.models.models import Resume, User
from app.auth.routes import get_current_user
from app.core.config import settings
from app.core.quota import reserve_ai, claim_operation
from app.core.security import require_consent, request_limiter, redact_text, redact_identity
from app.resume.files import extract_document, clean_filename, remove_legacy_upload
from app.services import ai_service

router = APIRouter()
COMMON_SKILLS = [
    "Python", "Java", "C++", "C#", "JavaScript", "TypeScript", "React", "Angular", "Vue",
    "Node.js", "Express", "Django", "FastAPI", "Flask", "Spring Boot", "Ruby on Rails",
    "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Elasticsearch", "Cassandra",
    "Docker", "Kubernetes", "AWS", "Azure", "GCP", "Terraform", "Jenkins", "Git",
    "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "NLP", "Computer Vision",
    "System Design", "Microservices", "REST API", "GraphQL", "Agile", "Scrum",
    "HTML", "CSS", "SASS", "Tailwind", "Next.js", "Nuxt.js", "Redux", "Zustand"
]


def safe_cached_analysis(resume):
    if not resume.analysis:
        return None
    try:
        data = ai_service.ResumeAnalysis.model_validate(resume.analysis).model_dump()
        return ai_service.restrict_resume_links(data, resume.parsed_text or "")
    except (ValueError, TypeError):
        return None


def resume_payload(resume):
    return {
        "id": resume.id, "fileName": resume.file_name,
        "fileSize": f"{resume.file_size / 1024 / 1024:.1f} MB",
        "skills": resume.skills or [], "uploadedAt": resume.uploaded_at.isoformat(),
        "analysis": safe_cached_analysis(resume),
    }


def owned_resume(db, user_id, resume_id):
    resume = db.query(Resume).filter(Resume.id == resume_id, Resume.user_id == user_id).first()
    if resume is None:
        raise HTTPException(404, "Resume not found")
    return resume


@router.post("/upload")
async def upload_resume(file: UploadFile = File(...), consent: bool = Form(False),
                        user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        if not consent:
            raise HTTPException(400, "Confirm document processing before uploading.")
        request_limiter.check("upload:" + user.id, 6, 60)
        filename = clean_filename(file.filename or "")
        extension = Path(filename).suffix.lower()
        if extension not in {".pdf", ".docx"}:
            raise HTTPException(400, "Only PDF and DOCX files are supported.")
        content = await file.read(settings.MAX_FILE_SIZE + 1)
        if len(content) > settings.MAX_FILE_SIZE:
            raise HTTPException(413, "File too large. Max 5 MB.")
        try:
            parsed = await run_in_threadpool(extract_document, content, extension)
        except Exception:
            raise HTTPException(422, "Could not extract readable text. Use an unencrypted PDF or DOCX.")
        skills = sorted(skill for skill in COMMON_SKILLS
                        if re.search(r"(?<!\w)" + re.escape(skill) + r"(?!\w)", parsed, flags=re.I))
        # Store only the extracted text, with contact redaction; never write raw upload to disk.
        resume = Resume(user_id=user.id, file_name=filename, file_path="",
                        file_size=len(content), skills=skills, experience=[], parsed_text=redact_text(parsed))
        with claim_operation(db, user.id, "resume-upload:" + user.id):
            # Uploaded replacement is explicit in the consent UI. Parse succeeded before removing old records.
            old_resumes = db.query(Resume).filter(Resume.user_id == user.id).all()
            for old in old_resumes:
                remove_legacy_upload(old.file_path)
                db.delete(old)
            db.add(resume)
            db.commit()
            return resume_payload(resume)
    finally:
        await file.close()


@router.get("/latest")
def latest_resume(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    resume = db.query(Resume).filter(Resume.user_id == user.id).order_by(Resume.uploaded_at.desc(), Resume.id.desc()).first()
    return resume_payload(resume) if resume else None


@router.get("/skills")
def get_skills(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    resume = latest_resume(user, db)
    return {"skills": resume["skills"], "fileName": resume["fileName"]} if resume else {
        "skills": [], "message": "No resume uploaded yet",
    }


@router.delete("/{resume_id}", status_code=204)
def delete_resume(resume_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_resume(db, user.id, resume_id)
    with claim_operation(db, user.id, "resume-upload:" + user.id):
        owned_resume(db, user.id, resume_id)
        # Remove current and any invisible resume versions kept by older builds.
        for resume in db.query(Resume).filter(Resume.user_id == user.id).all():
            remove_legacy_upload(resume.file_path)
            db.delete(resume)
        db.commit()
    return Response(status_code=204)


class ConsentRequest(BaseModel):
    consent: bool = False


class MatchRequest(ConsentRequest):
    jobDescription: str = Field(min_length=1, max_length=12000)


@router.post("/analyze/{resume_id}")
async def run_resume_analysis(resume_id: str, req: ConsentRequest, user: User = Depends(get_current_user),
                              db: Session = Depends(get_db)):
    resume = owned_resume(db, user.id, resume_id)
    cached = safe_cached_analysis(resume)
    if cached is not None:
        return cached
    require_consent(req.consent)
    if not resume.parsed_text:
        raise HTTPException(400, "Resume contains no readable text.")
    with claim_operation(db, user.id, "resume-upload:" + user.id):
        resume = owned_resume(db, user.id, resume_id)
        cached = safe_cached_analysis(resume)
        if cached is not None:
            return cached
        reserve_ai(db, user.id)
        analysis = await ai_service.analyze_resume(redact_identity(resume.parsed_text, user))
        analysis = ai_service.restrict_resume_links(ai_service.ResumeAnalysis.model_validate(analysis).model_dump(), resume.parsed_text)
        resume.analysis = analysis
        db.commit()
        return analysis


@router.post("/match/{resume_id}")
async def match_resume_to_job(resume_id: str, req: MatchRequest, user: User = Depends(get_current_user),
                              db: Session = Depends(get_db)):
    resume = owned_resume(db, user.id, resume_id)
    require_consent(req.consent)
    if not resume.parsed_text:
        raise HTTPException(400, "Resume contains no readable text.")
    reserve_ai(db, user.id)
    return await ai_service.analyze_job_match(redact_identity(resume.parsed_text, user), redact_identity(req.jobDescription, user))
