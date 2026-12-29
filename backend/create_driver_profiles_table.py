
from database import engine
from models import DriverProfile

DriverProfile.__table__.create(
    bind=engine,
    checkfirst=True
)

print("Driver profiles table is ready.")
