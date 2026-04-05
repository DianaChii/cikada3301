from pydantic import BaseModel, field_serializer
from datetime import datetime
from typing import Optional

class UserCreate(BaseModel):
    telegram_id: int
    full_name: str
    birth_date: datetime
    phone: str
    email: str
    age: Optional[int] = None
    education_level: Optional[str] = None

class UserOut(BaseModel):
    id: str
    telegram_id: int
    full_name: Optional[str] = None
    birth_date: Optional[datetime] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    age: Optional[int] = None
    education_level: Optional[str] = None
    test_completed: Optional[bool] = None
    can_retake_test: Optional[bool] = None
    is_admin: Optional[bool] = None
    created_at: Optional[datetime] = None

    @field_serializer('birth_date', 'created_at')
    def serialize_dt(self, v: datetime | None) -> str | None:
        if v is None:
            return None
        return v.isoformat()

    class Config:
        from_attributes = True