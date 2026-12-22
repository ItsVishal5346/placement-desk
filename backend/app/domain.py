from enum import StrEnum


class Role(StrEnum):
    ADMIN = "admin"
    STUDENT = "student"
    COMPANY = "company"


class Approval(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class JobState(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    PUBLISHED = "published"
    REJECTED = "rejected"
    CLOSED = "closed"


class Stage(StrEnum):
    APPLIED = "applied"
    UNDER_REVIEW = "under_review"
    SHORTLISTED = "shortlisted"
    HR_CONTACTED = "hr_contacted"
    INTERVIEW_SCHEDULED = "interview_scheduled"
    ROUND_1 = "round_1"
    ROUND_2 = "round_2"
    FINAL_INTERVIEW = "final_interview"
    SELECTED = "selected"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


class InterviewState(StrEnum):
    SCHEDULED = "scheduled"
    COMPLETED = "completed"
    RESCHEDULED = "rescheduled"
    CANCELLED = "cancelled"
    CLEARED = "cleared"
    NOT_CLEARED = "not_cleared"


TERMINAL = frozenset({Stage.SELECTED, Stage.REJECTED, Stage.WITHDRAWN})
WITHDRAWABLE = frozenset(set(Stage) - TERMINAL)
UPCOMING = frozenset({InterviewState.SCHEDULED, InterviewState.RESCHEDULED})
STAGE_ORDER = tuple(Stage)[:8]


def label(value):
    return str(value).replace("_", " ").title()

