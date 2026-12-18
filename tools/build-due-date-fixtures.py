#!/usr/bin/env python3
"""Generate due_date_rules.json: Admin > Due Date Rules seed data.

Fifteen due date rules, agency configuration, no client data. Named the way
an admin would name them: the brief's two (IBHIS CANS every 6 months for
child programs; an annual consent for all programs) and the shapes an agency
typically needs around them.

Each rule says when it's due (relative to a start date, a birthday, or the
completion of another document)
and which clients it's for: programs AND, optionally, an age range AND the
assigned staff's role. Programs are the population in Axiom, so there is no
separate population tag. A rule has no stop setting: it stops for a client
when they no longer match it.

Which services use which rule is NOT here. A service subscribes to rules
(see tools/build-service-fixtures.py and services.json); a rule doesn't
know its services. The Due Date Rules page derives "Applied To" from the
services.

All configuration, all fictional. Program and staff ids come from the shared
synthetic dataset. Deterministic. Run before tools/build-refdata.py.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "fixtures" / "reference-data" / "due_date_rules.json"

# Who a rule applies to. All of these must be true (AND):
#   scope        all programs, or specific programs (Axiom has no separate
#                "population": a program is the population)
#   ages         {"min", "max"}, either may be None: "18 or older"
#   staff_roles  the client's assigned staff has one of these roles
# There is no stop setting. A rule stops for a client when they no longer
# match it (they leave its programs, age out of its range, lose that
# assignment) or their record becomes inactive.
# A start date override names the roles that may use it: a compliance
# role by default, never any staff member.
OVERRIDE_DEFAULT = ["QA / Compliance Specialist"]

def rule(rid, name, *, first, anchor, repeat, warn, scope, ages=None, roles=None, status="active",
         cancel=False, override=False, override_roles=None, docs=None, updated="2026-08-14", by="ST-2010"):
    r = {
        "rule_id": rid, "name": name, "status": status,
        "first_due": {"n": first[0], "unit": first[1]}, "anchor": anchor,
        "repeat": None if repeat is None else {"n": repeat[0], "unit": repeat[1]},
        "warn": {"n": warn[0], "unit": warn[1]},
        "scope": scope, "ages": ages, "staff_roles": roles,
        "allow_cancel": cancel, "allow_start_override": override,
        "start_override_roles": (override_roles or OVERRIDE_DEFAULT) if override else None,
        "updated": updated, "updated_by_staff_id": by,
    }
    # Counted from another document's completion: the anchor is "document"
    # and `trigger_documents` names them, as Service Builder's library does.
    if anchor == "document":
        r["trigger_documents"] = list(docs or [])
    return r

# Counted from a birthday: "6 months before the client turns 18". The
# anchor is "age"; `age` is the birthday and `when` is before or after it.
def birthday_rule(rid, name, *, age, first, when, repeat, warn, scope, updated, by="ST-2010", **kw):
    r = rule(rid, name, first=first, anchor="age", repeat=repeat, warn=warn, scope=scope,
             updated=updated, by=by, **kw)
    r.update({"age": age, "when": when})
    return r

def ages(lo=None, hi=None):
    return {"min": lo, "max": hi}

ALL = {"type": "all"}
CHILD_PROGRAMS = {"type": "programs", "programs": ["PRG-GEN-THX", "PRG-CRISIS-01"]}
HIGH_ACUITY = {"type": "programs", "programs": ["PRG-CRISIS-01", "PRG-IOP-01"]}

RULES = [
    rule("DDR-001", "IBHIS CANS Reassessment", first=(6, "months"), anchor="ibhis-enroll",
         repeat=(6, "months"), warn=(30, "days"), scope=CHILD_PROGRAMS, ages=ages(0, 20), updated="2026-07-02"),
    rule("DDR-002", "Standard Annual Consent", first=(12, "months"), anchor="program-enroll",
         repeat=(12, "months"), warn=(2, "months"), scope=ALL, updated="2026-06-18"),
    rule("DDR-003", "Service Plan Review", first=(30, "days"), anchor="program-enroll",
         repeat=(6, "months"), warn=(14, "days"), scope=ALL, override=True,
         override_roles=["QA / Compliance Specialist", "Clinical Director"], updated="2026-12-10"),
    rule("DDR-004", "Post-Discharge Follow-Up", first=(7, "days"), anchor="discharge", repeat=None,
         warn=(2, "days"), scope=ALL, cancel=True, updated="2026-05-30", by="ST-2007"),
    rule("DDR-005", "First Contact After Assignment", first=(10, "days"), anchor="assignment",
         repeat=None, warn=(3, "days"), scope=ALL, updated="2026-04-11", by="ST-2007"),
    rule("DDR-006", "Post Reassignment Satisfaction", first=(30, "days"), anchor="reassignment",
         repeat=None, warn=(7, "days"), scope=ALL, cancel=True, updated="2026-04-11", by="ST-2007"),
    rule("DDR-007", "Quarterly Adult Screening", first=(3, "months"), anchor="client-enroll",
         repeat=(3, "months"), warn=(14, "days"), scope=ALL, ages=ages(18), updated="2026-03-03"),
    rule("DDR-008", "Bi-Weekly High Acuity Assessments", first=(2, "weeks"), anchor="program-enroll",
         repeat=(2, "weeks"), warn=(2, "days"), scope=HIGH_ACUITY, updated="2026-09-01"),
    # Retired: replaced by First Contact After Assignment. No service uses it
    # any more, so it is the one rule that can be deleted.
    rule("DDR-009", "Intake Assessment (Retired)", first=(30, "days"), anchor="referral",
         repeat=None, warn=(7, "days"), scope=ALL, status="inactive", updated="2026-01-20"),
    # Service deadlines: a workflow service (an intake, a discharge) uses one
    # of these for the whole container, on top of each step's own rules.
    rule("DDR-010", "Crisis Intake Within 5 Days", first=(5, "days"), anchor="referral", repeat=None,
         warn=(2, "days"), scope=ALL, updated="2026-05-01", by="ST-2007"),
    rule("DDR-011", "Intake Within 14 Days", first=(14, "days"), anchor="referral", repeat=None,
         warn=(4, "days"), scope=ALL, updated="2026-05-01", by="ST-2007"),
    rule("DDR-012", "Discharge Paperwork Within 3 Days", first=(3, "days"), anchor="discharge", repeat=None,
         warn=(1, "days"), scope=ALL, updated="2026-05-01", by="ST-2007"),
    # Counted from a birthday. Nothing happens on its own at an age: a due
    # date comes up before the birthday and staff act on it (often a
    # discharge). An agency might still call one an age out.
    birthday_rule("DDR-013", "Standard Insurance Age Out", age=26, first=(60, "days"), when="before",
                  repeat=None, warn=(30, "days"), scope=ALL, updated="2026-11-20"),
    birthday_rule("DDR-014", "Transition Plan Before 18", age=18, first=(6, "months"), when="before",
                  repeat=None, warn=(30, "days"), scope=CHILD_PROGRAMS, updated="2026-11-20"),
    # A staff role condition: only for clients a psychiatric provider is
    # assigned to, so it lands on that provider's list.
    rule("DDR-015", "AIMS Every 6 Months", first=(6, "months"), anchor="assignment",
         repeat=(6, "months"), warn=(14, "days"), scope=ALL, roles=["Psychiatric Provider"],
         updated="2026-12-02"),
    # CalWORKs checkpoints, from a customer's email: the 3-month checklist
    # falls between the 6-month and annual ones, so it counts from their
    # completion rather than from enrollment. If a checkpoint is late, the
    # 3-month one moves with it.
    rule("DDR-016", "CalWORKs 6-Month Checklist", first=(6, "months"), anchor="program-enroll",
         repeat=(12, "months"), warn=(30, "days"), scope=ALL, updated="2026-12-10"),
    rule("DDR-017", "CalWORKs Annual Checklist", first=(12, "months"), anchor="program-enroll",
         repeat=(12, "months"), warn=(30, "days"), scope=ALL, updated="2026-12-10"),
    rule("DDR-018", "CalWORKs 3-Month Checklist", first=(3, "months"), anchor="document", repeat=None,
         warn=(30, "days"), scope=ALL, docs=["CalWORKs 6-Month Checklist", "CalWORKs Annual Checklist"],
         override=True, updated="2026-12-10"),
]

def main():
    data = {
        "_meta": {
            "description": "Admin > Due Date Rules seed: when documentation is due relative to a service date, "
                           "how often, and how early staff are warned, and which clients (programs AND ages AND assigned staff role). "
                           "Agency configuration only; no client data. 100% fictional.",
            "fields": {
                "rules": ["rule_id", "name", "status", "first_due", "anchor", "repeat", "warn", "scope",
                          "ages", "staff_roles", "allow_cancel", "allow_start_override", "updated",
                          "updated_by_staff_id", "age", "when", "trigger_documents", "start_override_roles"],
            },
        },
        "rules": RULES,
    }
    OUT.write_text(json.dumps(data, indent=2) + "\n")
    print("wrote", OUT.relative_to(ROOT), "·", len(RULES), "rules")

if __name__ == "__main__":
    main()
