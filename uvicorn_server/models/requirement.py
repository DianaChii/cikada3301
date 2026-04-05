import uuid
from sqlalchemy import Column, String, Text, ForeignKey, Table
from sqlalchemy.orm import relationship
from database import Base

# Association table: profession <-> requirement
profession_requirements = Table(
    'professions_requirements',
    Base.metadata,
    Column('profession_id', String(36), ForeignKey('professions.id', ondelete='CASCADE'), primary_key=True),
    Column('requirement_id', String(36), ForeignKey('requirements.id', ondelete='CASCADE'), primary_key=True)
)


class Requirement(Base):
    __tablename__ = "requirements"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    text = Column(Text, nullable=False)

