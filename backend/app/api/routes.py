from statistics import mean
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models.models import InterviewSession, Question, Answer, User, FeedbackReport
from app.auth.routes import get_current_user
from app.services import ai_service
from app.core.security import require_consent, redact_text, redact_identity
from app.core.quota import reserve_ai, claim_operation

router = APIRouter()
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class ConsentRequest(BaseModel):
    consent: bool = False


class SetupRequest(ConsentRequest):
    role: Short
    company: Short
    persona: Short
    rigorLevel: int = Field(ge=1, le=5)
    skills: list[Short] = Field(default_factory=list, max_length=50)


class AnswerRequest(ConsentRequest):
    text: str = Field(default="", max_length=12000)
    confidence: Literal["low", "medium", "high"] = "medium"
    duration: int = Field(ge=0, le=7200)
    skipped: bool = False

    @field_validator("confidence", mode="before")
    @classmethod
    def normalize_confidence(cls, value):
        return value.lower() if isinstance(value, str) else value


def owned_session(db, user_id, session_id):
    session = db.query(InterviewSession).filter(
        InterviewSession.id == session_id, InterviewSession.user_id == user_id).first()
    if session is None:
        raise HTTPException(404, "Session not found")
    return session


def question_payload(question):
    return {"id": question.id, "category": question.category, "text": question.text,
            "subPrompt": question.sub_prompt, "timeLimit": question.time_limit, "order": question.order_num}


def answer_result(answer):
    return {"status": "submitted", "score": answer.score, "feedback": answer.feedback_text or "",
            "strengths": answer.strengths or [], "improvements": answer.improvements or []}


def answer_payload(answer):
    return {**answer_result(answer), "id": answer.id, "questionId": answer.question_id,
            "text": answer.text, "confidence": "medium" if answer.confidence == "skipped" else answer.confidence, "duration": answer.duration,
            "skipped": answer.confidence == "skipped"}


def answers_for(db, questions):
    if not questions:
        return []
    return db.query(Answer).filter(Answer.question_id.in_([q.id for q in questions])).all()


@router.post("/setup")
async def setup_interview(req: SetupRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_consent(req.consent)
    reserve_ai(db, user.id)
    generated = await ai_service.generate_interview_questions(
        role=redact_identity(req.role, user), company=redact_identity(req.company, user),
        persona=redact_identity(req.persona, user), rigor_level=req.rigorLevel,
        skills=[redact_identity(skill, user) for skill in req.skills], num_questions=5)
    # Never persist an incomplete setup.
    try:
        questions = [ai_service.InterviewQuestion.model_validate(q) for q in generated]
        if len(questions) != 5 or len({q.text.casefold() for q in questions}) != 5:
            raise ValueError("Invalid questions")
    except (ValueError, TypeError):
        raise ai_service.AIProviderError()
    session = InterviewSession(user_id=user.id, role=req.role, company=req.company,
                               persona=req.persona, rigor_level=req.rigorLevel, status="active", duration=0)
    for i, question in enumerate(questions, 1):
        session.questions.append(Question(category=question.category, text=question.text,
                                          sub_prompt=question.sub_prompt, time_limit=question.time_limit,
                                          order_num=i))
    db.add(session)
    db.commit()
    return {"sessionId": session.id, "status": "active", "questionCount": len(questions)}


@router.get("/{session_id}/questions")
def get_questions(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = owned_session(db, user.id, session_id)
    return [question_payload(q) for q in sorted(session.questions, key=lambda q: q.order_num)]


@router.get("/{session_id}/session")
def get_session(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = owned_session(db, user.id, session_id)
    questions = sorted(session.questions, key=lambda q: q.order_num)
    answers = {a.question_id: a for a in answers_for(db, questions)}
    return {"sessionId": session.id, "role": session.role, "company": session.company,
            "persona": session.persona, "rigorLevel": session.rigor_level, "status": session.status,
            "questions": [question_payload(q) for q in questions],
            "answers": [answer_payload(answers[q.id]) for q in questions if q.id in answers]}


@router.post("/answer/{question_id}")
async def submit_answer(question_id: str, req: AnswerRequest, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    question = db.query(Question).join(InterviewSession).filter(
        Question.id == question_id, InterviewSession.user_id == user.id).first()
    if question is None:
        raise HTTPException(404, "Question not found")
    session = question.session
    candidate_text = redact_text(req.text.strip())
    confidence = "skipped" if req.skipped else req.confidence
    if req.skipped:
        candidate_text = ""
    if not candidate_text and not req.skipped:
        raise HTTPException(422, "Enter an answer or choose Skip.")
    existing = db.query(Answer).filter(Answer.question_id == question_id).first()
    if existing:
        if existing.text == candidate_text and existing.confidence == confidence:
            return answer_result(existing)
        raise HTTPException(409, "An answer has already been submitted for this question.")
    if session.status != "active":
        raise HTTPException(409, "Session is not active.")
    unanswered = [q for q in sorted(session.questions, key=lambda q: q.order_num) if q.answer is None]
    if not unanswered or unanswered[0].id != question_id:
        raise HTTPException(409, "Answer the current question first.")
    with claim_operation(db, user.id, "answer:" + question_id):
        # Recheck after acquiring the database claim; another request may have completed.
        existing = db.query(Answer).filter(Answer.question_id == question_id).first()
        if existing:
            if existing.text == candidate_text and existing.confidence == confidence:
                return answer_result(existing)
            raise HTTPException(409, "An answer has already been submitted.")
        if req.skipped:
            evaluation = {"score": 0, "feedback": "Skipped. Try this question again in a future session.",
                          "strengths": [], "improvements": []}
        else:
            require_consent(req.consent)
            reserve_ai(db, user.id)
            evaluation = await ai_service.evaluate_answer(question=redact_identity(question.text, user),
                                                           answer=redact_identity(candidate_text, user),
                                                           role=redact_identity(session.role, user),
                                                           company=redact_identity(session.company, user))
            try:
                evaluation = ai_service.Evaluation.model_validate(evaluation).model_dump()
            except (ValueError, TypeError):
                raise ai_service.AIProviderError()
        new_answer = Answer(question_id=question.id, text=candidate_text, confidence=confidence,
                            duration=req.duration, score=evaluation["score"], feedback_text=evaluation["feedback"],
                            strengths=evaluation["strengths"], improvements=evaluation["improvements"])
        db.add(new_answer)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = db.query(Answer).filter(Answer.question_id == question_id).first()
            if existing and existing.text == candidate_text and existing.confidence == confidence:
                return answer_result(existing)
            raise HTTPException(409, "An answer has already been submitted.")
        return answer_result(new_answer)


def report_payload(report):
    confidence = {"low": 25, "medium": 60, "high": 100}
    # Legacy reports contain model-guessed vocal metrics; reconstruct from actual submitted ratings.
    ratings = []
    for question in sorted(report.session.questions, key=lambda q: q.order_num):
        if question.answer and question.answer.confidence.lower() in confidence:
            ratings.append({"label": f"Q{question.order_num}",
                            "value": confidence[question.answer.confidence.lower()]})
    actions = [{"title": item["title"], "link": "#"} for item in (report.recommended_actions or [])
               if isinstance(item, dict) and isinstance(item.get("title"), str)]
    return {"sessionId": report.session_id, "overallScore": report.overall_score,
            "overallAssessment": report.overall_assessment, "strengths": report.strengths or [],
            "improvements": report.improvements or [], "recommendedActions": actions,
            "vocalConfidenceData": ratings, "confidenceSource": "self_reported",
            "scoreSource": "mean_of_answer_scores" if report.report_version else "legacy_ai_estimate"}


@router.get("/{session_id}/feedback")
def get_feedback(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = owned_session(db, user.id, session_id)
    if session.status != "completed" or session.feedback is None:
        raise HTTPException(409, "Finish the interview before retrieving feedback.")
    return report_payload(session.feedback)


@router.post("/{session_id}/finalize")
async def finalize_interview(session_id: str, req: ConsentRequest, user: User = Depends(get_current_user),
                             db: Session = Depends(get_db)):
    session = owned_session(db, user.id, session_id)
    if session.status == "completed" and session.feedback is not None:
        return report_payload(session.feedback)
    with claim_operation(db, user.id, "finalize:" + session_id):
        session = owned_session(db, user.id, session_id)
        if session.status == "completed" and session.feedback is not None:
            return report_payload(session.feedback)
        questions = sorted(session.questions, key=lambda q: q.order_num)
        answer_map = {a.question_id: a for a in answers_for(db, questions)}
        if session.status != "active" or not questions or len(questions) != len(answer_map):
            raise HTTPException(409, "Submit or skip all questions before finalizing.")
        require_consent(req.consent)
        answers = [answer_map[q.id] for q in questions]
        submitted = [a for a in answers if a.confidence != "skipped"]
        if submitted:
            reserve_ai(db, user.id)
            pairs = [{"category": q.category, "question": redact_identity(q.text, user),
                      "answer": redact_identity(answer_map[q.id].text, user) or "[Skipped]"} for q in questions]
            summary = await ai_service.generate_session_feedback(questions_and_answers=pairs,
                                                                   role=redact_identity(session.role, user),
                                                                   company=redact_identity(session.company, user))
            try:
                summary = ai_service.SessionFeedback.model_validate(summary).model_dump()
            except (ValueError, TypeError):
                raise ai_service.AIProviderError()
        else:
            summary = {"overallAssessment": "All questions were skipped. Try a new interview to receive feedback.",
                       "strengths": [], "improvements": [], "recommendedActions": []}
        score = round(mean(a.score or 0 for a in answers), 1)
        confidence_map = {"low": 25, "medium": 60, "high": 100}
        confidence_data = [{"label": f"Q{i}", "value": confidence_map[a.confidence]}
                           for i, a in enumerate(answers, 1) if a.confidence in confidence_map]
        report = FeedbackReport(session_id=session.id, overall_score=score,
                                overall_assessment=summary["overallAssessment"], strengths=summary["strengths"],
                                improvements=summary["improvements"], recommended_actions=summary["recommendedActions"],
                                vocal_confidence_data=confidence_data)
        session.status = "completed"
        session.score = score
        session.duration = sum(a.duration for a in answers)
        db.add(report)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = db.query(FeedbackReport).filter(FeedbackReport.session_id == session_id).first()
            if existing:
                return report_payload(existing)
            raise HTTPException(409, "Could not finalize this session. Retry later.")
        return report_payload(report)


@router.get("/company/{company_name}")
async def get_company_prep(company_name: str, consent: bool = Query(False),
                           user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    company_name = company_name.strip()
    if not 1 <= len(company_name) <= 120:
        raise HTTPException(422, "Enter a company name between 1 and 120 characters.")
    require_consent(consent)
    reserve_ai(db, user.id)
    return await ai_service.generate_company_prep(redact_identity(company_name, user))
