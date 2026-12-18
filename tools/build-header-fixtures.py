#!/usr/bin/env python3
"""Generate the per-client tables behind the client header's clinical quick views.

Extends the shared synthetic EHR reference dataset (ehr-synthetic-data skill)
with what the seed doesn't ship but the header needs to match production:

  formulary_additions.json      extra formulary rows + controlled-substance schedules
  medication_history.json       current / expired / discontinued medications per client
  immunizations.json            vaccine records
  injections.json               long-acting injectables and other injections
  vitals_history.json           several readings per client (seed has one)
  assessment_forms.json         instrument definitions: items, response scales, bands
  assessment_administrations.json  scored administrations with item-level responses
  client_notes.json             care-team notes about a client, with read state

100% fictional. Every client_id / staff_id already exists in the seed; only the
rows are new. Deterministic (fixed hash), so re-running gives byte-identical
output and every teammate sees the same chart. Drug and vaccine names are real
public product names; nothing here is client-linked real-world data.

Assessment item wording is ABBREVIATED for the prototype. A production build
must use each instrument's validated wording and licensing terms.

Run before tools/build-refdata.py.
"""
import json, pathlib, datetime as dt

HERE = pathlib.Path(__file__).resolve().parent
RD = HERE.parent / "fixtures" / "reference-data"
load = lambda n: json.loads((RD / n).read_text())["records"]
clients, staff, meds, rx_seed, vit_seed = (load("clients.json"), load("staff.json"),
    load("medications.json"), load("prescriptions.json"), load("vitals.json"))
msgs = load("messages_staff_to_staff.json")

TODAY = dt.date(2026, 9, 24)          # the app pins "today" to the same date

def seed(s):                           # FNV-1a, same hash as the app
    h = 2166136261
    for ch in str(s):
        h ^= ord(ch); h = (h * 16777619) & 0xFFFFFFFF
    return h

def pick(arr, key, n):
    out, used, x = [], set(), seed(key) or 1
    for _ in range(min(n, len(arr)) * 12):
        if len(out) == min(n, len(arr)): break
        x = ((x * 1103515245) + 12345) & 0xFFFFFFFF
        i = x % len(arr)
        if i not in used: used.add(i); out.append(arr[i])
    return out

iso = lambda d: d.isoformat()
ago = lambda days: TODAY - dt.timedelta(days=days)
age = lambda dob: (TODAY - dt.date.fromisoformat(dob)).days // 365

def write(name, description, fields, records):
    (RD / name).write_text(json.dumps(
        {"_meta": {"description": description, "fictional": True, "fields": fields},
         "records": records}, indent=2) + "\n")
    print(f"{name}: {len(records)} records")

# ---- Formulary + schedules ------------------------------------------------
ADDITIONS = [
    ("MED-011", "Buprenorphine/Naloxone (Suboxone)", ["2 mg/0.5 mg", "8 mg/2 mg"], "Partial Opioid Agonist", "Opioid use disorder", "C-III"),
    ("MED-012", "Lorazepam (Ativan)", ["0.5 mg", "1 mg"], "Benzodiazepine", "Acute anxiety", "C-IV"),
    ("MED-013", "Methylphenidate (Ritalin)", ["10 mg", "20 mg"], "Stimulant", "ADHD", "C-II"),
    ("MED-014", "Prazosin", ["1 mg", "2 mg"], "Alpha-1 Blocker", "Trauma-related nightmares", None),
    ("MED-015", "Hydroxyzine", ["25 mg", "50 mg"], "Antihistamine", "Anxiety / sleep", None),
    ("MED-016", "Clonidine", ["0.1 mg", "0.2 mg"], "Alpha-2 Agonist", "Withdrawal symptoms / ADHD", None),
    ("MED-017", "Gabapentin", ["100 mg", "300 mg"], "Anticonvulsant", "Anxiety / neuropathic pain", None),
]
SCHEDULE = {"MED-001": "C-II"}
SCHEDULE.update({a[0]: a[5] for a in ADDITIONS if a[5]})
formulary = meds + [{"medication_id": a[0], "name": a[1], "strengths": a[2], "class": a[3], "common_use": a[4]} for a in ADDITIONS]
write("formulary_additions.json",
      "Formulary rows added to medications.json for the medication quick view, plus a "
      "controlled-substance schedule for every formulary row that has one (null = not controlled).",
      ["medication_id", "name", "strengths", "class", "common_use", "schedule"],
      [{"medication_id": a[0], "name": a[1], "strengths": a[2], "class": a[3], "common_use": a[4], "schedule": a[5]} for a in ADDITIONS]
      + [{"medication_id": m["medication_id"], "schedule": SCHEDULE.get(m["medication_id"])} for m in meds])
med_by = {m["medication_id"]: m for m in formulary}

# ---- Medication history ---------------------------------------------------
PRESCRIBERS = ["ST-2002", "ST-2001"]
PHARMACIES = ["Northside Community Pharmacy", "Riverton Rx", "Maple Grove Pharmacy", "Clinic Dispensary"]
SIGS = ["Take 1 tablet by mouth daily", "Take 1 tablet by mouth twice daily", "Take 1 tablet by mouth at bedtime",
        "Take 1 tablet by mouth every 8 hours as needed", "Take 1 tablet by mouth every morning"]
DC_REASONS = ["Adverse effect", "Ineffective", "Client request", "Changed to alternative", "Course completed"]

PINNED_MEDS = {   # demo client: residential SUD + PTSD — a clinically coherent list
    "CL-100235": [
        ("MED-010", "50 mg", "Take 1 tablet by mouth daily", "Active", 120, None),
        ("MED-011", "8 mg/2 mg", "Dissolve 1 film under the tongue daily", "Active", 60, None),
        ("MED-007", "50 mg", "Take 1 tablet by mouth at bedtime as needed for sleep", "Active", 75, None),
        ("MED-014", "1 mg", "Take 1 capsule by mouth at bedtime", "Active", 40, None),
        ("MED-003", "50 mg", "Take 1 tablet by mouth daily", "Discontinued", 240, "Adverse effect"),
        ("MED-012", "0.5 mg", "Take 1 tablet by mouth every 8 hours as needed for anxiety", "Expired", 300, None),
        ("MED-016", "0.1 mg", "Take 1 tablet by mouth every 6 hours as needed for withdrawal", "Expired", 380, None),
    ]
}

med_rows, n = [], 1
def add_med(cid, mid, strength, sig, status, started_days_ago, dc_reason, prescriber=None, pharmacy=None, rx_status=None):
    global n
    m = med_by[mid]; sched = SCHEDULE.get(mid); s = seed(cid + mid + strength)
    start = ago(started_days_ago); days = 30 if sched else (30, 60, 90)[s % 3]
    end = start + dt.timedelta(days=days * (1 + s % 3))
    if status == "Active" and end < TODAY: end = TODAY + dt.timedelta(days=5 + s % 40)
    if status == "Expired" and end >= TODAY: end = TODAY - dt.timedelta(days=10 + s % 60)
    authorized = 0 if sched == "C-II" else (s % 4 if sched else 1 + s % 5)
    med_rows.append({
        "med_rx_id": "MRX-%04d" % n, "client_id": cid, "medication_id": mid,
        "medication_display": f"{m['name']} {strength}", "strength": strength, "form": "Tablet",
        "drug_class": m["class"], "schedule": sched, "sig": sig, "qty": days if "twice" not in sig else days * 2,
        "days_supply": days, "refills_authorized": authorized,
        "refills_remaining": 0 if status != "Active" else min(authorized, s % (authorized + 1)),
        "prescriber_staff_id": prescriber or PRESCRIBERS[s % 2],
        "pharmacy": pharmacy or PHARMACIES[s % len(PHARMACIES)],
        "start_date": iso(start), "end_date": iso(end),
        "last_filled": iso(min(TODAY, start + dt.timedelta(days=(s % 3) * days))),
        "status": status, "rx_status": rx_status or ("E-PRESCRIBED" if status == "Active" else status.upper()),
        "discontinued_date": iso(start + dt.timedelta(days=20 + s % 40)) if status == "Discontinued" else None,
        "discontinued_reason": dc_reason if status == "Discontinued" else None,
    })
    n += 1

for c in clients:
    cid = c["client_id"]
    if cid in PINNED_MEDS:
        for row in PINNED_MEDS[cid]: add_med(cid, *row)
        continue
    for r in rx_seed:    # carry the seed's prescriptions over so both tables agree
        if r["client_id"] != cid: continue
        st = "Expired" if r["rx_type"] == "Expired" else "Active"
        add_med(cid, r["medication_id"], r["medication_display"].split(" ", 1)[-1].split()[-2] + " mg"
                if r["medication_display"].endswith("mg") else med_by[r["medication_id"]]["strengths"][0],
                r["sig"], st, (TODAY - dt.date.fromisoformat(r["start_date"])).days, None,
                prescriber=r["prescriber_staff_id"], rx_status=r["rx_status"])
    have = {r["medication_id"] for r in med_rows if r["client_id"] == cid}
    for i, m in enumerate(pick(formulary, cid + "meds", 3 + seed(cid + "mc") % 4)):
        if m["medication_id"] in have: continue
        s = seed(cid + m["medication_id"])
        status = ("Active", "Active", "Expired", "Discontinued")[s % 4]
        add_med(cid, m["medication_id"], m["strengths"][s % len(m["strengths"])], SIGS[s % len(SIGS)],
                status, 30 + s % 400, DC_REASONS[s % len(DC_REASONS)])
write("medication_history.json",
      "Per-client medication list for the header's Medications quick view — Active, Expired and "
      "Discontinued — with controlled-substance schedule and refill counts. Includes every row "
      "of prescriptions.json, so the two never disagree.",
      list(med_rows[0].keys()), med_rows)

# ---- Immunizations --------------------------------------------------------
VACCINES = [("Influenza (2025–26)", 1, "Deltoid IM"), ("COVID-19 (2025–26)", 1, "Deltoid IM"),
            ("Tdap", 1, "Deltoid IM"), ("Hepatitis A", 2, "Deltoid IM"), ("Hepatitis B", 3, "Deltoid IM"),
            ("Pneumococcal (PCV20)", 1, "Deltoid IM"), ("HPV", 2, "Deltoid IM"), ("Zoster (recombinant)", 2, "Deltoid IM")]
imm, n = [], 1
for c in clients:
    cid, a = c["client_id"], age(c["dob"])
    pool = [v for v in VACCINES if not (v[0] == "HPV" and a > 26) and not (v[0].startswith("Zoster") and a < 50)]
    for v in pick(pool, cid + "imm", 3 + seed(cid + "ic") % 3):
        s = seed(cid + v[0]); status = ("Administered", "Administered", "Administered", "Historical", "Declined")[s % 5]
        imm.append({"immunization_id": "IMM-%04d" % n, "client_id": cid, "vaccine": v[0],
                    "dose": f"{1 + s % v[1]} of {v[1]}" if v[1] > 1 else "1 of 1",
                    "date": iso(ago(20 + s % 700)), "site_route": v[2] if status == "Administered" else None,
                    "lot": ("LOT-%s%03d" % (v[0][:3].upper(), s % 1000)) if status == "Administered" else None,
                    "administered_by_staff_id": "ST-2008" if status == "Administered" else None,
                    "status": status, "source": "Reported by client" if status == "Historical" else None})
        n += 1
write("immunizations.json", "Per-client immunization records. Lot numbers are fictional.",
      list(imm[0].keys()), imm)

# ---- Injections -----------------------------------------------------------
INJECTABLES = [("Aripiprazole ER (Abilify Maintena)", "400 mg", 28, None), ("Paliperidone palmitate (Invega Sustenna)", "156 mg", 28, None),
               ("Naltrexone ER (Vivitrol)", "380 mg", 28, None), ("Haloperidol decanoate", "100 mg", 28, None),
               ("Buprenorphine ER (Sublocade)", "300 mg", 28, "C-III"), ("Cyanocobalamin (Vitamin B12)", "1000 mcg", 30, None)]
SITES = ["Left deltoid", "Right deltoid", "Left gluteal", "Right gluteal", "Abdomen (subcutaneous)"]
inj, n = [], 1
for c in clients:
    cid = c["client_id"]
    chosen = [INJECTABLES[2]] if cid == "CL-100235" else (pick(INJECTABLES, cid + "inj", 1) if seed(cid + "hasinj") % 2 else [])
    for name, dose, every, sched in chosen:
        k = 4 + seed(cid + name) % 4
        for j in range(k):     # most recent first; the latest dose's next-due may be overdue
            given = ago(3 + (seed(cid + name + "o") % 30) + j * every)
            inj.append({"injection_id": "INJ-%04d" % n, "client_id": cid, "medication": name, "dose": dose,
                        "schedule": sched, "date_given": iso(given), "next_due": iso(given + dt.timedelta(days=every)) if j == 0 else None,
                        "interval_days": every, "site": SITES[(seed(cid) + j) % len(SITES)],
                        "given_by_staff_id": "ST-2008", "lot": "LOT-INJ%04d" % (seed(cid + str(j)) % 10000)})
            n += 1
write("injections.json", "Per-client injection administrations (long-acting injectables and others). "
      "next_due is set on the most recent dose only.", list(inj[0].keys()), inj)

# ---- Vitals history ---------------------------------------------------------
vit, n = [], 1
for c in clients:
    cid = c["client_id"]
    base = next((v for v in vit_seed if v["client_id"] == cid), None)
    s0 = seed(cid + "v"); h = base["height_in"] if base else 60 + s0 % 14; w = base["weight_lbs"] if base else 125 + s0 % 90
    for j in range(3 + s0 % 3):
        s = seed(cid + "v" + str(j)); wt = w - j * (s % 4) + (s % 3)
        vit.append({"vitals_id": "VH-%04d" % n, "client_id": cid, "recorded_by_staff_id": "ST-2008",
                    "date_time": (base["date_time"][:10] if (base and j == 0) else iso(ago(40 + j * 45 + s % 20))) + "T09:%02d:00" % (s % 60),
                    "height_in": h, "weight_lbs": wt, "bmi": round(wt * 703 / (h * h), 1),
                    "temp_f": round(97.8 + (s % 14) / 10, 1), "pulse_bpm": 62 + s % 30, "resp_rate": 14 + s % 5,
                    "bp_systolic": 108 + s % 38, "bp_diastolic": 68 + s % 22, "o2_sat_pct": 95 + s % 5, "pain_scale": s % 4})
        n += 1
write("vitals_history.json", "Several vitals readings per client, most recent first. The first row per client "
      "matches vitals.json where the seed has one.", list(vit[0].keys()), vit)

# ---- Assessment forms (abbreviated wording) -------------------------------
FREQ4 = [["Not at all", 0], ["Several days", 1], ["More than half the days", 2], ["Nearly every day", 3]]
PCL = [["Not at all", 0], ["A little bit", 1], ["Moderately", 2], ["Quite a bit", 3], ["Extremely", 4]]
YN = [["No", 0], ["Yes", 1]]
AIMS_SCALE = [["None", 0], ["Minimal", 1], ["Mild", 2], ["Moderate", 3], ["Severe", 4]]
AUD_FREQ = [["Never", 0], ["Less than monthly", 1], ["Monthly", 2], ["Weekly", 3], ["Daily or almost daily", 4]]
SDOH_RISK = [["No", 0], ["Yes", 1]]
FORMS = [
    {"form_id": "PHQ9", "name": "PHQ-9", "full_name": "Patient Health Questionnaire-9", "module": "PHQ",
     "prompt": "Over the last 2 weeks, how often have you been bothered by…", "scale": FREQ4,
     "items": ["Little interest or pleasure in activities", "Feeling down or hopeless", "Trouble with sleep",
               "Feeling tired or low energy", "Poor appetite or overeating", "Feeling bad about yourself",
               "Trouble concentrating", "Moving or speaking unusually slowly, or restless",
               "Thoughts of self-harm or being better off dead"],
     "bands": [[0, "Minimal"], [5, "Mild"], [10, "Moderate"], [15, "Moderately severe"], [20, "Severe"]],
     "flag_item": 9},
    {"form_id": "PCL5", "name": "PCL-5", "full_name": "PTSD Checklist for DSM-5", "module": "PCL5",
     "prompt": "In the past month, how much were you bothered by…", "scale": PCL,
     "items": ["Repeated disturbing memories", "Repeated disturbing dreams", "Feeling as if it were happening again",
               "Feeling upset when reminded", "Strong physical reactions to reminders", "Avoiding memories or feelings",
               "Avoiding external reminders", "Trouble remembering parts of it", "Strong negative beliefs",
               "Blaming self or others", "Strong negative feelings", "Loss of interest in activities",
               "Feeling distant from others", "Trouble feeling positive emotions", "Irritability or angry outbursts",
               "Taking risks or self-destructive behavior", "Being superalert or on guard", "Feeling jumpy or easily startled",
               "Difficulty concentrating", "Trouble falling or staying asleep"],
     "bands": [[0, "Below threshold"], [33, "Probable PTSD"]]},
    {"form_id": "ACE", "name": "ACE", "full_name": "Adverse Childhood Experiences", "module": "ACE",
     "prompt": "Before your 18th birthday…", "scale": YN,
     "items": ["Emotional abuse by a parent or adult", "Physical abuse by a parent or adult", "Sexual abuse",
               "Felt unloved or unsupported by family", "Neglect of basic needs", "Parents separated or divorced",
               "Witnessed violence against a parent", "Lived with someone who misused alcohol or drugs",
               "Household member with mental illness", "Household member incarcerated"],
     "bands": [[0, "No ACEs reported"], [1, "1–3 ACEs"], [4, "High (4 or more)"]]},
    {"form_id": "PCPTSD5", "name": "PC-PTSD-5", "full_name": "Primary Care PTSD Screen for DSM-5", "module": "PC-PTSD",
     "prompt": "In the past month, have you…", "scale": YN,
     "items": ["Had nightmares or unwanted thoughts about it", "Tried hard not to think about it or avoided reminders",
               "Been constantly on guard or easily startled", "Felt numb or detached", "Felt guilty or unable to stop blaming yourself"],
     "bands": [[0, "Negative screen"], [3, "Positive screen"]]},
    {"form_id": "AUDIT", "name": "AUDIT", "full_name": "Alcohol Use Disorders Identification Test", "module": "AUDIT",
     "prompt": "Thinking about the past year…", "scale": AUD_FREQ,
     "items": ["How often you have a drink containing alcohol", "Drinks on a typical drinking day (scored 0–4)",
               "How often 6 or more drinks on one occasion", "Unable to stop once started", "Failed to do what was expected",
               "Needed a drink in the morning", "Felt guilt or remorse after drinking", "Unable to remember the night before",
               "You or someone else injured because of drinking (scored 0, 2, 4)", "Others concerned about your drinking (scored 0, 2, 4)"],
     "bands": [[0, "Low risk"], [8, "Hazardous"], [16, "Harmful"], [20, "Possible dependence"]]},
    {"form_id": "AIMS", "name": "AIMS", "full_name": "Abnormal Involuntary Movement Scale", "module": "AIMS",
     "prompt": "Rate the highest severity observed in each area…", "scale": AIMS_SCALE,
     "items": ["Muscles of facial expression", "Lips and perioral area", "Jaw", "Tongue",
               "Upper extremities", "Lower extremities", "Neck, shoulders and hips"],
     "bands": [[0, "No significant movements"], [2, "Possible — review"], [6, "Probable — review"]]},
    {"form_id": "SDOH", "name": "SDOH", "full_name": "Social Determinants of Health Screen", "module": "SDOH",
     "prompt": "In the past 12 months…", "scale": SDOH_RISK,
     "items": ["Worried about losing housing", "Ran out of food before having money for more", "Lacked transportation to appointments",
               "Utilities shut off or threatened", "Felt unsafe where you live", "Felt lonely or isolated most of the time",
               "Unemployed and seeking work", "Trouble paying for medicine or care"],
     "bands": [[0, "No needs identified"], [1, "Some needs"], [3, "Multiple needs"]]},
]
write("assessment_forms.json", "Instrument definitions for the header's assessment quick views. Item wording "
      "is ABBREVIATED for prototyping; production must use each instrument's validated wording and licensing terms.",
      ["form_id", "name", "full_name", "module", "prompt", "scale", "items", "bands", "flag_item"], FORMS)

def band(form, score):
    out = form["bands"][0][1]
    for lo, label in form["bands"]:
        if score >= lo: out = label
    return out

adm, n = [], 1
for c in clients:
    cid = c["client_id"]
    for f in FORMS:
        s0 = seed(cid + f["form_id"])
        if cid != "CL-100235" and s0 % 3 == 0: continue          # not every client has every instrument
        sev = (s0 % 100) / 100                                   # 0..1 baseline severity
        if cid == "CL-100235" and f["form_id"] in ("PCL5", "AUDIT", "PHQ9"): sev = 0.62
        if f["form_id"] == "AIMS": sev *= 0.3                     # movement findings are uncommon
        top = f["scale"][-1][1]
        runs = 1 if f["form_id"] == "ACE" else 1 + s0 % 3         # ACE is typically given once
        for j in range(runs):                               # 1–3 administrations, most recent first
            level = max(0.0, sev - 0.12 * (2 - j) + 0.0)          # older ones a little worse = improving
            resp = []
            for i in range(len(f["items"])):
                r = seed(cid + f["form_id"] + str(j) + str(i)) % 100 / 100
                v = int(round(level * top + (r - 0.5) * top * 0.6))
                v = max(0, min(top, v))
                if f["form_id"] == "AUDIT" and i >= 8: v = (0, 2, 4)[min(2, v // 2)]
                resp.append(v)
            if f["form_id"] == "PHQ9" and resp[8] and seed(cid + "si") % 4: resp[8] = 0   # keep item 9 rare
            score = sum(resp)
            adm.append({"administration_id": "ADM-%04d" % n, "client_id": cid, "form_id": f["form_id"],
                        "date": iso(ago(12 + (s0 % 25) + j * 90)), "administered_by_staff_id": ("ST-2006", "ST-2003", "ST-2002")[(s0 + j) % 3],
                        "responses": resp, "score": score, "band": band(f, score),
                        "flagged": bool(f.get("flag_item") and resp[f["flag_item"] - 1] > 0)})
            n += 1
write("assessment_administrations.json", "Scored administrations with item-level responses, per client "
      "and instrument, most recent first. Illustrative only — not scoring guidance.",
      list(adm[0].keys()), adm)

# ---- Client notes (care team ↔ care team, about one client) ---------------
# Same fields production collects on a patient note: Topic (from the agency's
# topic table), Importance (Low → Critical), Show in header, and the new
# Notify Care Team flag, which is what puts a note in colleagues' notification
# centers with a read receipt. Topics must exist in NOTE_TOPICS (32-quickviews).
TEMPLATES = [
    ("Scheduling", "Asked to move Thursday sessions to afternoons — please check before booking.", "Low", False),
    ("Allergies", "Mentioned a shellfish allergy at the front desk today. It isn't in the chart yet.", "High", True),
    ("Transportation", "Transportation voucher approved through the end of the month.", "Low", False),
    ("Therapy", "Was tearful in group this morning. Worth a check-in before the next session.", "Medium", True),
    ("Pharmacy", "Pharmacy called about prior authorization on the latest refill. Told them the prescriber will follow up.", "Medium", False),
    ("Court / legal", "Court date moved to the 14th. A letter of attendance will be needed.", "Medium", False),
    ("Contact information", "Prefers text only — please don't call the home number.", "Medium", True),
    ("Housing", "Housing application submitted; waiting to hear back from the landlord.", "Low", False),
    ("Medications", "Missed this morning's medication pass. Came in at noon and took it.", "High", True),
]
notes, n = [], 1
for c in clients:
    cid = c["client_id"]
    for k, t in enumerate(pick(TEMPLATES, cid + "notes", 2 + seed(cid + "nc") % 3)):
        s = seed(cid + t[0])
        author = ("ST-2004", "ST-2006", "ST-2008", "ST-2009", "ST-2005")[s % 5]
        readers = [x["staff_id"] for x in staff if seed(cid + t[0] + x["staff_id"]) % 3 == 0 and x["staff_id"] != author]
        if k == 0 and "ST-2003" in readers: readers.remove("ST-2003")   # at least one unread for the signed-in user
        notes.append({"note_id": "CN-%04d" % n, "client_id": cid, "author_staff_id": author,
                      # 8:00–15:59, so nothing lands after the prototype's 16:00 "now"
                      "timestamp": "%sT%02d:%02d:00" % (iso(ago(k * 3 + s % 4)), 8 + s % 8, s % 60),
                      "topic": t[0], "importance": t[2], "show_in_header": True, "notify_team": t[3],
                      "body": t[1], "read_by": readers})
        n += 1
    for m in msgs:   # fold in the seed's staff messages that name this client
        if m.get("related_client_id") != cid: continue
        notes.append({"note_id": "CN-%04d" % n, "client_id": cid, "author_staff_id": m["sender_staff_id"],
                      "timestamp": m["timestamp"], "topic": "Care coordination", "importance": "Low", "show_in_header": True,
                      "notify_team": False, "body": m["body"].replace(cid, "this client"),
                      "read_by": ["ST-2003"] if m["read_status"] == "Read" else []})
        n += 1
# Some agencies use internal notes as a contact log or audit trail, so a
# client can have dozens a month. Emily Nguyen (CL-100236) gets a run of
# them, enough to page through on the Internal Notes page (2026-12-15).
# Plain notes only: no Notify Care Team, already read by the signed-in user,
# so the header badge and the bell don't change. Two were edited and two
# deleted (a soft delete; production shows them with Show Deleted Notes).
CONTACT_LOG = [
    ("Scheduling", "Left a voicemail confirming Tuesday's appointment.", "Low"),
    ("Scheduling", "Called back; confirmed for Tuesday at 2:00.", "Low"),
    ("Transportation", "Booked a ride for Tuesday. Pickup at 1:15.", "Low"),
    ("Contact information", "Texted the appointment reminder, per her preference.", "Low"),
    ("Care coordination", "Spoke with her primary care office about the lab order. They'll fax results.", "Medium"),
    ("Lab results", "Lab results received by fax and sent to the prescriber.", "Medium"),
    ("Pharmacy", "Pharmacy confirmed the refill is ready for pickup.", "Low"),
    ("No-shows", "No answer at the 10:00 check-in call. Left a message.", "Low"),
    ("No-shows", "Reached her at 3:30. She'd overslept; rescheduled for Friday.", "Low"),
    ("Housing", "Housing navigator called. Viewing set for next Wednesday.", "Medium"),
    ("Transportation", "Bus pass renewed for the month.", "Low"),
    ("Referrals", "Referral to the dental clinic sent. Waiting on an appointment date.", "Low"),
    ("Referrals", "Dental clinic called with an appointment on the 3rd.", "Low"),
    ("Medical follow-up", "Asked about her blood pressure readings. She's tracking them at home.", "Medium"),
    ("Therapy", "Asked to move group to the evening cohort. Passed to the group facilitator.", "Low"),
    ("Scheduling", "Moved Friday's session to Monday at her request.", "Low"),
    ("Contact information", "New mobile number verified by text. Chart updated.", "Medium"),
    ("Care coordination", "Case conference scheduled with her care team for the 18th.", "Medium"),
    ("Court / legal", "Probation officer requested an attendance letter. Sent after her consent was checked.", "High"),
    ("Transportation", "Ride cancelled by the provider. Rebooked with another company.", "Low"),
    ("Pharmacy", "Pharmacy says the new prescription needs a prior authorization.", "Medium"),
    ("Scheduling", "Confirmed next week's appointments by text.", "Low"),
    ("Other", "Left a bag of donated hygiene supplies for her at the front desk.", "Low"),
    ("Housing", "Viewing went well. Application submitted.", "Medium"),
]
log_authors = ("ST-2003", "ST-2004", "ST-2006", "ST-2009", "ST-2005")
for k, (topic, body, imp) in enumerate(CONTACT_LOG):
    s = seed("CL-100236log" + str(k))
    author = log_authors[s % len(log_authors)]
    day = ago(20 + (len(CONTACT_LOG) - 1 - k) * 3 + s % 2)   # oldest first, all older than her original notes
    edited = k in (4, 13)
    gone = k in (7, 20)
    notes.append({"note_id": "CN-%04d" % n, "client_id": "CL-100236", "author_staff_id": author,
                  "timestamp": "%sT%02d:%02d:00" % (iso(day), 8 + s % 8, s % 60),
                  "topic": topic, "importance": imp, "show_in_header": True, "notify_team": False,
                  "body": body, "read_by": ["ST-2003"],
                  "deleted": gone,
                  "updated_at": "%sT%02d:%02d:00" % (iso(day + dt.timedelta(days=1)), 9 + s % 6, (s * 7) % 60) if edited or gone else None,
                  "updated_by_staff_id": ("ST-2007" if gone else author) if edited or gone else None})
    n += 1
for x in notes:   # every note carries the same fields
    x.setdefault("deleted", False); x.setdefault("updated_at", None); x.setdefault("updated_by_staff_id", None)
write("client_notes.json", "Notes care-team staff leave each other about a client, with production's fields "
      "(topic, importance, show_in_header) plus notify_team. read_by lists who has marked each one read. "
      "deleted is production's soft delete; updated_at / updated_by_staff_id are its Update Info.",
      list(notes[0].keys()), notes)

# ---- Service plans (the "golden thread") ----------------------------------
# Field set follows production's Service Plan form: Service Plan (plan type,
# dates, meeting, supports, recommended services, transition plan, SMI),
# Goals/Objective (identified need, domain of wellness, specific objective,
# current measure, interventions with service category / codes / frequency /
# provider) and Agreements (agreement, copy offered, signatures). Plans are
# either Axiom-governed or agency-custom. Everything here is fictional.
PLAN_TYPES = [("Outpatient", False), ("Residential", False), ("Case Management", False),
              ("Medication Management", False), ("Housing Stability Plan", True), ("Recovery Support Plan", True)]
GOALS = [
    ("Wants to feel less depressed most days", "Behavioral health",
     "Reduce PHQ-9 score from 16 to below 10", "PHQ-9 = 16", "PHQ-9 below 10", "PHQ-9 = 12",
     [("Individual therapy", "H0004", "Weekly", "ST-2006"), ("Medication management", "99213", "Monthly", "ST-2002")]),
    ("Keep stable housing", "Housing",
     "Pay rent on time for 3 consecutive months", "Behind 1 month", "3 months on time", "1 month on time",
     [("Case management", "T1016", "Twice a month", "ST-2004"), ("Housing support", "H0043", "Weekly", "ST-2005")]),
    ("Stay sober and avoid relapse", "Substance use",
     "Attend 3 recovery meetings a week and keep negative screens", "1 meeting a week", "3 meetings a week", "2 meetings a week",
     [("Group counseling", "H0005", "Weekly", "ST-2006"), ("Peer support", "H0038", "Weekly", "ST-2008")]),
    ("Get back to work", "Employment & education",
     "Complete 2 job applications a week with support", "0 applications", "2 a week", "1 a week",
     [("Supported employment", "H2023", "Weekly", "ST-2004")]),
    ("Take medications as prescribed", "Physical health",
     "Take morning medications at least 6 days of 7", "4 days of 7", "6 days of 7", "5 days of 7",
     [("Medication monitoring", "H2010", "Daily", "ST-2008")]),
    ("Spend more time with family", "Social connection",
     "One family contact a week, by phone or in person", "Twice a month", "Weekly", "3 times a month",
     [("Family therapy", "90847", "Twice a month", "ST-2006")]),
    ("Manage daily routines on my own", "Daily living skills",
     "Plan and cook 3 meals a week without help", "1 meal a week", "3 meals a week", "2 meals a week",
     [("Skills training", "H2014", "Weekly", "ST-2004")]),
]
SUPPORTS = ["Yes — sister", "Yes — mother", "Yes — partner", "No", "Yes — grandmother"]
plans, n = [], 1
for c in clients:
    cid = c["client_id"]
    k = seed(cid + "plans")
    for j, (ptype, custom) in enumerate(pick(PLAN_TYPES, cid + "ptype", 1 + k % 2)):
        s = seed(cid + ptype)
        start = ago(20 + s % 80)
        length = (90, 120, 180)[s % 3]
        end = start + dt.timedelta(days=length)
        status = "Active"
        if j == 1 and s % 2 == 0:          # some clients' second plan is an older, closed-out one
            start = ago(220 + s % 60); end = start + dt.timedelta(days=180); status = "Completed"
        elapsed = max(0, min(1, (TODAY - start).days / max(1, (end - start).days)))
        bias = -30 if s % 3 == 1 else 0     # about a third of plans run behind their own calendar
        goals = []
        for g_i, g in enumerate(pick(GOALS, cid + ptype + "g", 2 + s % 3)):
            gs = seed(cid + ptype + g[0])
            # progress drifts around elapsed time, so some plans run ahead and some behind
            prog = 100 if status == "Completed" else max(0, min(99, int(elapsed * 100) + bias + (gs % 41) - 20))
            goals.append({
                "goal_id": "SPG-%04d-%d" % (n, g_i + 1), "identified_need": g[0], "domain_of_wellness": g[1],
                "specific_objective": g[2], "baseline_measure": g[3], "target_measure": g[4],
                "current_measure": g[4] if prog >= 100 else g[3] if prog == 0 else g[5],
                "progress_pct": prog, "status": "Met" if prog >= 100 else ("Not started" if prog == 0 else "In progress"),
                "interventions": [{"service_category": iv[0], "service_code": iv[1], "frequency": iv[2], "provider_staff_id": iv[3]} for iv in g[6]],
            })
        editor = ("ST-2003", "ST-2004", "ST-2006")[s % 3]
        plans.append({
            "plan_id": "SP-%04d" % n, "client_id": cid, "plan_type": ptype, "governance": "Custom" if custom else "Axiom",
            "status": status, "plan_date": iso(start), "review_date": iso(end),
            "last_edited": iso(min(TODAY, start + dt.timedelta(days=(s % 30) + 3))), "last_edited_by": editor,
            "individuals_at_meeting": "Client, primary clinician" + (", case manager" if s % 2 else ""),
            "family_supports": SUPPORTS[s % len(SUPPORTS)],
            "recommended_services": "Continue outpatient services; " + goals[0]["interventions"][0]["service_category"].lower() + " as primary service.",
            "transition_plan": ("Not applicable", "Step-down to outpatient planned", "Discharge planning started")[s % 3],
            "smi_determination": ("Not determined", "SMI — eligible", "Not SMI")[s % 3],
            "agreement": "Yes" if s % 4 else "No",
            "copy_offered": bool(s % 5),
            "signatures": [
                {"role": "Client", "name": None, "date": iso(start + dt.timedelta(days=1))},
                {"role": "Employee", "staff_id": editor, "date": iso(start + dt.timedelta(days=1))},
                {"role": "BH professional review", "staff_id": "ST-2002", "date": iso(start + dt.timedelta(days=4)) if s % 3 else None},
            ],
            "goals": goals,
        })
        n += 1
write("service_plans.json", "Service plans per client — Axiom-governed and agency-custom — with goals, objectives, "
      "measures, interventions and signatures, following production's Service Plan form. Fictional.",
      list(plans[0].keys()), plans)
