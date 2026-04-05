import uuid
from sqlalchemy import Column, String, Integer, Text, ForeignKey
from database import Base

class Answer(Base):
    __tablename__ = "answers"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id"))
    question_id = Column(String(36), nullable=False)  # обязательный, без FK
    answer = Column(Text)
    score = Column(Integer)
