#!/usr/bin/env python3
"""Generate productivity.json: staff productivity seed data.

What staff and supervisors track toward a productivity goal, and the agency
configuration that defines it. Everything here is fictional.

  config           How this agency measures productivity. Every key is a
                   setting an agency could change; the prototype implements
                   the defaults (billable hours, counted when the note is
                   completed). See PRODUCTIVITY-SPEC.md.
  positions        HR positions (jobs), each with a weekly goal at 1.0 FTE.
                   A position is not a security role: two people with the
                   same role can hold different positions with different
                   goals. Admin > Productivity Goals would edit these (not
                   built yet).
  staff_positions  Which position each staff member holds, and their FTE. A
                   0.8 FTE therapist's goal is 80% of the position's.
  time_off         Holidays, PTO and training. Each lowers the expected
                   hours for that day.
  activity_types   Whether each appointment reason is billable. In the
                   product this comes from the service's code (Service
                   Builder: a service with no code creates no claim); the
                   appointment fixtures carry a reason, not a service, so
                   the prototype maps reasons.
  appointments     Fifteen weeks of history for the signed-in clinician
                   (Priya Raman, ST-2003) and her direct report (Jonathan
                   Price, ST-2006), folded into the appointment list at load
                   so the calendar, the client pages and productivity agree.
                   Each carries the state of its note.
  unscheduled      Services with no appointment: phone and collateral
                   contacts. Billable when the note is completed.
  staff_time       Non-client, non-billable time: supervision, team
                   meetings, documentation time, training.
  autosaved        Drafts the system saved on its own and nobody has
                   finished yet.

Attendance is not decided here. The app derives it from the appointment id
(apptOutcome in 50-discharge.jsx: roughly 1 in 10 a no-show, 1 in 10
cancelled), so this script uses the same hash to know which appointments
were attended and only gives those a note.

Deterministic. Run before tools/build-refdata.py.
"""
import json, pathlib, random
from datetime import date, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = ROOT / "fixtures" / "reference-data"
OUT = REF / "productivity.json"

TODAY = date(2026, 9, 24)          # the prototype's pinned today (a Thursday)
START = date(2026, 6, 1)           # a Monday, fifteen weeks before


def fnv(s):
    """The app's seed(): 32-bit FNV-1a."""
    h = 2166136261
    for ch in str(s):
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def outcome(appt_id):
    r = fnv(appt_id) % 10
    return "No Show" if r == 0 else "Cancelled" if r == 1 else "Attended"


CONFIG = {
    "measure": "billable_hours",          # planned: billable_units, billable_dollars, client_time_percent
    "counts_when": "note_completed",      # planned: note_approved (after a supervisor co-signs)
    "week_starts_on": "monday",
    "workdays": ["mon", "tue", "wed", "thu", "fri"],
    "hours_per_workday": 8,
    "prorate_for_time_off": True,
    "staff_can_show_non_billable": True,  # staff may add non-billable time to their own view
    "supervisors_see_direct_reports": True,
    "note_due_days": 3,                   # a note completed later than this is late
    "pace": {"on_track": 0.95, "watch": 0.8},
    "periods": ["day", "week", "month"],
    "default_period": "week",
}

POSITIONS = [
    {"position_id": "POS-LCSW", "name": "Clinical Social Worker (LCSW)", "weekly_goal_hours": 30},
    {"position_id": "POS-ASSOC-THX", "name": "Associate Therapist", "weekly_goal_hours": 30},
    {"position_id": "POS-PSYCHIATRIST", "name": "Psychiatrist", "weekly_goal_hours": 28},
    {"position_id": "POS-PCP", "name": "Primary Care Physician", "weekly_goal_hours": 28},
    {"position_id": "POS-CM", "name": "Case Manager", "weekly_goal_hours": 25},
    {"position_id": "POS-NURSE", "name": "Behavioral Health Nurse", "weekly_goal_hours": 24},
    {"position_id": "POS-INTAKE", "name": "Intake Coordinator", "weekly_goal_hours": 20},
    {"position_id": "POS-HOUSING-SUP", "name": "Housing Supervisor", "weekly_goal_hours": 10},
    # No goal: leadership and QA aren't measured on billable time.
    {"position_id": "POS-PROGRAM-DIR", "name": "Program Director", "weekly_goal_hours": None},
    {"position_id": "POS-QA", "name": "QA / Compliance Specialist", "weekly_goal_hours": None},
]

STAFF_POSITIONS = [
    {"staff_id": "ST-2001", "position_id": "POS-PCP", "fte": 1.0},
    {"staff_id": "ST-2002", "position_id": "POS-PSYCHIATRIST", "fte": 0.6},
    {"staff_id": "ST-2003", "position_id": "POS-LCSW", "fte": 1.0},
    {"staff_id": "ST-2004", "position_id": "POS-CM", "fte": 1.0},
    {"staff_id": "ST-2005", "position_id": "POS-HOUSING-SUP", "fte": 1.0},
    {"staff_id": "ST-2006", "position_id": "POS-ASSOC-THX", "fte": 0.8},
    {"staff_id": "ST-2007", "position_id": "POS-PROGRAM-DIR", "fte": 1.0},
    {"staff_id": "ST-2008", "position_id": "POS-NURSE", "fte": 1.0},
    {"staff_id": "ST-2009", "position_id": "POS-INTAKE", "fte": 1.0},
    {"staff_id": "ST-2010", "position_id": "POS-QA", "fte": 1.0},
]

TIME_OFF = [
    {"staff_id": None, "date": "2026-07-03", "hours": 8, "kind": "Holiday", "label": "Independence Day (observed)"},
    {"staff_id": None, "date": "2026-09-07", "hours": 8, "kind": "Holiday", "label": "Labor Day"},
    {"staff_id": "ST-2003", "date": "2026-08-13", "hours": 8, "kind": "PTO", "label": "PTO"},
    {"staff_id": "ST-2003", "date": "2026-08-14", "hours": 8, "kind": "PTO", "label": "PTO"},
    {"staff_id": "ST-2003", "date": "2026-09-18", "hours": 4, "kind": "Training", "label": "Trauma-informed care training"},
    {"staff_id": "ST-2006", "date": "2026-07-24", "hours": 8, "kind": "PTO", "label": "PTO"},
]

BILLABLE = ["Individual Therapy", "CBT Session", "Family Therapy", "Trauma-Focused Therapy", "Initial Assessment",
            "Diagnostic Evaluation", "Medication Review", "Med Management", "Telehealth Check-in", "Skills Group",
            "Relapse Prevention Group", "Wellness Group", "Care Coordination", "Home Visit", "Follow-up Visit",
            "Peer Support Group", "Weekend Group"]
NON_BILLABLE = ["Documentation", "Admin / Paperwork", "Supervision", "Team Meeting", "Intake / Demographic",
                "Housing Check-in", "Field Outreach"]
ACTIVITY_TYPES = [{"reason": r, "billable": True} for r in BILLABLE] + [{"reason": r, "billable": False} for r in NON_BILLABLE]

# What each clinician mostly does, and how close to goal they tend to run.
PLAN = {
    "ST-2003": {"pool": "caseload", "per_day": (6, 8), "pace": (0.88, 1.06), "site": "SITE-MAIN-01",
                "reasons": [("Individual Therapy", 6), ("CBT Session", 3), ("Family Therapy", 2), ("Care Coordination", 3),
                            ("Telehealth Check-in", 3), ("Relapse Prevention Group", 2), ("Initial Assessment", 1),
                            ("Home Visit", 1), ("Housing Check-in", 1)]},
    "ST-2006": {"pool": "agency", "per_day": (4, 6), "pace": (0.78, 0.98), "site": "SITE-MAIN-01",
                "reasons": [("Individual Therapy", 6), ("Trauma-Focused Therapy", 2), ("Skills Group", 2),
                            ("Telehealth Check-in", 2), ("Follow-up Visit", 1), ("Intake / Demographic", 1)]},
}
DURATIONS = {"Individual Therapy": [45, 60, 60], "CBT Session": [60], "Family Therapy": [60, 90], "Trauma-Focused Therapy": [60, 90],
             "Initial Assessment": [90], "Care Coordination": [30, 45], "Telehealth Check-in": [30, 45], "Relapse Prevention Group": [90],
             "Skills Group": [90], "Home Visit": [60, 90], "Housing Check-in": [30], "Field Outreach": [60], "Follow-up Visit": [30, 45],
             "Intake / Demographic": [45]}
STARTS = ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"]


def load(name):
    blob = json.loads((REF / name).read_text())
    return blob["records"] if isinstance(blob, dict) and "records" in blob else blob


def to_min(t):
    h, m = t.split(":")
    return int(h) * 60 + int(m)


def main():
    rng = random.Random(4207)
    clients = load("clients.json")
    agency = load("clients_agency.json")
    existing = load("appointments.json")
    caseload = [c for c in clients if c.get("status") == "Active" and not c.get("access") and c["client_id"] != "CL-100235"]
    others = [c for c in agency if c.get("status") == "Active" and not c.get("access")][:14] or caseload
    pools = {"caseload": caseload, "agency": others}
    off = {(t["staff_id"], t["date"]): t["hours"] for t in TIME_OFF}

    appts, unscheduled, staff_time = [], [], []
    for sid, p in PLAN.items():
        pool = pools[p["pool"]]
        busy = {}
        for a in existing:
            if a["staff_id"] == sid:
                busy.setdefault(a["date"], []).append((to_min(a["start_time"]), to_min(a["start_time"]) + a["duration_minutes"]))
        names, weights = zip(*p["reasons"])
        d, n = START, 0
        while d < TODAY:
            iso = d.isoformat()
            hours_off = off.get((sid, iso)) or off.get((None, iso)) or 0
            if d.weekday() < 5 and hours_off < 8:
                share = 1 - hours_off / 8
                count = max(1, round(rng.randint(*p["per_day"]) * share * rng.uniform(*p["pace"]) * 1.15))
                taken = list(busy.get(iso, []))
                for start in rng.sample(STARTS, len(STARTS)):
                    if count <= 0:
                        break
                    reason = rng.choices(names, weights)[0]
                    dur = rng.choice(DURATIONS[reason])
                    s, e = to_min(start), to_min(start) + dur
                    if e > 17 * 60 + 30 or any(s < b and e > a for a, b in taken):
                        continue
                    if hours_off and s >= 12 * 60:   # a half day off is the afternoon
                        continue
                    taken.append((s, e))
                    n += 1
                    aid = f"APT-PR{sid[-2:]}{n:04d}"
                    c = pool[fnv(aid + "c") % len(pool)]
                    tele = reason == "Telehealth Check-in"
                    row = {"appointment_id": aid, "client_id": c["client_id"], "staff_id": sid, "type": "On Site",
                           "title": c["first_name"] + " " + c["last_name"], "date": iso, "start_time": start,
                           "duration_minutes": dur, "site_id": c.get("site_id") or p["site"], "place_of_service": None,
                           "meeting_type": "Online/Teams Meeting" if tele else "Field" if reason in ("Home Visit", "Field Outreach") else "In Person",
                           "appointment_reason": reason, "completion_status": "Completed"}
                    if outcome(aid) == "Attended":
                        # Notes for the last few working days may still be open.
                        age = (TODAY - d).days
                        if age <= 4 and fnv(aid + "n") % 4 == 0:
                            row["note_status"] = "incomplete"
                        else:
                            lag = 0 if fnv(aid + "l") % 3 else 1
                            if fnv(aid + "late") % 13 == 0:
                                lag = 4 + fnv(aid + "lg") % 3
                            done = min(d + timedelta(days=lag), TODAY - timedelta(days=1))
                            row["note_status"] = "completed"
                            row["note_completed_on"] = done.isoformat()
                    count -= 1
                    appts.append(row)
                # Phone and collateral contacts: billable, no appointment.
                for k in range(rng.choice([0, 1, 1, 2])):
                    eid = f"ENC-{sid[-2:]}{iso.replace('-', '')}{k}"
                    c = pool[fnv(eid) % len(pool)]
                    rec = {"encounter_id": eid, "staff_id": sid, "client_id": c["client_id"], "date": iso,
                           "minutes": rng.choice([15, 15, 20, 30]),
                           "activity": rng.choice(["Phone Contact", "Collateral Contact", "Crisis Phone Support"]),
                           "billable": True}
                    if (TODAY - d).days <= 2 and fnv(eid + "n") % 3 == 0:
                        rec["note_status"] = "incomplete"
                    else:
                        rec["note_status"] = "completed"
                        rec["note_completed_on"] = d.isoformat()
                    unscheduled.append(rec)
                # Non-client time.
                docs = rng.choice([30, 45, 60]) if hours_off == 0 else 30
                staff_time.append({"staff_id": sid, "date": iso, "minutes": docs, "activity": "Documentation time"})
                if d.weekday() == 2:
                    staff_time.append({"staff_id": sid, "date": iso, "minutes": 60, "activity": "Team meeting"})
                if d.weekday() == 3:
                    staff_time.append({"staff_id": sid, "date": iso, "minutes": 60,
                                       "activity": "Clinical supervision" + (" (giving)" if sid == "ST-2003" else "")})
            if hours_off:
                t = next(x for x in TIME_OFF if x["date"] == iso and x["staff_id"] in (sid, None))
                if t["kind"] == "Training":
                    staff_time.append({"staff_id": sid, "date": iso, "minutes": int(t["hours"] * 60), "activity": "Training"})
            d += timedelta(days=1)

    autosaved = [
        {"staff_id": "ST-2003", "client_id": caseload[0]["client_id"], "document": "Psychotherapy Progress Note", "saved_at": "2026-09-23T16:42:00"},
        {"staff_id": "ST-2003", "client_id": caseload[2 % len(caseload)]["client_id"], "document": "Service Plan", "saved_at": "2026-09-22T11:05:00"},
        {"staff_id": "ST-2003", "client_id": caseload[4 % len(caseload)]["client_id"], "document": "PHQ", "saved_at": "2026-09-21T15:20:00"},
        {"staff_id": "ST-2006", "client_id": others[0]["client_id"], "document": "Psychotherapy Progress Note", "saved_at": "2026-09-23T10:12:00"},
    ]

    data = {
        "_meta": {
            "description": "Staff productivity seed: agency configuration, HR positions with weekly billable goals, "
                           "time off, and fifteen weeks of appointments, unscheduled services and staff time for two "
                           "clinicians. Billable time counts when the note is completed. 100% fictional.",
            "fields": {
                "positions": ["position_id", "name", "weekly_goal_hours"],
                "staff_positions": ["staff_id", "position_id", "fte"],
                "time_off": ["staff_id (null = agency-wide)", "date", "hours", "kind", "label"],
                "activity_types": ["reason", "billable"],
                "appointments": ["appointment fields", "note_status", "note_completed_on"],
                "unscheduled": ["encounter_id", "staff_id", "client_id", "date", "minutes", "activity", "billable", "note_status", "note_completed_on"],
                "staff_time": ["staff_id", "date", "minutes", "activity"],
                "autosaved": ["staff_id", "client_id", "document", "saved_at"],
            },
        },
        "config": CONFIG,
        "positions": POSITIONS,
        "staff_positions": STAFF_POSITIONS,
        "time_off": TIME_OFF,
        "activity_types": ACTIVITY_TYPES,
        "appointments": appts,
        "unscheduled": unscheduled,
        "staff_time": staff_time,
        "autosaved": autosaved,
    }
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print("wrote", OUT.relative_to(ROOT), "·", len(appts), "appointments,", len(unscheduled), "unscheduled,", len(staff_time), "staff time")


if __name__ == "__main__":
    main()
