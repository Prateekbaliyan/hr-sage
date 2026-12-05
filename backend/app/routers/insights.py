"""HR FAQ Insights: anonymized question clusters, topic counts, and policy gap suggestions."""

from collections import defaultdict
import re
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.database import get_db
from app.models import QueryLog, Ticket, User
from app.settings_store import get_runtime_settings

router = APIRouter(prefix="/api/insights", tags=["insights"])

_STOP = {
    "what", "when", "where", "which", "how", "does", "do", "is", "are", "the", "a", "an",
    "for", "in", "on", "of", "to", "and", "or", "with", "my", "me", "i", "can", "get",
    "kestrel", "systems", "policy", "employees", "employee", "full", "time",
}


def _cluster_key(question: str, domain: str) -> str:
    tokens = [t for t in re.findall(r"[a-z0-9]+", question.lower()) if len(t) > 2 and t not in _STOP]
    top_terms = " ".join(tokens[:3]) if tokens else "general"
    return f"{domain}: {top_terms}"


@router.get("/summary")
def get_faq_insights(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("hr", "admin")),
) -> dict:
    """Aggregate anonymized query logs and flagged tickets into HR FAQ Insights."""
    logs = db.query(QueryLog).order_by(QueryLog.created_at.desc()).all()
    flagged_tickets = db.query(Ticket).filter(Ticket.flagged_policy_gap.is_(True)).all()
    cfg = get_runtime_settings(db)
    threshold = float(cfg["sufficiency_threshold"])

    total = len(logs)
    escalated_count = sum(1 for q in logs if q.escalated)
    avg_suff = round(sum(q.sufficiency_score for q in logs) / total, 2) if total else 0.0

    topic_counts: dict[str, int] = defaultdict(int)
    topic_escalations: dict[str, int] = defaultdict(int)
    clusters: dict[str, dict] = {}
    low_conf_list: list[dict] = []

    for row in logs:
        dom = row.topic_domain or "unknown"
        topic_counts[dom] += 1
        if row.escalated:
            topic_escalations[dom] += 1

        ckey = _cluster_key(row.raw_question, dom)
        bucket = clusters.setdefault(
            ckey,
            {
                "cluster": ckey,
                "domain": dom,
                "sample_question": row.raw_question,
                "count": 0,
                "escalations": 0,
                "suff_sum": 0.0,
            },
        )
        bucket["count"] += 1
        bucket["escalations"] += 1 if row.escalated else 0
        bucket["suff_sum"] += row.sufficiency_score

        if row.escalated or row.sufficiency_score < threshold:
            low_conf_list.append(
                {
                    "question": row.raw_question,
                    "domain": dom,
                    "decision": row.decision,
                    "sufficiency_score": row.sufficiency_score,
                    "escalated": row.escalated,
                }
            )

    top_topics = [
        {
            "domain": dom,
            "count": count,
            "escalations": topic_escalations[dom],
        }
        for dom, count in sorted(topic_counts.items(), key=lambda kv: kv[1], reverse=True)
    ]

    cluster_list = []
    suggested_gaps = []
    for item in sorted(clusters.values(), key=lambda x: x["count"], reverse=True):
        avg_c_suff = round(item["suff_sum"] / item["count"], 2)
        entry = {
            "cluster": item["cluster"],
            "domain": item["domain"],
            "sample_question": item["sample_question"],
            "count": item["count"],
            "escalations": item["escalations"],
            "avg_sufficiency": avg_c_suff,
        }
        cluster_list.append(entry)
        if item["escalations"] > 0 or avg_c_suff < threshold:
            suggested_gaps.append(
                {
                    "topic": item["sample_question"],
                    "domain": item["domain"],
                    "reason": (
                        f"Asked {item['count']}x with {item['escalations']} escalation(s) "
                        f"and avg sufficiency {int(avg_c_suff * 100)}%"
                    ),
                    "source": "query_analytics",
                }
            )

    for ft in flagged_tickets:
        suggested_gaps.append(
            {
                "topic": ft.subject,
                "domain": "hr_flagged",
                "reason": f"Flagged by HR in Ticket #{ft.id}",
                "source": "hr_inbox",
            }
        )

    return {
        "total_queries": total,
        "escalated_count": escalated_count,
        "escalation_rate": round(escalated_count / total, 2) if total else 0.0,
        "avg_sufficiency": avg_suff,
        "top_topics": top_topics,
        "question_clusters": cluster_list[:12],
        "low_confidence_queries": low_conf_list[:15],
        "suggested_policy_gaps": suggested_gaps[:12],
    }
