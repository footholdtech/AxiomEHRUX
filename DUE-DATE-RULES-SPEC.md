# Due Date Rules

**Admin › Due Date Rules** (under Builders, beside Service Builder) sets the
cadence of due dates and warnings, relative to service dates. Each rule
records:

- how long after a start date the first one is due;
- how often it's due after that;
- how early staff are warned;
- which clients it's for: programs, and optionally an age range and the
  assigned staff's role, all of which must be true.

A rule says nothing about **what** is due, and does nothing on its own.
**Services subscribe to rules**, at two levels:

- **On a step.** Each document or appointment in a service can subscribe to
  rules (a consent renews every 12 months).
- **On the whole service, as its deadline.** A workflow service, such as an
  intake, can use a rule for all of its required steps (Teen Crisis Intake
  within 5 days of referral). The deadline sets each required step's first
  due date, and the step's own rules take over for the renewals after it.

So one rule, such as Standard Annual Consent, serves dozens of services, and
changing it moves all of them. See `SERVICE-BUILDER-SPEC.md`.

The page was first called "Compliance Rules". It was renamed because
compliance is much broader: note structure, how actions are performed, and
the order processes are completed in. This page covers only the cadence.

- Code: `src/54-due-date-rules.jsx`. Service Builder is
  `src/55-service-builder.jsx` (admin) and `src/56-services-staff.jsx` (staff).
- Seed data:
  - `tools/build-due-date-fixtures.py` writes `due_date_rules.json`.
  - `tools/build-service-fixtures.py` writes `services.json`, with 11
    templates, 35 versioned services and the building block libraries.
  - Eighteen seed rules:
    - DDR-010 to 012 are service deadlines (an intake within 5 or 14 days
      of referral, discharge paperwork within 3 days);
    - DDR-013 and 014 count from a birthday;
    - DDR-015 has a staff role condition;
    - DDR-016 to 018 are the CalWORKs checklists, and DDR-018 counts from
      another document's completion.
- Storage key `axiom-due-date-rules-v6`; it moved to v6 on 2026-12-10 for
  the CalWORKs rules. Each move reset rule edits saved in the browser.
- The old `/compliance-rules` routes still resolve.

## One screen, conditions joined by AND

The builder is one screen. It still reads as a sentence, because a rule is
a logic statement, but every part of "which clients" is a condition, and
all of them must be true:

> First due **30 days** after the **program enrollment start date**, then
> every **6 months**. For clients in **Recovery Today, Safe Harbor**, and
> aged **12** to **17**, and assigned to a **Psychiatric Provider**.

- **Programs are always there**: all programs, or specific ones.
- **"And…" adds a condition**: the client's age, or their assigned staff's
  role. Each kind can be added once; one already added isn't offered
  again. Each has a remove button.
- **Conditions that contradict each other are errors**, for example a
  rule due before the client turns 18 limited to ages 18 to 25.

This replaced a first question, "What Drives This Rule?" (relationship or
age), on 2026-12-03. A developer pointed out that the either/or choice
limited the setup: a rule can be tied to a program **and** an age range.
Lisa kept the sentence rather than a plain checklist, and added "And…" for
the extra conditions.

## The rule

| Field | Values | Notes |
| --- | --- | --- |
| First due | *n* days / weeks / months / years **after** a start date, or **before / after** the client turns *age* | 0 means due on the start date or birthday |
| Start date (anchor) | Client assignment to provider · Client referral date · IBHIS enrollment start date · Client reassignment · Client enrollment start date · Program enrollment start date · Client discharge date · Another document is completed · Client turns an age | The brief's list, in the brief's order, plus a document's completion and a birthday |
| Completion of | one or more documents from Service Builder's library | Only for "Another document is completed". See "Counted from another document" |
| Then | due every *n* days / weeks / months / years, **or** not due again | |
| Counted from | the previous due date (fixed schedule) **or** the date it was last completed (rolling) | See "Scheduling" below |
| Warn staff | *n* days / weeks / months before each due date | 0 means no warning |
| Programs | All programs · Specific programs | Always present. "Discharged from" for a rule that starts at discharge |
| And aged | *min* to *max*, either blank for open-ended | Optional condition |
| And assigned to | one or more staff roles | Optional condition |
| Staff can mark it not needed for a client | off by default | See "Staff overrides" |
| Allow a client's start date to be changed | off by default | Only by the roles chosen (QA / Compliance Specialist by default). A different start date, with a reason; every due date recalculates from it |
| Name | optional | Left blank, a name is generated from the logic |
| Status | Active / Inactive | An inactive rule stays attached but tracks nothing and reminds no one |

The builder reads as a sentence. Beside it, **How It Reads** restates the rule
in plain language, and **Example Schedule** shows the first four due dates
and their warning dates for a start date you pick. Each is marked Past,
Warning now or Upcoming, as of the prototype's today.

## When a rule stops

There's no stop setting. A rule stops for a client when they no longer match
it, or their record becomes inactive. How It Reads spells out what that
means for the rule being edited, for example "It stops for a client when
they leave these programs, they turn 21 or their record becomes inactive."

The old "When Does It Stop?" checkboxes were removed on 2026-12-03, after
the developer called them redundant. Checked against each option:

| Old stop option | Now covered by |
| --- | --- |
| Discharged from the agency | The program condition: a discharged client isn't in any program |
| Record becomes inactive | Always true, for every rule |
| Turns *n* | The age condition's upper age |
| Reassigned to another provider | Not a condition. A new assignment starts the rule over for the new provider, which is what stopping it was standing in for |

So they are redundant, provided engineering builds three behaviours that
used to be implied by the settings:

1. **Conditions are checked continuously**, not only when a due date is
   created. When a client stops matching, their open and overdue due dates
   close with that reason. They aren't deleted, and completed work stays on
   the record.
2. **A rule that starts at discharge checks the programs the client was
   discharged from.** Otherwise the program condition would never be true
   for it. Such a rule runs until it's done. If it repeats, discharged
   clients keep coming due, so the builder notes that (the developer's
   point about bloating the grid).
3. **A start date that happens again starts the rule over**: a
   reassignment, a re-enrollment, a readmission.

## Birthdays and ages

Two different things:

- **Counted from a birthday** is a start date: "First due 60 days
  **before** the client turns **26**". Repeat, warning and overrides work
  as for any rule. The start-date override becomes "Staff can correct a
  client's date of birth for this rule", and the example schedule asks for
  a date of birth.
- **An age range** is a condition on who it's for: "and aged 12 to 17".

They combine. "Transition Plan Before 18" is due 6 months before 18 for
clients in Recovery Today and Safe Harbor.

Nothing happens on its own at an age. An agency might call a rule "Standard
Insurance Age Out", but it's built as a due date before a birthday, and
staff act on it, usually by starting discharge paperwork.

## Counted from another document

Added 2026-12-10, from a customer's email about their **CalWORKs 3-Month
Checklist**: it "only needs to populate between the scheduled 6-month and
annual checklist", and asks different questions from them.

The rule reads:

> First due **3 months** after the **completion of** **CalWORKs 6-Month
> Checklist or CalWORKs Annual Checklist**. Then not due again.

- **The start date is a document's completion.** Pick "Another document is
  completed" in the start-date menu. The menu then reads "completion of",
  and a picker of Service Builder's documents appears beside it. One
  document or several; any of them counts.
- **Each completion starts it over.** Completing a 6-month or annual
  checklist creates a new 3-month due date. If one is still open, it's
  replaced rather than stacked. So it's normally "not due again", and the
  builder sets that when you pick this start date.
- **It follows the real dates.** The seed client Emily Nguyen completed her
  annual checklist on 07/01, 10 days late. Her 3-month checklist is due
  10/01, not 09/21, and her chart's Services page says what it was counted
  from.
- **Why not a fixed schedule?** "First due 9 months after enrollment, then
  every 6 months" lands between the checkpoints too, but only while every
  checkpoint is on time. Counting from completion keeps the spacing the
  customer cares about.
- **Errors and notes:**
  - choosing no document is an error;
  - a rule that governs one of its own trigger documents gets a note, since
    each completion would schedule the next. The rolling "counted from the
    date it was last completed" says that more plainly;
  - a repeating document rule gets a note that it repeats until a trigger
    document is completed again.
- **Staff side.** A due date counted from a document doesn't exist until
  one of those documents has been completed for the client
  (`sbLastCompleted` in `56-services-staff.jsx`).

## Staff overrides

Both are off by default.

- **Staff can mark it not needed for a client** (was "cancel this rule").
  The developer asked when staff would ever do this, and who would undo it.
  It's rare, and a criterion should be preferred where one exists. But
  without it, a staff member can be stuck with a reminder they can't
  dismiss, for a document that isn't really due for this client. The
  reason stays on the record. It can be turned back on from the client's
  due dates; who may do that is open question 6.
- **Allow a client's start date to be changed**, or a date of birth to be
  corrected for a birthday rule, or the completion date a document rule
  counts from. With a reason.
  - **Only the roles chosen can.** Added 2026-12-10, from customer
    feedback: agencies don't want any staff member moving a due date.
    Usually it's someone in compliance.
  - Turning it on picks **QA / Compliance Specialist**. The admin can add
    or swap roles; at least one is required.
  - Everyone else sees the date, who changed it and why, but can't change
    it.
  - "Mark it not needed" stays open to any staff member, on purpose. It's
    for the clinician stuck with a reminder they can't clear, so limiting
    it to compliance would bring that problem back. It could take the same
    role picker if customers ask.

## Seed rules

Every seed rule has a name an admin would give it:

| Rule | Cadence | Services |
| --- | --- | --- |
| IBHIS CANS Reassessment | 6 months after the IBHIS enrollment start, then every 6 months · Recovery Today, Safe Harbor · ages 0 to 20 | 4 |
| Standard Annual Consent | Annual from program enrollment · warning 2 months before · All programs | 43 |
| Service Plan Review | 30 days after program enrollment, then every 6 months · start date changeable by QA / Compliance Specialist or Clinical Director | 23 |
| Post-Discharge Follow-Up | One-time, 7 days after discharge · staff can cancel | 3 |
| First Contact After Assignment | One-time, 10 days after provider assignment | 26 |
| Post Reassignment Satisfaction | One-time, 30 days after reassignment | 26 |
| Quarterly Adult Screening | Quarterly from client enrollment · all programs · ages 18 or older | 12 |
| Bi-Weekly High Acuity Assessments | Every 2 weeks from program enrollment · Safe Harbor and Bridge Forward | 4 |
| Intake Assessment (Retired) | Inactive; no service uses it, so it is the one rule that can be deleted | 0 |
| Standard Insurance Age Out | Once, 60 days before turning 26 · all programs | 0 |
| Transition Plan Before 18 | Once, 6 months before turning 18 · Recovery Today, Safe Harbor | 0 |
| AIMS Every 6 Months | Every 6 months from provider assignment · assigned to a Psychiatric Provider | 0 |
| CalWORKs 6-Month Checklist | 6 months after program enrollment, then every 12 months | 1 |
| CalWORKs Annual Checklist | 12 months after program enrollment, then every 12 months | 1 |
| CalWORKs 3-Month Checklist | 3 months after the completion of the 6-month or annual checklist, each time · start date changeable by QA / Compliance Specialist | 1 |


## Generated names

An admin's name always wins. A rule left unnamed gets a short generated name:
the cadence and the start date only, as an admin would say it.

> Annual from program enrollment · Quarterly from client enrollment ·
> Bi-weekly from program enrollment · Twice-yearly from IBHIS enrollment ·
> One-time, 7 days after discharge

The warning, the scope and a first due date that differs from the repeat are
left out of the name because they have their own columns. Including them
made every name a paragraph.

Cadences without a common word read "Every 5 weeks from referral". The name
field shows the generated name as its placeholder; clearing a typed name
brings the generated one back.

Names must be unique. A short generated name collides more easily, for
example two annual rules from program enrollment with different warnings. In
that case the builder asks for a name rather than guessing one.


## Scheduling

- **Due dates are computed from the first due date, not chained.** Adding
  months clamps to the last day of the month (6 months after Aug 31 is
  Feb 28). Because each date is computed from the first, clamping never
  accumulates: Jan 31 → Feb 28 → Mar 31, not → Mar 28.
- **Fixed or rolling.** A fixed schedule keeps every due date where the start
  date put it. A rolling one restarts the clock from the date it was actually
  completed, so a late completion pushes the next one back. Agencies and
  payers mean different things by "every 6 months", so this is a setting on
  the rule rather than an engineering assumption.
- **Soft checks.** These are notes, not errors:
  - a warning as long as the cycle;
  - a first warning that starts before the start date;
  - a rule that starts at discharge and repeats.

## Programs

Programs and populations are the same thing in Axiom, so a rule is scoped to
all programs or to specific ones. An earlier draft also offered "Programs
serving a population", which listed the same programs a second way. It was
removed on 2026-12-03.

## Applied To

The list page shows a **count of services** for each rule. Clicking the count
opens a searchable, scrollable list with these columns:

- the service, linked to its editor;
- its programs;
- what in it the rule governs: steps, or "The whole service" for a deadline;
- its status (Active, Draft or Inactive).

Templates that use the rule are listed separately, after the services. A
rule used by hundreds of services stays one number in the table.

The rule's own page summarises what it governs across services, for example
"Release of Information (33), Informed Consent (23) …", with a button that
opens the same list.

Applied To is read-only here and derived from the services' newest version
(scheduled versions included, since that's what a rule change affects). A
rule doesn't store its services; services point at rules. Counts read the
same store as Service Builder, so an edit there shows here at once.

## Deleting and deactivating

- A rule that any service uses **can't be deleted**. Remove it from those
  services in Service Builder first, or make the rule inactive. Due-date
  history must still say which rule produced each date.
- A rule no service uses can be deleted.
- Editing a rule that services use warns how many services the change will
  move.


## Open questions for engineering and architecture

1. **When a rule changes, what happens to dates already issued?** Recompute
   every open due date, or only future cycles? And what about clients already
   in a warning period?
2. **Which start date wins?** A client can have several program enrollments,
   or a reassignment, in one episode. "Program enrollment start" needs to say
   which enrollment, probably the one in a program the rule covers.
3. **Rolling schedules and early completion.** If a 12-month item is done
   3 months early, does the clock restart from then? A rolling rule says yes;
   some payers say no.
4. **Effective and expiry dates.** Production's builder has Effective On and
   Expires On. The prototype has Active / Inactive only, per the brief. Do
   rules need a date window, for example a county standard that changes on
   July 1?
5. **IBHIS is LA County's system.** "IBHIS enrollment start date" is a
   county-specific anchor. A generalised "external system enrollment start
   (IBHIS, …)" would serve other counties and states without a one-off.
6. **Overrides.** Changing a start date is now limited to roles chosen on
   the rule. Still open: who can turn a "not needed" back on, whether either
   needs a supervisor's approval, and where the reason is reported. Is a
   role enough, or do agencies also want named people?
7. **Date of birth quality.** Estimated or missing dates of birth are
   common. What does a birthday rule or an age range do when there isn't
   one?
8. **One document, several services.** If a client is in two services that
   both contain Informed Consent under Standard Annual Consent, there should
   be one due date, not two. Track due dates per client, document and rule,
   not per service. Decided; see `SERVICE-BUILDER-SPEC.md`.
9. **Start dates to validate with users.** The developer questioned two:
   "Client reassignment" (reassigned to what: a provider, a program, a
   site?) and "Client discharge date" (it keeps discharged clients on the
   grid). Both stay for now; Lisa wants to check them with users.
10. **What "assigned to a role" means.** The prototype reads it as the
    client's assigned staff (care team) having that role, so the due date
    lands on that person's list. Confirm, and say what happens when a
    client has two assigned staff in different roles.
11. **Document start dates.** Questions for the CalWORKs customer and for
    engineering:
    - Is a 3-month checklist also due 3 months after intake? If so, the
      intake document goes in the same list.
    - When a checkpoint is very late, should the 3-month one be skipped if
      the next checkpoint is due within a month of it?
    - Does a draft, or only a signed document, count as completed?
    - If a trigger document is deleted or voided, does the due date it
      created go away?
