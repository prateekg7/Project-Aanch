import math
from uuid import uuid4


class DomainError(Exception):
    def __init__(self, status, message, **details):
        super().__init__(message)
        self.status, self.message, self.details = status, message, details


def check(condition, status, message, **details):
    if not condition:
        raise DomainError(status, message, **details)


def record(table, key, label):
    check(isinstance(key,str) and key in table, 404, f"{label} not found")
    return table[key]


def identifier():
    return uuid4().hex


def number(value, low, high, name, integer=False):
    check(isinstance(value, int if integer else (int,float)) and not isinstance(value,bool)
          and low <= value <= high and math.isfinite(value), 400, f"Invalid {name}")
    return value


def change_kit(kit, status):
    kit["status"] = status
    kit["version"] += 1


def stock(hub, available=0, reserved=0):
    hub["available_qty"] += available
    hub["reserved_qty"] += reserved
    hub["version"] += 1


def fog_warning(s, now):
    cfg=s["settings"]["dispatch"]
    if cfg["visibility_m"] is None:
        return "Visibility unavailable. Claims and pickups are paused."
    if cfg["visibility_m"] < cfg["threshold_m"] or now >= cfg["cutoff_at"]:
        return "Dispatch window closed by visibility or cutoff."
    return None
