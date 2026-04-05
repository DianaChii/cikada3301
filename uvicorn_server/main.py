from fastapi import FastAPI, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import case
from database import Base, engine, SessionLocal
from deps import get_db

from models.user import User
from models.profession import Profession
from models.answer import Answer
from models.question import Question, QuestionOption
from models.requirement import Requirement, profession_requirements
from models.recommendation import Recommendation
from models.course import Course, CourseProvider, profession_courses, UserCourse
from models.skill import Skill
from schemas.user import UserCreate, UserOut
from services.recommendation import get_recommendations
from services.llm_service import generate_personal_questions, match_profession

from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import datetime
from typing import List, Optional


# --- Schemas ---
class UserRetakeUpdate(BaseModel):
    can_retake_test: bool


class PersonalAnswer(BaseModel):
    question_id: str
    question: str
    answer: str


class PersonalTestRequest(BaseModel):
    user_id: str
    main_answers: List[dict]
    age: Optional[int] = None


class CourseMiniOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    duration: Optional[int] = None
    url: Optional[str] = None
    provider_name: Optional[str] = None

    class Config:
        from_attributes = True


class ProfessionDetailOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    min_age: Optional[int] = None
    category: Optional[str] = None
    requirements: List[str] = []
    skills: List[str] = []
    courses: List[CourseMiniOut] = []

    class Config:
        from_attributes = True


class TestAnswer(BaseModel):
    question_index: int
    question_id: str
    answer: str
    answer_order: int


class TestResultsCreate(BaseModel):
    user_id: str
    answers: List[TestAnswer]
    questions_count: int
    completed_at: Optional[datetime] = None


class OptionOut(BaseModel):
    id: str
    text: str
    order_index: Optional[int] = None

    class Config:
        from_attributes = True


class QuestionOut(BaseModel):
    id: str
    text: str
    category: Optional[str] = None
    order_index: Optional[int] = None
    options: List[OptionOut] = []

    class Config:
        from_attributes = True


app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://badipro.ru"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


Base.metadata.create_all(bind=engine)


@app.post("/users/{user_id}/test-results")
def save_test_results(user_id: str, test_data: TestResultsCreate, db: Session = Depends(get_db)):
    try:
        user = db.query(User).filter_by(id=user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        test_completed = getattr(user, 'test_completed', False) or False
        can_retake = getattr(user, 'can_retake_test', True) or True

        if test_completed and not can_retake:
            raise HTTPException(
                status_code=403,
                detail="Вы уже прошли тест и не можете пройти его повторно"
            )

        if test_completed:
            db.query(Answer).filter_by(user_id=user_id).delete()

        for test_answer in test_data.answers:
            if not test_answer.question_id:
                raise HTTPException(status_code=400, detail="question_id is required")
            # Проверяем что вопрос существует
            question = db.query(Question).filter_by(id=test_answer.question_id).first()
            if not question:
                raise HTTPException(status_code=404, detail=f"Question {test_answer.question_id} not found")

            answer_record = Answer(
                user_id=user_id,
                question_id=test_answer.question_id,
                answer=test_answer.answer,
                score=test_answer.answer_order
            )
            db.add(answer_record)

        try:
            user.test_completed = True
        except Exception:
            pass

        db.commit()
    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise

    return {
        "status": "success",
        "user_id": user_id,
        "answers_count": len(test_data.answers),
        "message": "Test results saved successfully"
    }

@app.post("/users", response_model=UserOut)
def create_user(user: UserCreate, db: Session = Depends(get_db)):
    db_user = User(**user.model_dump())
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

@app.get("/users/by-telegram/{tg_id}", response_model=UserOut)
def get_user_by_tg(tg_id: int, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(telegram_id=tg_id).first()
    if not user:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="User not found")
    return user


@app.get("/professions")
def get_professions_list(db: Session = Depends(get_db)):
    professions = db.query(Profession).all()
    return professions


@app.get("/courses")
def get_courses_list(db: Session = Depends(get_db)):
    """Получить все курсы с провайдерами"""
    courses = (
        db.query(Course, CourseProvider.name.label("provider_name"))
        .outerjoin(CourseProvider, Course.provider_id == CourseProvider.id)
        .all()
    )
    return [
        {
            "id": c.Course.id,
            "name": c.Course.name,
            "description": c.Course.description,
            "duration": c.Course.duration,
            "url": c.Course.url,
            "provider_name": c.provider_name
        }
        for c in courses
    ]


@app.get("/users/{user_id}/my-courses")
def get_user_courses(user_id: str, db: Session = Depends(get_db)):
    """Получить курсы пользователя с сортировкой по статусу"""
    user_courses = (
        db.query(UserCourse, Course, CourseProvider.name.label("provider_name"))
        .join(Course, UserCourse.course_id == Course.id)
        .outerjoin(CourseProvider, Course.provider_id == CourseProvider.id)
        .filter(UserCourse.user_id == user_id)
        .order_by(
            # Сортировка: in_progress=1, completed=2, cancelled=3
            case(
                (UserCourse.status == "in_progress", 1),
                (UserCourse.status == "completed", 2),
                (UserCourse.status == "cancelled", 3),
                else_=4
            ),
            UserCourse.started_at.desc()
        )
        .all()
    )

    status_labels = {
        "in_progress": "В процессе",
        "completed": "Завершён",
        "cancelled": "Отменён"
    }
    status_icons = {
        "in_progress": "🔄",
        "completed": "✅",
        "cancelled": "❌"
    }

    return [
        {
            "id": uc.UserCourse.id,
            "course_id": uc.UserCourse.course_id,
            "name": uc.Course.name,
            "description": uc.Course.description,
            "duration": uc.Course.duration,
            "url": uc.Course.url,
            "provider_name": uc.provider_name,
            "status": uc.UserCourse.status,
            "status_label": status_labels.get(uc.UserCourse.status, uc.UserCourse.status),
            "status_icon": status_icons.get(uc.UserCourse.status, "❓"),
            "started_at": uc.UserCourse.started_at.isoformat() if uc.UserCourse.started_at else None,
            "completed_at": uc.UserCourse.completed_at.isoformat() if uc.UserCourse.completed_at else None
        }
        for uc in user_courses
    ]


@app.post("/users/{user_id}/courses/{course_id}/enroll")
def enroll_course(user_id: str, course_id: str, db: Session = Depends(get_db)):
    """Записать пользователя на курс"""
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    course = db.query(Course).filter_by(id=course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    # Проверяем, не записан ли уже
    existing = db.query(UserCourse).filter_by(user_id=user_id, course_id=course_id).first()
    if existing:
        return {"message": "Already enrolled"}

    enrollment = UserCourse(
        user_id=user_id,
        course_id=course_id,
        status="in_progress"
    )
    db.add(enrollment)
    db.commit()

    return {"message": "Enrolled successfully"}


@app.patch("/users/{user_id}/courses/{uc_id}/status")
def update_user_course_status(user_id: str, uc_id: str, status: str, db: Session = Depends(get_db)):
    """Обновить статус курса пользователя"""
    if status not in ("in_progress", "completed", "cancelled"):
        raise HTTPException(status_code=400, detail="Invalid status")

    uc = db.query(UserCourse).filter_by(id=uc_id, user_id=user_id).first()
    if not uc:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    uc.status = status
    if status == "completed":
        from datetime import datetime
        uc.completed_at = datetime.utcnow()
    else:
        uc.completed_at = None

    db.commit()
    return {"message": "Status updated"}


@app.get("/professions/{profession_id}", response_model=ProfessionDetailOut)
def get_profession_detail(profession_id: str, db: Session = Depends(get_db)):
    prof = db.query(Profession).filter_by(id=profession_id).first()
    if not prof:
        raise HTTPException(status_code=404, detail="Profession not found")

    # Получаем требования
    reqs = db.query(Requirement).join(
        profession_requirements,
        profession_requirements.c.requirement_id == Requirement.id
    ).filter(
        profession_requirements.c.profession_id == profession_id
    ).all()

    # Получаем навыки (skills) — пока заглушка, т.к. нет импорта
    skills_list = []

    # Получаем курсы для профессии
    courses = (
        db.query(Course, CourseProvider.name.label("provider_name"))
        .join(profession_courses, profession_courses.c.course_id == Course.id)
        .outerjoin(CourseProvider, Course.provider_id == CourseProvider.id)
        .filter(profession_courses.c.profession_id == profession_id)
        .all()
    )

    courses_out = [
        CourseMiniOut(
            id=c.Course.id,
            name=c.Course.name,
            description=c.Course.description,
            duration=c.Course.duration,
            url=c.Course.url,
            provider_name=c.provider_name
        )
        for c in courses
    ]

    return ProfessionDetailOut(
        id=prof.id,
        name=prof.name,
        description=prof.description,
        min_age=prof.min_age,
        category=prof.category,
        requirements=[r.text for r in reqs],
        skills=skills_list,
        courses=courses_out
    )


# --- LLM Personal Test ---
@app.post("/users/{user_id}/generate-personal-questions")
def generate_questions(user_id: str, data: PersonalTestRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Собираем данные о профессиях
    professions = db.query(Profession).all()
    professions_data = []
    for p in professions:
        reqs = db.query(Requirement).join(
            profession_requirements,
            profession_requirements.c.requirement_id == Requirement.id
        ).filter(
            profession_requirements.c.profession_id == p.id
        ).all()
        professions_data.append({
            "name": p.name,
            "description": p.description or "",
            "requirements": [r.text for r in reqs]
        })

    questions = generate_personal_questions(data.main_answers, professions_data, db)
    return {"questions": questions}


@app.post("/users/{user_id}/get-recommendations")
def get_llm_recommendations(user_id: str, data: PersonalTestRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Собираем данные о профессиях
    professions = db.query(Profession).all()
    professions_data = []
    for p in professions:
        reqs = db.query(Requirement).join(
            profession_requirements,
            profession_requirements.c.requirement_id == Requirement.id
        ).filter(
            profession_requirements.c.profession_id == p.id
        ).all()
        professions_data.append({
            "id": p.id,
            "name": p.name,
            "description": p.description or "",
            "min_age": p.min_age,
            "requirements": [r.text for r in reqs]
        })

    # Разделяем основные и персональные ответы
    main_answers = [a for a in data.main_answers if not a.get("question_id", "").startswith("personal_")]
    personal_answers = [a for a in data.main_answers if a.get("question_id", "").startswith("personal_")]

    # Инвалидируем сессию ПЕРЕД долгим LLM-запросом
    db.invalidate()

    recommendations = match_profession(main_answers, personal_answers, professions_data, data.age or user.age or 18)

    # Создаём новую сессию для сохранения
    db = SessionLocal()

    try:
        # Создаём маппинг name -> id для поиска
        prof_name_to_id = {p["name"]: p["id"] for p in professions_data}

        # Сохраняем топ-5 в таблицу recommendations
        db.query(Recommendation).filter_by(user_id=user_id).delete()

        for rec in recommendations[:5]:
            prof_name = rec.get("profession", "")
            prof_id = prof_name_to_id.get(prof_name)

            rec_record = Recommendation(
                user_id=user_id,
                profession_id=prof_id,
                score=rec.get("score", 0),
                reason=rec.get("reason")
            )
            db.add(rec_record)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return recommendations[:5]


@app.get("/users/{user_id}/recommendations")
def get_stored_recommendations(user_id: str, db: Session = Depends(get_db)):
    """Получить сохранённые рекомендации из БД (без вызова LLM)"""
    recs = (
        db.query(Recommendation, Profession.name.label("profession_name"))
        .outerjoin(Profession, Recommendation.profession_id == Profession.id)
        .filter(Recommendation.user_id == user_id)
        .order_by(Recommendation.score.desc())
        .all()
    )
    return [
        {
            "profession_id": r.Recommendation.profession_id,
            "profession": r.profession_name or "Неизвестно",
            "score": r.Recommendation.score,
            "reason": r.Recommendation.reason
        }
        for r in recs
    ]


@app.patch("/users/{user_id}/retake-permission")
def update_retake_permission(user_id: str, data: UserRetakeUpdate, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        user.can_retake_test = data.can_retake_test
        db.commit()
        db.refresh(user)
        return {
            "user_id": user.id,
            "can_retake_test": user.can_retake_test,
            "message": "Retake permission updated successfully"
        }
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Column can_retake_test does not exist. Run migration first."
        )


@app.get("/questions", response_model=List[QuestionOut])
def get_questions(db: Session = Depends(get_db)):
    """Получить все вопросы с вариантами ответов, отсортированные по order_index"""
    questions = db.query(Question).order_by(Question.order_index).all()
    return questions


# ============================================
# ADMIN ENDPOINTS
# ============================================

class AdminUserOut(BaseModel):
    id: str
    telegram_id: int
    full_name: Optional[str] = None
    age: Optional[int] = None
    test_completed: Optional[bool] = None
    is_admin: Optional[bool] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AdminToggle(BaseModel):
    is_admin: bool


class ProfessionCreate(BaseModel):
    name: str
    description: Optional[str] = None
    min_age: Optional[int] = None
    category: Optional[str] = None


class CourseCreate(BaseModel):
    name: str
    description: Optional[str] = None
    duration: Optional[int] = None
    url: Optional[str] = None


class QuestionCreate(BaseModel):
    text: str
    category: Optional[str] = None
    options: List[str] = []


@app.get("/admin/users", response_model=List[AdminUserOut])
def admin_get_users(db: Session = Depends(get_db)):
    return db.query(User).all()


@app.patch("/admin/users/{user_id}/admin")
def admin_toggle_admin(user_id: str, data: AdminToggle, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_admin = data.is_admin
    db.commit()
    return {"message": "Admin status updated"}


@app.delete("/admin/users/{user_id}")
def admin_delete_user(user_id: str, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(user)
    db.commit()
    return {"message": "User deleted"}


@app.post("/admin/professions")
def admin_create_profession(data: ProfessionCreate, db: Session = Depends(get_db)):
    prof = Profession(**data.model_dump())
    db.add(prof)
    db.commit()
    db.refresh(prof)
    return prof


@app.put("/admin/professions/{prof_id}")
def admin_update_profession(prof_id: str, data: ProfessionCreate, db: Session = Depends(get_db)):
    prof = db.query(Profession).filter_by(id=prof_id).first()
    if not prof:
        raise HTTPException(status_code=404, detail="Profession not found")
    for key, value in data.model_dump().items():
        setattr(prof, key, value)
    db.commit()
    db.refresh(prof)
    return prof


@app.delete("/admin/professions/{prof_id}")
def admin_delete_profession(prof_id: str, db: Session = Depends(get_db)):
    prof = db.query(Profession).filter_by(id=prof_id).first()
    if not prof:
        raise HTTPException(status_code=404, detail="Profession not found")
    db.delete(prof)
    db.commit()
    return {"message": "Profession deleted"}


@app.post("/admin/courses")
def admin_create_course(data: CourseCreate, db: Session = Depends(get_db)):
    course = Course(**data.model_dump())
    db.add(course)
    db.commit()
    db.refresh(course)
    return course


@app.put("/admin/courses/{course_id}")
def admin_update_course(course_id: str, data: CourseCreate, db: Session = Depends(get_db)):
    course = db.query(Course).filter_by(id=course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    for key, value in data.model_dump().items():
        setattr(course, key, value)
    db.commit()
    db.refresh(course)
    return course


@app.delete("/admin/courses/{course_id}")
def admin_delete_course(course_id: str, db: Session = Depends(get_db)):
    course = db.query(Course).filter_by(id=course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    db.delete(course)
    db.commit()
    return {"message": "Course deleted"}


@app.post("/admin/questions")
def admin_create_question(data: QuestionCreate, db: Session = Depends(get_db)):
    # Get max order_index
    max_order = db.query(Question).order_by(Question.order_index.desc()).first()
    next_order = (max_order.order_index + 1) if max_order and max_order.order_index is not None else 0

    question = Question(text=data.text, category=data.category, order_index=next_order)
    db.add(question)
    db.flush()

    for idx, opt_text in enumerate(data.options):
        option = QuestionOption(question_id=question.id, text=opt_text, order_index=idx)
        db.add(option)

    db.commit()
    db.refresh(question)
    return question


@app.put("/admin/questions/{question_id}")
def admin_update_question(question_id: str, data: QuestionCreate, db: Session = Depends(get_db)):
    question = db.query(Question).filter_by(id=question_id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    
    question.text = data.text
    question.category = data.category
    
    # Удаляем старые варианты и добавляем новые
    db.query(QuestionOption).filter_by(question_id=question_id).delete()
    for idx, opt_text in enumerate(data.options):
        option = QuestionOption(question_id=question_id, text=opt_text, order_index=idx)
        db.add(option)
    
    db.commit()
    db.refresh(question)
    return question


@app.delete("/admin/questions/{question_id}")
def admin_delete_question(question_id: str, db: Session = Depends(get_db)):
    question = db.query(Question).filter_by(id=question_id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    db.delete(question)
    db.commit()
    return {"message": "Question deleted"}


# ===== УПРАВЛЕНИЕ СВЯЗЯМИ ПРОФЕССИЙ (Requirements & Skills) =====

@app.get("/admin/requirements")
def get_all_requirements(db: Session = Depends(get_db)):
    return db.query(Requirement).all()

@app.get("/admin/skills")
def get_all_skills(db: Session = Depends(get_db)):
    return db.query(Skill).all()

@app.get("/admin/professions/{prof_id}/requirements")
def get_prof_requirements(prof_id: str, db: Session = Depends(get_db)):
    return db.query(Requirement).join(profession_requirements).filter(profession_requirements.c.profession_id == prof_id).all()

@app.get("/admin/professions/{prof_id}/skills")
def get_prof_skills(prof_id: str, db: Session = Depends(get_db)):
    from sqlalchemy import Table, MetaData
    meta = MetaData()
    prof_skills = Table('profession_skills', meta, autoload_with=db.get_bind())
    return db.query(Skill).join(prof_skills, Skill.id == prof_skills.c.skill_id).filter(prof_skills.c.profession_id == prof_id).all()

@app.post("/admin/professions/{prof_id}/requirements")
def add_prof_requirement(prof_id: str, req_id: str = Query(...), db: Session = Depends(get_db)):
    try:
        db.execute(profession_requirements.insert().values(profession_id=prof_id, requirement_id=req_id))
        db.commit()
        return {"message": "Added"}
    except:
        db.rollback()
        raise HTTPException(400, "Ошибка добавления")

@app.delete("/admin/professions/{prof_id}/requirements/{req_id}")
def remove_prof_requirement(prof_id: str, req_id: str, db: Session = Depends(get_db)):
    db.execute(profession_requirements.delete().where(
        (profession_requirements.c.profession_id == prof_id) &
        (profession_requirements.c.requirement_id == req_id)
    ))
    db.commit()
    return {"message": "Removed"}

@app.post("/admin/professions/{prof_id}/skills")
def add_prof_skill(prof_id: str, skill_id: str = Query(...), db: Session = Depends(get_db)):
    try:
        from sqlalchemy import Table, MetaData
        meta = MetaData()
        prof_skills = Table('profession_skills', meta, autoload_with=db.get_bind())
        db.execute(prof_skills.insert().values(profession_id=prof_id, skill_id=skill_id))
        db.commit()
        return {"message": "Added"}
    except:
        db.rollback()
        raise HTTPException(400, "Ошибка добавления")

@app.delete("/admin/professions/{prof_id}/skills/{skill_id}")
def remove_prof_skill(prof_id: str, skill_id: str, db: Session = Depends(get_db)):
    from sqlalchemy import Table, MetaData
    meta = MetaData()
    prof_skills = Table('profession_skills', meta, autoload_with=db.get_bind())
    db.execute(prof_skills.delete().where(
        (prof_skills.c.profession_id == prof_id) &
        (prof_skills.c.skill_id == skill_id)
    ))
    db.commit()
    return {"message": "Removed"}
