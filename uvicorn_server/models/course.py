import uuid
from sqlalchemy import Column, String, Text, Integer, ForeignKey, Table, Enum, TIMESTAMP
from sqlalchemy.sql import func
from database import Base

# Association table: profession <-> course
profession_courses = Table(
    'professions_courses',
    Base.metadata,
    Column('profession_id', String(36), ForeignKey('professions.id', ondelete='CASCADE'), primary_key=True),
    Column('course_id', String(36), ForeignKey('courses.id', ondelete='CASCADE'), primary_key=True)
)


class CourseProvider(Base):
    __tablename__ = "course_providers"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False)
    logo_url = Column(String(500), nullable=True)
    website = Column(String(500), nullable=True)


class Course(Base):
    __tablename__ = "courses"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    duration = Column(Integer, nullable=True)  # срок в часах/днях
    url = Column(String(500), nullable=True)
    provider_id = Column(String(36), ForeignKey("course_providers.id", ondelete="SET NULL"), nullable=True)


class UserCourse(Base):
    __tablename__ = "user_courses"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"))
    course_id = Column(String(36), ForeignKey("courses.id", ondelete="CASCADE"))
    status = Column(Enum('in_progress', 'completed', 'cancelled', name='user_course_status'), default='in_progress')
    started_at = Column(TIMESTAMP, server_default=func.now())
    completed_at = Column(TIMESTAMP, nullable=True)
