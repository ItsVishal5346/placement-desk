import re

from ..domain import Approval
from ..schemas import EligibilityView


def terms(value):
    return [part.strip() for part in re.split(r"[,\n;]+", value) if part.strip()]


def normalized(value):
    return " ".join(value.casefold().split())


def degree_code(value):
    compact = re.sub(r"[^a-z0-9]", "", value.casefold())
    for pattern, code in (
        (r"^(?:be(?!ngali)|beng|bachelorofengineering)", "be"),
        (r"^(?:btech|bacheloroftechnology)", "btech"),
        (r"^(?:bsc|bachelorofscience)", "bsc"),
        (r"^(?:mtech|masteroftechnology)", "mtech"),
        (r"^(?:me(?:$|[a-z]))", "me"),
        (r"^mca", "mca"), (r"^bca", "bca"), (r"^mba", "mba"),
    ):
        if re.search(pattern, compact):
            return code
    return compact


def required_profile(student):
    academic = student.academics
    required = {
        "Phone": student.phone,
        "City": student.city,
        "College": academic.college if academic else None,
        "Department": academic.department if academic else None,
        "Qualification": (academic.qualification or academic.degree) if academic else None,
        "Passout year": academic.passout_year if academic else None,
        "CGPA or percentage": bool(academic and (academic.cgpa is not None or academic.percentage is not None)),
        "Backlog count": academic.backlogs is not None if academic else False,
    }
    return [name for name, value in required.items() if not value]


def completion(student, has_resume=False, has_photo=False):
    optional = [student.projects, student.skills, student.certifications, student.domain, has_resume, has_photo]
    return round(100 * (8 - len(required_profile(student)) + sum(bool(value) for value in optional)) / 14)


def evaluate(student, criteria):
    failures, missing = [], required_profile(student)
    if student.user.approval != Approval.APPROVED:
        failures.append("Student registration must be approved.")
    if not student.user.active or not student.placement_enabled:
        failures.append("Placement eligibility is disabled.")
    if student.opted_out:
        failures.append("You have opted out of the placement process.")

    if not student.academic_verified:
        missing.append("Academic verification")
    academic = student.academics
    skills = {normalized(skill.name) for skill in student.skills}
    certificates = {normalized(item.name) for item in student.certifications}

    def check(actual, needed, field, rule, reason):
        if needed is None or needed == "":
            return
        if actual is None or actual == "":
            if field not in missing:
                missing.append(field)
        elif not rule(actual, needed):
            failures.append(reason)

    def match_choice(actual, needed):
        return bool({normalized(item) for item in actual if item} & {normalized(item) for item in terms(needed)})

    if academic:
        qualifications = (academic.degree, academic.qualification)
        check(
            qualifications if any(qualifications) else None, criteria.qualifications, "Qualification",
            lambda actual, needed: bool(
                {normalized(item) for item in actual if item} & {normalized(item) for item in re.split(r"[,;/\n]+", needed)}
                or {degree_code(item) for item in actual if item}
                & {degree_code(item) for item in re.split(r"[,;/\n]+", needed) if re.fullmatch(
                    r"(?:b\.?\s*e\.?|b\.?\s*tech\.?|b\.?\s*sc\.?|m\.?\s*e\.?|m\.?\s*tech\.?|mca|bca|mba|bachelor of engineering|bachelor of technology|bachelor of science)",
                    item.strip(), re.I,
                )}
            ),
            f"Required qualification: {criteria.qualifications}.",
        )
        focus = (academic.specialization, academic.department)
        check(focus if any(focus) else None, criteria.specializations, "Department", match_choice,
              f"Required department or specialization: {criteria.specializations}.")
        check(academic.passout_year, criteria.passout_year, "Passout year", lambda a, b: a == b,
              f"Graduation year must be {criteria.passout_year}.")
        check(academic.cgpa, criteria.minimum_cgpa, "CGPA", lambda a, b: a >= b,
              f"Minimum CGPA is {criteria.minimum_cgpa}.")
        check(academic.percentage, criteria.minimum_percentage, "Percentage", lambda a, b: a >= b,
              f"Minimum percentage is {criteria.minimum_percentage}.")
        check(academic.backlogs, criteria.max_backlogs, "Backlog count", lambda a, b: a <= b,
              f"At most {criteria.max_backlogs} active backlogs are permitted.")

    for values, required, field in (
        (skills, criteria.required_skills, "Skills"),
        (certificates, criteria.required_certifications, "Certifications"),
    ):
        absent = [item for item in terms(required) if normalized(item) not in values]
        if absent and not values:
            missing.append(field)
        elif absent:
            failures.append(f"Missing required {field.lower()}: {', '.join(absent)}.")

    check(student.experience_months, criteria.minimum_experience_months, "Experience",
          lambda a, b: a >= b, f"Minimum experience is {criteria.minimum_experience_months} months.")
    check([student.city] if student.city else None, criteria.eligible_cities, "City", match_choice,
          f"Eligible cities: {criteria.eligible_cities}.")

    return EligibilityView(
        status="not_eligible" if failures else "pending_information" if missing else "eligible",
        reasons=failures + [
            "Academic records need officer verification." if field == "Academic verification"
            else f"Add {field.lower()} to your profile." for field in missing
        ],
        preferred_matches=[item for item in terms(criteria.preferred_skills) if normalized(item) in skills],
    )

