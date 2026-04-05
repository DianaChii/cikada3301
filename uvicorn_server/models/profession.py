import uuid
from sqlalchemy import Column, String, Text, Integer
from database import Base

class Profession(Base):
    __tablename__ = "professions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255))
    description = Column(Text, nullable=True)
    min_age = Column(Integer, nullable=True)
    category = Column(String(100), nullable=True)