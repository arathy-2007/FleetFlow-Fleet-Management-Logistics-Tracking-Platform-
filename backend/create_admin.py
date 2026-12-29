
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from database import SessionLocal
from models import User
from crud import get_user_by_email
from security import hash_password


email_validator = TypeAdapter(EmailStr)


def create_admin():
    db: Session = SessionLocal()

    try:
        existing_admin = (
            db.query(User)
            .filter(User.role == "admin")
            .first()
        )

        if existing_admin:
            print("An administrator account already exists.")
            return

        full_name = input("Enter administrator name: ").strip()
        email = input("Enter administrator email: ").strip().lower()

        if not full_name:
            print("Name cannot be empty.")
            return

        if len(full_name) > 100:
            print("Name cannot exceed 100 characters.")
            return

        try:
            email = str(email_validator.validate_python(email))
        except ValidationError:
            print("Please enter a valid email address.")
            return

        if len(email) > 150:
            print("Email cannot exceed 150 characters.")
            return

        if get_user_by_email(db, email):
            print("An account with this email already exists.")
            return

        password = getpass("Enter administrator password: ")
        confirm_password = getpass("Confirm administrator password: ")

        if len(password) < 8:
            print("Password must contain at least 8 characters.")
            return

        if len(password) > 128:
            print("Password cannot exceed 128 characters.")
            return

        if password != confirm_password:
            print("Passwords do not match.")
            return

        admin = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role="admin",
            is_active=True
        )

        db.add(admin)
        db.commit()

        print("Administrator account created successfully!")

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    create_admin()
