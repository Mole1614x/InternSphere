"""Inspect or reconcile only registered, aged project storage intents.

Run in the matching configured storage environment; read-only by default.
"""
import argparse
from datetime import timedelta
from sqlalchemy import select
from app.db.connection import get_session_factory
from app.models import ProjectStorageCleanup, ProjectFile
from app.services import projects

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply",action="store_true")
    args=parser.parse_args()
    cutoff=projects.now()-timedelta(hours=1)
    with get_session_factory()() as db:
        rows=db.execute(select(ProjectStorageCleanup.storage_key,ProjectStorageCleanup.provider)
            .where(ProjectStorageCleanup.created_at<cutoff).order_by(ProjectStorageCleanup.id).limit(200)).all()
    count=0
    for key,provider in rows:
        with get_session_factory()() as db:
            exists=db.scalar(select(ProjectFile.id).where(ProjectFile.storage_key==key))
        if not exists:
            count+=1
            if args.apply:projects.cleanup_object(key,provider)
    print(f"{count} aged unreferenced storage intents inspected; apply={args.apply}. Failed deletes remain queued.")

if __name__=="__main__":main()
