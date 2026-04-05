import uuid
from sqlalchemy import Column, String, Float, Text, ForeignKey, TIMESTAMP
from sqlalchemy.sql import func
from database import Base


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"))
    profession_id = Column(String(36))
    score = Column(Float)
    reason = Column(Text, nullable=True)
    created_at = Column(TIMESTAMP, server_default=func.now())

