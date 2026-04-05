from sqlalchemy.orm import Session
from models.skill import UserSkill
from models.profession import Profession

def get_recommendations(user_id: str, db: Session):
    skills = db.query(UserSkill).filter_by(user_id=user_id).all()
    professions = db.query(Profession).all()

    result = []
    for p in professions:
        score = sum([s.level for s in skills])
        result.append({"profession": p.name, "score": score})

    return sorted(result, key=lambda x: x["score"], reverse=True)[:5]