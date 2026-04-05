from database import SessionLocal

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        try:
            db.close()
        except Exception:
            # Соединение уже разорвано (например, после долгого LLM-запроса)
            pass