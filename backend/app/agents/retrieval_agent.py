"""Retrieval Agent: runs RBAC-filtered hybrid BM25 + Chroma search with investigation support."""

import time
from app.agents.state import AgentState, make_trace_step
from app.models import User
from app.retrieval.hybrid import hybrid_search


def run_retrieval_agent(state: AgentState, user: User) -> dict:
    """Retrieve internal HR policy chunks filtered by the authenticated user's access level."""
    started = time.perf_counter()
    round_idx = int(state.get("investigation_round", 0))
    query = state.get("search_query") or state.get("normalized_query") or state["question"]
    domain = state.get("domain", "unknown")

    # Search all accessible domains so cross-domain policies and potential conflicts are surfaced;
    # Round 2 (Autonomous Investigation) reformulates the query and broadens into superseded history.
    target_domain = None

    q_low = query.lower()
    wants_history = any(
        w in q_low for w in ("v1", "previous version", "old policy", "used to be", "superseded")
    )
    include_superseded = wants_history or round_idx >= 1

    hits = hybrid_search(
        query=query,
        user=user,
        domain=target_domain,
        include_superseded=include_superseded,
        top_k=8,
    )

    # Merge with prior chunks across investigation rounds without duplicates
    existing_by_id = {c["chunk_id"]: c for c in state.get("retrieved_chunks", [])}
    for hit in hits:
        cid = hit["chunk_id"]
        if cid not in existing_by_id or hit["rrf_score"] > existing_by_id[cid]["rrf_score"]:
            existing_by_id[cid] = hit

    merged = sorted(existing_by_id.values(), key=lambda x: x["rrf_score"], reverse=True)[:10]

    searched = list(state.get("searched_domains", []))
    searched.append(target_domain or "all_domains")

    trace = list(state.get("trace_steps", []))
    round_label = f"Round {round_idx + 1}"
    scope_label = target_domain or "all domains"
    top_scores = [round(h["vector_score"], 2) for h in hits[:3]]
    step = make_trace_step(
        step_number=len(trace) + 1,
        workflow_step="Retrieve",
        agent_name="Retrieval Agent",
        summary=f"{round_label}: retrieved {len(hits)} chunks (hybrid) across {scope_label}",
        inputs={"query": query[:140], "domain": scope_label, "include_superseded": include_superseded},
        outputs={
            "hits_this_round": len(hits),
            "total_unique_chunks": len(merged),
            "top_sources": [h["metadata"].get("document_title") for h in merged[:3]],
        },
        scores={"top_vector_scores": top_scores},
        started_at=started,
    )
    trace.append(step)

    return {
        "retrieved_chunks": merged,
        "searched_domains": searched,
        "trace_steps": trace,
    }
