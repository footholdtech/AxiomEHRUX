# Productivity

Staff, and the supervisors they report to, track progress toward a
productivity goal. It's grounded in the Radicle User Research page
[Productivity](https://radicle-health.atlassian.net/wiki/x/KoBbEwI):

- Supervisors watch billable hours, documentation timeliness and missed
  appointments.
- Agencies set targets and sometimes pay incentives for exceeding them.
- Staff want to see, in real time, what they'd get paid for if they
  uploaded today's services.

- Code: `src/57-productivity.jsx`. The AI answers are in
  `src/38-ai-assistant.jsx`.
- Seed data: `tools/build-productivity-fixtures.py` writes
  `productivity.json`. Run it before `tools/build-refdata.py`.
- Added 2026-12-03.

## Where it shows up

| Place | What |
| --- | --- |
| **Home › My Productivity** | The full widget, below My Clients and the Approvals & Tasks / Critical Info row. Day, Week or Month, with previous and next. Goal tiles, a chart of activity over time, work tiles. Hours or minutes. |
| **Client Summary › My Time With *client*** | The slim version: this week or this month, for that client and the signed-in clinician only, plus their last eight weeks of billable time together. |
| **AI Assistant** | "What's my productivity for the week?" (a suggested prompt) and typed questions such as "How many billable hours do I have this month?". In a chart, the same questions answer for that client only. |

It was first on Home until 2026-12-10. Lisa moved it down: the caseload
is what a clinician acts on, and productivity is something they refer to.

My Productivity replaced the artboard's old "Productivity" module. That was
a client list filtered by Up to Date, Upcoming and Overdue, which duplicated
My Clients. Home still has nine modules.

### The widget

**Goal tiles:**
- **Expected:** the goal for the period. It names the position, and says
  what lowered it ("Goal less Labor Day (8 hr)").
- **Billable so far:** plus what's waiting on notes.
- **Remaining:** plus what's still scheduled.
- **% of Goal:** with a pace badge for the current period:
  - **On pace:** at least 95% of the hours expected by today.
  - **Slightly behind:** at least 80%.
  - **Behind pace:** below 80%.
  - When completing the open notes would close the gap, it says so:
    "Complete 2 notes to catch up".

**The chart:** one bar per hour (Day), day (Week) or week (Month). A dashed
tick on each bar marks that bucket's expected hours. The bars show four
things:
- billable time counted (solid);
- waiting on notes (outlined);
- scheduled, for future buckets (dashed outline);
- non-billable time, optional (the second colour).

The chart has a hover tooltip on each bar and a Table view. It's drawn at its
measured width, so text is never stretched.

It's kept quiet on purpose (2026-12-10, after Lisa found the first version
visually arresting "and not in a good way"):
- 132px tall, with three to five gridlines;
- bars at most 20px wide;
- expected marks as thin solid lines in the secondary text colour;
- a week shows the agency's workdays only, unless a weekend has time on it.

**Work tiles:**
- Total Appointments.
- Completed Appointments.
- Completed Notes, with how many were completed late.
- Incomplete Notes, with the number of auto-saved items.
- No Shows.

**Supervisors** pick a direct report from the header ("Jonathan Price
(direct report)"). They see that person's totals only. No client names
leave a staff member's own view.

## What counts

- **Billable time counts once the note is completed.** A completed note
  creates the encounter. An appointment that was attended but not yet
  documented shows as "waiting on notes". It's shown, but not counted.
- **The goal is billable time only.** Expected, Remaining and % of Goal
  never include non-billable time.
- **Non-billable time is optional for staff.** Clinicians can add it to
  their own chart (supervision, team meetings, documentation time,
  training, and non-billable client work). It only adds a bar segment.
- **Billable or not.** In the product, this comes from the service's code:
  a service with no code creates no claim (Service Builder already warns
  about this). The appointment fixtures carry a reason rather than a
  service, so the prototype maps each reason in `activity_types`.
- **Cancelled appointments** don't count toward Total Appointments.
  **No-shows** do, and are counted separately.
- **Late notes.** A note completed more than `note_due_days` (3) after the
  service is late. The research quotes 2.5 days at one agency.

## The goal comes from the HR position, not the security role

A **position** (job) carries a weekly billable goal at 1.0 FTE, for example
Clinical Social Worker (LCSW) at 30 hours. A staff member holds one position
at an FTE. Two people with the same security role can hold different
positions with different goals, which is why it isn't hung on the role.

```
weekly goal  = position.weekly_goal_hours × staff.fte
daily goal   = weekly goal ÷ 5, on workdays
time off     lowers that day by hours_off ÷ hours_per_workday
```

Seeded positions:

| Staff | Position | Weekly goal |
| --- | --- | --- |
| Priya Raman | Clinical Social Worker (LCSW) | 30 hr at 1.0 FTE |
| Jonathan Price | Associate Therapist | 30 hr at 0.8 FTE, so 24 hr |

Program Director and QA have no goal, so they don't see the widget.

## Agency configuration

Every rule above is a key in `productivity.json › config`. The prototype
implements the defaults; the rest is there so another agency can measure
differently without a rebuild:

| Key | Default | Other values an agency might want |
| --- | --- | --- |
| `measure` | `billable_hours` | `billable_units` (15-minute units), `billable_dollars` ("$300 more services a week"), `client_time_percent` ("52% of time with clients") |
| `counts_when` | `note_completed` | `note_approved`, for agencies whose supervisors co-sign before billing |
| `week_starts_on`, `workdays`, `hours_per_workday` | Monday; Mon–Fri; 8 | Four 10-hour days, residential shifts |
| `prorate_for_time_off` | true | false |
| `staff_can_show_non_billable` | true | false, which hides the checkbox |
| `supervisors_see_direct_reports` | true | false, or extended to program directors seeing a program |
| `note_due_days` | 3 | Any number, per agency or per document type |
| `pace.on_track`, `pace.watch` | 0.95, 0.8 | Agency thresholds |
| `periods`, `default_period` | day, week, month; week | Pay period, quarter (the incentive example in the research is quarterly) |

### Admin › Productivity Goals (planned, not built)

One page under Admin, beside the other agency configuration:

1. **How we measure.** The `measure` and `counts_when` settings, the work
   week, time-off proration, and the late-note threshold.
2. **Goals by position.** A table of HR positions, each with a weekly goal
   at 1.0 FTE, or "Not measured". An effective date, so a goal can change on
   July 1 without rewriting history.
3. **Who sees what.** Whether staff can show non-billable time, and whether
   supervisors see direct reports.
4. **Time off.** Agency holidays here. PTO and training come from HR or
   payroll, or a staff calendar, so it's an integration question (see open
   questions).

Positions and FTE belong with the staff record (HR), not inside
productivity. The admin page reads them; it doesn't own them.

## Seed data

All fictional.

- Fifteen weeks, 06/01 to 09/21/2026, for Priya Raman and Jonathan Price:
  - appointments, each with its note state;
  - phone and collateral contacts with no appointment;
  - non-client staff time;
  - four auto-saved drafts.
- The appointments are folded into the shared appointment list at load
  (`10-data.jsx`), so the calendar, the client pages, Home and the AI agree.
- **Attendance** is derived from the appointment id (`apptOutcome`, roughly
  1 in 10 a no-show and 1 in 10 cancelled). The generator uses the same hash.
- **Time off:**
  - Independence Day (observed) and Labor Day, agency-wide;
  - two days of PTO for Priya in August, and a half day of training on
    09/18;
  - one day of PTO for Jonathan.
- **The story on the pinned date** (Thursday, 09/24, so the week in
  progress has three days of data):
  - Priya has 14.3 hours billable this week (48% of 30), with 2.8 more
    hours waiting on four notes.
  - 18 hours were expected by today, so she's behind pace.
  - The previous week was cut by a half day of training.
  - August was lowered by two days of PTO.

## Open questions

1. **When does time count: completion or approval?** If a supervisor
   co-signs before a claim goes out, counting at completion overstates
   billable time. Which do agencies want, and do they want both shown?
2. **Units versus hours.** Many payers bill 15-minute units with rounding
   rules (the 8-minute rule). Should the goal be in units, or in hours that
   are rounded the way the claim will be?
3. **Group sessions.** Is a 90-minute group with 8 clients 90 minutes of the
   clinician's time, or 8 encounters? The prototype counts the clinician's
   time once.
4. **Where time off comes from.** Payroll or HR integration, a staff
   calendar, or entered by the supervisor?
5. **Non-billable time that agencies do value**, such as travel and
   training. Do some agencies want a second goal for it, or credit against
   the billable goal?
6. **Supervisors beyond direct reports.** Program directors across a
   program, and team rollups. That points to reporting, which is out of
   scope here.
7. **Incentives.** The research describes payments for hours over goal per
   quarter. Is that in scope for the product or only for reporting?
8. **Pressure and wellbeing.** The research is clear that staff feel the
   pressure to keep the agency solvent. The widget never ranks staff
   against each other, and supervisors see totals, not client lists. Keep
   it that way unless an agency asks otherwise.
