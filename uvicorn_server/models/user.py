import uuid
from sqlalchemy import Column, BigInteger, Integer, String, TIMESTAMP, DateTime, Boolean
from sqlalchemy.sql import func
from database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    telegram_id = Column(BigInteger, unique=True)
    full_name = Column(String(255))
    birth_date = Column(DateTime)
    phone = Column(String(50))
    email = Column(String(255))
    age = Column(Integer)
    education_level = Column(String(100))
    test_completed = Column(Boolean, default=False)
    can_retake_test = Column(Boolean, default=True)
    is_admin = Column(Boolean, default=False)
    created_at = Column(TIMESTAMP, server_default=func.now())