"""Seed synthetic users, employee records, default settings, and initial document metadata."""

import json
from pathlib import Path
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import get_settings
from app.models import AppSetting, Document, DocumentVersion, User

# Synthetic demo accounts displayed as quick-pick chips on the Login page (Section 2).
DEMO_ACCOUNTS = [
    {
        "label": "Aarav Mehta · Full-Time (Pune)",
        "email": "aarav.employee@kestrel.demo",
        "password": "DemoUser@2026",
        "role": "employee",
        "employee_id": "KS-1042",
        "employment_type": "full_time",
        "location": "Pune",
        "job_title": "Senior Backend Engineer",
    },
    {
        "label": "Diya Sharma · Intern (Delhi)",
        "email": "diya.intern@kestrel.demo",
        "password": "DemoUser@2026",
        "role": "employee",
        "employee_id": "KS-2089",
        "employment_type": "intern",
        "location": "Delhi",
        "job_title": "Product Design Intern",
    },
    {
        "label": "Meera Nair · HR Partner",
        "email": "meera.hr@kestrel.demo",
        "password": "DemoHr@2026",
        "role": "hr",
        "employee_id": "KS-0114",
        "employment_type": "full_time",
        "location": "Pune",
        "job_title": "People Operations Lead",
    },
    {
        "label": "Rohan Kulkarni · System Admin",
        "email": "rohan.admin@kestrel.demo",
        "password": "DemoAdmin@2026",
        "role": "admin",
        "employee_id": "KS-0007",
        "employment_type": "full_time",
        "location": "Bengaluru",
        "job_title": "HR Systems Administrator",
    },
]

SYNTHETIC_EMPLOYEES = {
    "KS-1042": {
        "employee_id": "KS-1042",
        "full_name": "Aarav Mehta",
        "role": "employee",
        "employment_type": "full_time",
        "location": "Pune",
        "job_title": "Senior Backend Engineer",
        "manager_name": "Vikram Rao",
        "join_date": "2024-03-18",
        "leave_balances": {"annual": 16, "sick": 8, "casual": 4},
        "synthetic": True,
    },
    "KS-2089": {
        "employee_id": "KS-2089",
        "full_name": "Diya Sharma",
        "role": "employee",
        "employment_type": "intern",
        "location": "Delhi",
        "job_title": "Product Design Intern",
        "manager_name": "Ananya Iyer",
        "join_date": "2026-01-12",
        "leave_balances": {"annual": 0, "sick": 2, "casual": 3},
        "synthetic": True,
    },
    "KS-0114": {
        "employee_id": "KS-0114",
        "full_name": "Meera Nair",
        "role": "hr",
        "employment_type": "full_time",
        "location": "Pune",
        "job_title": "People Operations Lead",
        "manager_name": "VP People",
        "join_date": "2022-06-01",
        "leave_balances": {"annual": 19, "sick": 10, "casual": 5},
        "synthetic": True,
    },
    "KS-0007": {
        "employee_id": "KS-0007",
        "full_name": "Rohan Kulkarni",
        "role": "admin",
        "employment_type": "full_time",
        "location": "Bengaluru",
        "job_title": "HR Systems Administrator",
        "manager_name": "CTO Office",
        "join_date": "2021-11-10",
        "leave_balances": {"annual": 20, "sick": 9, "casual": 5},
        "synthetic": True,
    },
}

INITIAL_DOCUMENT_CATALOG = [
    {
        "title": "Leave and Attendance Policy",
        "domain": "leave_attendance",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Leave_and_Attendance_Policy_v1.pdf",
                "file_type": "pdf",
                "effective_date": "2024-04-01",
                "status": "superseded",
                "has_ocr": False,
            },
            {
                "version_label": "v2",
                "file_name": "Leave_and_Attendance_Policy_v2.pdf",
                "file_type": "pdf",
                "effective_date": "2026-01-01",
                "status": "active",
                "has_ocr": False,
            },
        ],
    },
    {
        "title": "Benefits and Reimbursement Policy",
        "domain": "benefits_reimbursement",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Benefits_and_Reimbursement_Policy.pdf",
                "file_type": "pdf",
                "effective_date": "2025-10-01",
                "status": "active",
                "has_ocr": False,
            }
        ],
    },
    {
        "title": "Onboarding Guide",
        "domain": "onboarding",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Onboarding_Guide.pdf",
                "file_type": "pdf",
                "effective_date": "2025-07-01",
                "status": "active",
                "has_ocr": False,
            }
        ],
    },
    {
        "title": "Company Procedures and Code of Conduct",
        "domain": "company_procedures",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Company_Procedures_and_Code_of_Conduct.pdf",
                "file_type": "pdf",
                "effective_date": "2025-09-01",
                "status": "active",
                "has_ocr": False,
            }
        ],
    },
    {
        "title": "Travel Reimbursement Addendum (Scanned)",
        "domain": "benefits_reimbursement",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Travel_Reimbursement_Addendum_SCANNED.pdf",
                "file_type": "pdf",
                "effective_date": "2026-02-01",
                "status": "active",
                "has_ocr": True,
            }
        ],
    },
    {
        "title": "Hybrid Equipment Stipend Addendum (Mixed Scan)",
        "domain": "benefits_reimbursement",
        "access_level": "full_time",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Hybrid_Policy_Mixed_Scan.pdf",
                "file_type": "pdf",
                "effective_date": "2026-02-15",
                "status": "active",
                "has_ocr": True,
            }
        ],
    },
    {
        "title": "Annual Office Shutdown Notice Board Circular",
        "domain": "leave_attendance",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Notice_Board_Circular.jpg",
                "file_type": "jpg",
                "effective_date": "2026-03-01",
                "status": "active",
                "has_ocr": True,
            }
        ],
    },
    {
        "title": "Cafeteria Subsidy Memo (Poor Quality Scan)",
        "domain": "benefits_reimbursement",
        "access_level": "all",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "Old_Cafeteria_Subsidy_POOR_SCAN.pdf",
                "file_type": "pdf",
                "effective_date": "2023-05-01",
                "status": "active",
                "has_ocr": True,
            }
        ],
    },
    {
        "title": "HR Internal Compensation & Escalation Calibration",
        "domain": "company_procedures",
        "access_level": "hr_only",
        "versions": [
            {
                "version_label": "v1",
                "file_name": "HR_Internal_Calibration_Guidelines.pdf",
                "file_type": "pdf",
                "effective_date": "2026-01-15",
                "status": "active",
                "has_ocr": False,
            }
        ],
    },
]


def ensure_employees_json() -> Path:
    """Create data/employees.json with synthetic employee records if missing."""
    settings = get_settings()
    emp_path = settings.data_dir / "employees.json"
    if not emp_path.exists():
        emp_path.write_text(json.dumps(SYNTHETIC_EMPLOYEES, indent=2), encoding="utf-8")
    return emp_path


def seed_database(db: Session) -> None:
    """Idempotently seed demo users, default settings, and initial document catalog."""
    settings = get_settings()
    ensure_employees_json()

    # 1. Seed users
    for acc in DEMO_ACCOUNTS:
        existing = db.query(User).filter(User.email == acc["email"]).first()
        if existing is None:
            db.add(
                User(
                    email=acc["email"],
                    hashed_password=hash_password(acc["password"]),
                    full_name=acc["label"].split(" · ")[0],
                    role=acc["role"],
                    employee_id=acc["employee_id"],
                    employment_type=acc["employment_type"],
                    location=acc["location"],
                    job_title=acc["job_title"],
                    is_active=True,
                )
            )
    db.flush()

    # 2. Seed default runtime settings if absent
    default_settings = {
        "sufficiency_threshold": {"value": settings.sufficiency_threshold},
        "max_investigation_rounds": {"value": settings.max_investigation_rounds},
        "trusted_domains": {"value": settings.trusted_domain_list},
        "llm_provider": {"value": settings.llm_provider},
        "ocr_min_chars_per_page": {"value": settings.ocr_min_chars_per_page},
        "ocr_dpi": {"value": settings.ocr_dpi},
        "ocr_language": {"value": settings.ocr_language},
        "ocr_low_confidence_threshold": {"value": settings.ocr_low_confidence_threshold},
    }
    for key, val in default_settings.items():
        if db.get(AppSetting, key) is None:
            db.add(AppSetting(key=key, value_json=val))

    # 3. Seed document catalog if empty (actual files generated by scripts/generate_sample_docs.py)
    if db.query(Document).count() == 0:
        admin_user = db.query(User).filter(User.role == "admin").first()
        for doc_spec in INITIAL_DOCUMENT_CATALOG:
            doc = Document(
                title=doc_spec["title"],
                domain=doc_spec["domain"],
                access_level=doc_spec["access_level"],
            )
            db.add(doc)
            db.flush()
            for ver in doc_spec["versions"]:
                file_path = str((settings.sample_docs_dir / ver["file_name"]).resolve())
                db.add(
                    DocumentVersion(
                        document_id=doc.id,
                        version_label=ver["version_label"],
                        file_name=ver["file_name"],
                        file_path=file_path,
                        file_type=ver["file_type"],
                        effective_date=ver["effective_date"],
                        status=ver["status"],
                        has_ocr=ver["has_ocr"],
                        is_indexed=False,
                        uploaded_by=admin_user.id if admin_user else None,
                    )
                )

    db.commit()
