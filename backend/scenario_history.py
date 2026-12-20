"""Bounded sample-area observations, projected without donor identities."""
def snapshot(state):
    return {
        "available": sum(h["available_qty"] for h in state["hubs"].values()),
        "reserved": sum(h["reserved_qty"] for h in state["hubs"].values()),
        "pledged": sum(k["status"] == "PLEDGED" for k in state["kits"].values()),
        "zones": len(state["zones"]),
        "visibility": state["settings"]["dispatch"]["visibility_m"],
    }


def record(state, now, action, before, message, assignment=None, cell=None):
    history = state["meta"].setdefault("scenarios", {"runs": []})["runs"]
    history.insert(0, dict(at=now, action=action, before=before, after=snapshot(state),
                           message=message, assignment=assignment, cell=cell))
    del history[12:]


def history_view(state):
    result = []
    for run in state["meta"].get("scenarios", {}).get("runs", []):
        row = {key: run[key] for key in ("at", "action", "before", "after", "message")}
        if run["assignment"]:
            pledge = state["pledges"].get(run["assignment"], {})
            row["released_at"] = pledge.get("expired_at")
            row["resolved_at"] = pledge.get("resolved_at")
            if "fallback_hub" in pledge:
                row.update(outcome="RESERVED", hub=pledge["fallback_hub"], hub_after=pledge.get("hub_after"))
            elif "replacement" in pledge:
                row["outcome"] = "REPLACED"
            elif pledge.get("unfilled"):
                row["outcome"] = "UNFILLED"
            else:
                row["outcome"] = "PENDING"
        if run["cell"]:
            row["cell_status"] = state["cells"].get(run["cell"], {}).get("status")
        result.append(row)
    return result


def trace_view(state):
    """Only completed workflow operations. No donor, topic or event identifiers."""
    rows = [dict(id=e['id'][-8:],steps=e['steps']) for e in state['outbox'].values() if e.get('steps')]
    return sorted(rows,key=lambda r:max(r['steps'].values()),reverse=True)[:5]
