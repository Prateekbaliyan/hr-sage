"""Generate realistic synthetic HR policy documents (PDF, DOCX, scanned PDF, mixed PDF, JPG)
for Kestrel Systems Pvt. Ltd. so every RAG, OCR, diff, conflict, and fallback scenario
can be demonstrated cleanly.
"""

from pathlib import Path
import random
import pymupdf
from fpdf import FPDF
from fpdf.enums import XPos, YPos
from docx import Document as DocxDocument
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "sample_docs"


class PolicyPDF(FPDF):
    """Minimal policy PDF layout with header and page footer."""

    def __init__(self, title: str, version: str, effective_date: str):
        super().__init__()
        self.doc_title = title
        self.version = version
        self.effective_date = effective_date
        self.set_auto_page_break(auto=True, margin=18)

    def header(self) -> None:
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(31, 92, 77)
        self.cell(
            0,
            6,
            "KESTREL SYSTEMS PVT. LTD. | INTERNAL HR POLICY (SYNTHETIC DEMO)",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.set_font("Helvetica", "", 8)
        self.set_text_color(107, 106, 99)
        self.cell(
            0,
            5,
            f"{self.doc_title}  |  Version: {self.version}  |  Effective: {self.effective_date}",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.line(10, self.get_y() + 1, 200, self.get_y() + 1)
        self.ln(5)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(107, 106, 99)
        self.cell(0, 8, f"Page {self.page_no()} - Synthetic document for HR SAGE evaluation", align="C")


def write_pdf(filename: str, title: str, version: str, effective_date: str, sections: list[tuple[str, str]]) -> Path:
    """Write a structured multi-section PDF using fpdf2."""
    pdf = PolicyPDF(title=title, version=version, effective_date=effective_date)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.set_text_color(34, 38, 43)
    pdf.multi_cell(pdf.epw, 8, title, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(3)

    for heading, body in sections:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_text_color(31, 92, 77)
        pdf.multi_cell(pdf.epw, 6, heading, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(34, 38, 43)
        pdf.multi_cell(pdf.epw, 5.5, body, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.ln(3)

    out_path = OUT_DIR / filename
    pdf.output(str(out_path))
    return out_path


def write_docx(filename: str, title: str, version: str, effective_date: str, sections: list[tuple[str, str]]) -> Path:
    """Write a structured DOCX counterpart for the policy."""
    doc = DocxDocument()
    doc.add_heading(f"Kestrel Systems Pvt. Ltd. - {title}", level=1)
    meta = doc.add_paragraph(f"Version: {version} | Effective Date: {effective_date} | Synthetic Demo Data")
    meta.italic = True
    for heading, body in sections:
        doc.add_heading(heading, level=2)
        for para in body.split("\n\n"):
            doc.add_paragraph(para.strip())
    out_path = OUT_DIR / filename
    doc.save(str(out_path))
    return out_path


def degrade_image(img: Image.Image, angle: float, noise_level: int, blur_radius: float, contrast: float) -> Image.Image:
    """Simulate a real-world scanner or phone camera capture using Pillow."""
    gray = img.convert("L")
    if contrast != 1.0:
        gray = ImageEnhance.Contrast(gray).enhance(contrast)
    if blur_radius > 0:
        gray = gray.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    rotated = gray.rotate(angle, expand=True, fillcolor=242)

    if noise_level > 0:
        rng = random.Random(42)
        pixels = rotated.load()
        w, h = rotated.size
        # Apply sparse salt-and-pepper / paper grain noise
        step = 3 if noise_level < 20 else 1
        for y in range(0, h, step):
            for x in range(0, w, step):
                delta = rng.randint(-noise_level, noise_level)
                val = max(0, min(255, pixels[x, y] + delta))
                pixels[x, y] = val
    return rotated.convert("RGB")


def rasterize_pdf_to_scanned_pdf(
    src_pdf: Path,
    dest_pdf: Path,
    dpi: int = 200,
    angle: float = 1.4,
    noise_level: int = 12,
    blur_radius: float = 0.3,
    contrast: float = 0.95,
    pages_to_rasterize: set[int] | None = None,
) -> None:
    """Convert selected (or all) pages of a PDF to pure image pages with zero text layer."""
    src = pymupdf.open(str(src_pdf))
    out = pymupdf.open()
    tmp_dir = OUT_DIR / "_tmp_pages"
    tmp_dir.mkdir(exist_ok=True)

    for idx, page in enumerate(src):
        if pages_to_rasterize is not None and idx not in pages_to_rasterize:
            out.insert_pdf(src, from_page=idx, to_page=idx)
            continue
        pix = page.get_pixmap(dpi=dpi)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        degraded = degrade_image(
            img, angle=angle, noise_level=noise_level, blur_radius=blur_radius, contrast=contrast
        )
        img_path = tmp_dir / f"{dest_pdf.stem}_p{idx}.jpg"
        degraded.save(str(img_path), format="JPEG", quality=88)
        new_page = out.new_page(width=page.rect.width, height=page.rect.height)
        new_page.insert_image(new_page.rect, filename=str(img_path))

    out.save(str(dest_pdf), deflate=True)
    src.close()
    out.close()
    for f in tmp_dir.glob("*.jpg"):
        f.unlink()
    tmp_dir.rmdir()


def create_notice_board_jpg(dest_jpg: Path) -> None:
    """Generate a phone-photo-style office notice board circular JPG."""
    w, h = 1400, 1000
    img = Image.new("RGB", (w, h), (236, 231, 218))
    draw = ImageDraw.Draw(img)

    # Subtle header band
    draw.rectangle([60, 50, w - 60, 150], fill=(31, 92, 77))
    draw.text((90, 82), "KESTREL SYSTEMS PVT. LTD. - HR NOTICE BOARD CIRCULAR", fill=(251, 248, 242))

    lines = [
        "Circular Ref: KS/HR/2026/09   |   Effective Date: 2026-03-01   |   Version: v1",
        "",
        "Section 1.1 - Annual Year-End Office Shutdown (2026):",
        "All Kestrel Systems offices (Pune, Delhi, Bengaluru) will observe an annual",
        "company-wide shutdown from December 26, 2026 to December 31, 2026.",
        "These days are treated as paid company holidays and do NOT deduct",
        "from an employee's Annual Leave balance.",
        "",
        "Section 1.2 - Optional Festival Holiday Swap:",
        "Employees may swap up to 2 listed national holidays for regional",
        "festivals by submitting a request in HR SAGE at least 7 days prior.",
        "",
        "Section 1.3 - On-Call Support During Shutdown:",
        "Critical infrastructure engineers scheduled for shutdown on-call duty",
        "receive 1.5x compensatory off-days redeemable within 90 days.",
    ]
    y = 200
    for line in lines:
        draw.text((90, y), line, fill=(30, 34, 38))
        y += 42

    degraded = degrade_image(img, angle=-1.8, noise_level=14, blur_radius=0.4, contrast=0.92)
    degraded.save(str(dest_jpg), format="JPEG", quality=82)


def generate_all() -> None:
    """Generate the complete synthetic policy corpus in data/sample_docs/."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Leave and Attendance Policy v1 (Superseded)
    leave_v1_sections = [
        (
            "Section 1.1 - Scope and Applicability",
            "This policy applies to all full-time employees and interns of Kestrel Systems Pvt. Ltd. "
            "across Pune, Delhi, and Bengaluru offices effective 2024-04-01.",
        ),
        (
            "Section 2.1 - Annual Paid Leave",
            "Full-time employees are entitled to 18 working days of Annual Leave per calendar year, "
            "accrued at 1.5 days per month. A maximum of 5 unused Annual Leave days may be carried "
            "forward into the next calendar year. Any balance above 5 days lapses on December 31.",
        ),
        (
            "Section 2.2 - Sick Leave and Intern Leave",
            "Full-time employees receive 8 days of paid Sick Leave per year. Medical certificates are "
            "required for absences exceeding 2 consecutive days. Interns are not eligible for paid "
            "annual leave and may take up to 1 unpaid leave day per month.",
        ),
        (
            "Section 3.1 - Notice Period for Planned Leave",
            "Employees must submit planned leave requests exceeding 3 consecutive days at least "
            "5 working days in advance through the HR portal.",
        ),
    ]
    write_pdf("Leave_and_Attendance_Policy_v1.pdf", "Leave and Attendance Policy", "v1", "2024-04-01", leave_v1_sections)
    write_docx("Leave_and_Attendance_Policy_v1.docx", "Leave and Attendance Policy", "v1", "2024-04-01", leave_v1_sections)

    # 2. Leave and Attendance Policy v2 (Current Active)
    leave_v2_sections = [
        (
            "Section 1.1 - Scope and Applicability",
            "This updated policy supersedes v1 and applies to all full-time employees and interns "
            "of Kestrel Systems Pvt. Ltd. across Pune, Delhi, and Bengaluru offices effective 2026-01-01.",
        ),
        (
            "Section 2.1 - Annual Paid Leave",
            "Full-time employees are entitled to 22 working days of Annual Leave per calendar year, "
            "accrued at 1.83 days per month. A maximum of 8 unused Annual Leave days may be carried "
            "forward into the next calendar year. Leave encashment is available only upon separation.",
        ),
        (
            "Section 2.2 - Sick Leave and Intern Leave",
            "Full-time employees receive 10 days of paid Sick Leave per year. A medical certificate is "
            "required only for absences exceeding 3 consecutive working days. Interns (in Delhi, Pune, "
            "and Bengaluru) are entitled to 1 paid casual leave day per month (capped at 6 days per "
            "internship term) with manager approval.",
        ),
        (
            "Section 2.3 - Parental and Bereavement Leave",
            "Primary caregivers receive 26 weeks of paid Maternity Leave in alignment with applicable "
            "statutory provisions. Secondary caregivers receive 15 working days of paid Paternity Leave "
            "within 6 months of childbirth or adoption. Bereavement Leave is 5 working days.",
        ),
        (
            "Section 3.1 - Notice Period for Planned Leave",
            "Planned leave exceeding 3 consecutive working days requires at least 7 calendar days "
            "advance notice via HR SAGE or the HR portal. Emergency sick leave may be logged on the same day.",
        ),
        (
            "Section 4.2 - Hybrid Work and Remote Attendance Rules",
            "Full-time employees based in Pune and Bengaluru may work remotely up to 2 days per week "
            "with prior written manager approval. Interns across all locations must work on-site from "
            "their assigned office unless an explicit medical exception is approved by HR.",
        ),
    ]
    write_pdf("Leave_and_Attendance_Policy_v2.pdf", "Leave and Attendance Policy", "v2", "2026-01-01", leave_v2_sections)
    write_docx("Leave_and_Attendance_Policy_v2.docx", "Leave and Attendance Policy", "v2", "2026-01-01", leave_v2_sections)

    # 3. Benefits and Reimbursement Policy
    benefits_sections = [
        (
            "Section 1.1 - Group Medical Insurance",
            "Full-time employees are covered under Kestrel Systems' Group Medical Insurance with a "
            "Rs. 5,00,000 annual family floater (covering employee, spouse, and up to two children). "
            "Interns are covered under a Rs. 1,00,000 individual accident and hospitalization policy.",
        ),
        (
            "Section 2.1 - Home Internet Reimbursement",
            "Full-time employees working in hybrid mode may claim up to Rs. 1,500 per month against "
            "valid broadband invoices submitted by the 5th of the following month. Interns are not "
            "eligible for home internet reimbursement.",
        ),
        (
            "Section 3.1 - Domestic Business Travel and Lodging",
            "For approved business travel to Tier-1 cities (Mumbai, Delhi NCR, Bengaluru, Hyderabad, "
            "Chennai, Pune), hotel reimbursement caps are Rs. 4,500 per night for Individual Contributors "
            "and Engineers, and Rs. 7,000 per night for Engineering Managers and above. Meal per-diem "
            "is Rs. 1,200 per travel day without itemized receipts.",
        ),
        (
            "Section 4.1 - Statutory Provident Fund and Gratuity Reference",
            "Employees enrolled in Provident Fund (EPF) and Gratuity are governed by applicable Indian "
            "labour legislation and EPFO notifications. Specific statutory wage ceilings, interest rates, "
            "and statutory minimum service thresholds are determined by official government rules.",
        ),
    ]
    write_pdf("Benefits_and_Reimbursement_Policy.pdf", "Benefits and Reimbursement Policy", "v1", "2025-10-01", benefits_sections)
    write_docx("Benefits_and_Reimbursement_Policy.docx", "Benefits and Reimbursement Policy", "v1", "2025-10-01", benefits_sections)

    # 4. Onboarding Guide
    onboarding_sections = [
        (
            "Section 1.1 - Day-1 Verification Documents",
            "New joiners must upload or present original copies of: (1) PAN card, (2) Aadhaar or "
            "passport for address verification, (3) cancelled cheque or bank passbook front page, "
            "(4) signed Non-Disclosure Agreement (NDA), and (5) highest degree provisional or final certificate.",
        ),
        (
            "Section 2.1 - IT Asset Issuance and Access Setup",
            "IT Operations issues a company laptop on Day 1 during the 10:00 AM desk allocation slot. "
            "Employees must activate SSO and multi-factor authentication (MFA) before accessing company "
            "email, Git repositories, or VPN.",
        ),
        (
            "Section 3.1 - First-Week Onboarding Checklist",
            "Every new employee must complete five mandatory steps in Week 1: (1) HR Orientation session, "
            "(2) Manager role & 30-60-90 day expectation 1:1, (3) Information Security & POSH awareness "
            "training, (4) Buddy coffee sync, and (5) Payroll & tax declaration submission.",
        ),
    ]
    write_pdf("Onboarding_Guide.pdf", "Onboarding Guide", "v1", "2025-07-01", onboarding_sections)
    write_docx("Onboarding_Guide.docx", "Onboarding Guide", "v1", "2025-07-01", onboarding_sections)

    # 5. Company Procedures and Code of Conduct (contains deliberate conflict in Section 2.1)
    procedures_sections = [
        (
            "Section 1.1 - Workplace Ethics and Core Values",
            "Kestrel Systems Pvt. Ltd. maintains zero tolerance for harassment, discrimination, or "
            "unauthorized disclosure of client data. All staff must complete annual Code of Conduct attestation.",
        ),
        (
            "Section 2.1 - Work From Home and Core Hours Procedure",
            "All full-time employees across Pune, Delhi, and Bengaluru offices are permitted up to "
            "3 days per week of Work From Home without requiring prior manager approval, provided they "
            "remain reachable during core collaboration hours from 10:30 AM to 4:30 PM IST.",
        ),
        (
            "Section 3.1 - HR Ticket Escalation and Grievance Redressal",
            "Routine HR tickets are acknowledged within 24 business hours (Level 1 People Operations). "
            "Unresolved policy exceptions or workplace grievances escalate to the assigned HR Business "
            "Partner (Level 2) within 48 business hours, and formal ethics complaints go to the Ombuds Committee.",
        ),
    ]
    write_pdf("Company_Procedures_and_Code_of_Conduct.pdf", "Company Procedures and Code of Conduct", "v1", "2025-09-01", procedures_sections)
    write_docx("Company_Procedures_and_Code_of_Conduct.docx", "Company Procedures and Code of Conduct", "v1", "2025-09-01", procedures_sections)

    # 6. HR-only internal document (for RBAC access control tests)
    hr_only_sections = [
        (
            "Section 1.1 - HR Compensation Calibration Bands (Confidential HR Only)",
            "This internal HR-only guideline governs exceptional retention bonuses (up to 12% of fixed CTC) "
            "and discretionary relocation waivers approved solely by the VP of People. Employees must not "
            "be shown internal calibration band thresholds directly.",
        )
    ]
    write_pdf("HR_Internal_Calibration_Guidelines.pdf", "HR Internal Calibration Guidelines", "v1", "2026-01-15", hr_only_sections)

    # 7. Fully Scanned PDF (Travel Reimbursement Addendum)
    temp_travel = OUT_DIR / "_tmp_travel.pdf"
    travel_sections = [
        (
            "Section 1.1 - Airport Cab and Local Transit Caps",
            "Employees travelling on company business may claim airport cab transfers up to Rs. 1,800 "
            "per one-way trip in Tier-1 cities. Public metro and shuttle receipts are reimbursed 100%.",
        ),
        (
            "Section 1.2 - Electric Vehicle (EV) Mileage Allowance",
            "When using a personal electric vehicle for approved client visits exceeding 15 km, employees "
            "may claim Rs. 12 per kilometer instead of fuel bills, logged via the travel expense form.",
        ),
    ]
    write_pdf("_tmp_travel.pdf", "Travel Reimbursement Addendum", "v1", "2026-02-01", travel_sections)
    rasterize_pdf_to_scanned_pdf(
        temp_travel,
        OUT_DIR / "Travel_Reimbursement_Addendum_SCANNED.pdf",
        dpi=240,
        angle=1.3,
        noise_level=10,
        blur_radius=0.25,
        contrast=1.05,
    )
    temp_travel.unlink()

    # 8. Mixed PDF (Page 1 selectable text, Page 2 scanned image only)
    temp_mixed = OUT_DIR / "_tmp_mixed.pdf"
    pdf = PolicyPDF("Hybrid Equipment Stipend Addendum", "v1", "2026-02-15")
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 15)
    pdf.multi_cell(pdf.epw, 8, "Hybrid Equipment Stipend Addendum (Page 1 - Digital Text)", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(31, 92, 77)
    pdf.multi_cell(pdf.epw, 6, "Section 1.1 - Peripheral Allowance for Full-Time Staff", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(34, 38, 43)
    pdf.multi_cell(
        pdf.epw,
        5.5,
        "Confirmed full-time employees are eligible for a one-time home workstation peripheral "
        "allowance covering a keyboard, mouse, and USB-C dock up to Rs. 5,000 after completing "
        "their 90-day probation period.",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.add_page()
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 15)
    pdf.multi_cell(pdf.epw, 8, "Hybrid Equipment Stipend Addendum (Page 2 - Signed Annex)", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(31, 92, 77)
    pdf.multi_cell(pdf.epw, 6, "Section 2.1 - Ergonomic Chair and External Monitor Reimbursement", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(34, 38, 43)
    pdf.multi_cell(
        pdf.epw,
        5.5,
        "Full-time employees may claim up to Rs. 15,000 once every 36 months toward an ergonomic "
        "office chair or external 27-inch monitor. GST invoice in the employee's name is mandatory.",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.output(str(temp_mixed))
    rasterize_pdf_to_scanned_pdf(
        temp_mixed,
        OUT_DIR / "Hybrid_Policy_Mixed_Scan.pdf",
        dpi=240,
        angle=-1.1,
        noise_level=9,
        blur_radius=0.2,
        contrast=1.05,
        pages_to_rasterize={1},  # Rasterize page 2 only; page 1 stays crisp selectable text
    )
    temp_mixed.unlink()

    # 9. Phone-photo JPG notice board circular
    create_notice_board_jpg(OUT_DIR / "Notice_Board_Circular.jpg")

    # 10. Poor-quality scan (triggers low OCR confidence < 70% & safe CLARIFY/ESCALATE)
    temp_poor = OUT_DIR / "_tmp_poor.pdf"
    poor_sections = [
        (
            "Section 1.1 - Cafeteria Meal Coupon Subsidy (2023 Legacy Memo)",
            "Employees at the Pune campus receive subsidized lunch coupons worth Rs. 85 per working day "
            "subject to biometric punch-in before 11:00 AM. Unused monthly balance expires automatically.",
        )
    ]
    write_pdf("_tmp_poor.pdf", "Cafeteria Subsidy Memo", "v1", "2023-05-01", poor_sections)
    rasterize_pdf_to_scanned_pdf(
        temp_poor,
        OUT_DIR / "Old_Cafeteria_Subsidy_POOR_SCAN.pdf",
        dpi=85,
        angle=4.2,
        noise_level=55,
        blur_radius=1.4,
        contrast=0.45,
    )
    temp_poor.unlink()

    print(f"Generated sample HR documents in {OUT_DIR}")


if __name__ == "__main__":
    generate_all()
