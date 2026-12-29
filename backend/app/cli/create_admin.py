"""Interactive local bootstrap; no public administrator registration endpoint."""
import argparse
import getpass
import sys

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import DatabaseConfigurationError
from app.db.connection import get_session_factory
from app.schemas.auth import AdminCreateRequest
from app.services.auth import AdminRoleMissingError, DuplicateAccountError, create_admin


def main() -> int:
    parser = argparse.ArgumentParser(description="Create an administrator in the migrated database.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    if not sys.stdin.isatty():
        print("Run this command in an interactive terminal so the password is never echoed.", file=sys.stderr)
        return 1
    password = getpass.getpass("Choose administrator password (12–128 characters): ")
    if password != getpass.getpass("Confirm password: "):
        print("Passwords do not match.", file=sys.stderr)
        return 1
    try:
        data = AdminCreateRequest(email=args.email, full_name=args.name, password=password)
        with get_session_factory()() as db:
            user = create_admin(db, data)
            print(f"Created Administrator account (user ID {user.id}).")
    except ValidationError:
        print("Invalid email, name, or password length.", file=sys.stderr)
        return 1
    except (DuplicateAccountError, AdminRoleMissingError) as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except (DatabaseConfigurationError, SQLAlchemyError):
        print("Database unavailable or not migrated. Check configuration and migrations.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
