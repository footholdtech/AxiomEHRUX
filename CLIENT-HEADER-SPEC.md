# Client Header — Configuration & Interaction Design Spec

**Product:** AxiomEHR · **Prototype:** `axiom-discharge-prototype` (live: https://footholdtech.github.io/AxiomEHRUX/)
**Date:** 2026-09-28
**Purpose:** source material for writing Jira user stories. It describes behaviour as built in the prototype. §12 lists what still needs a product decision — treat nothing there as agreed.

> **How to use this in another session.** Attach this file and ask for user stories. §11 maps the content to the eight planned stories. All data in the prototype is fictional; no real PHI appears here.

---

## 1. Why this exists

A children's-services intake coordinator and a prescriber open the same chart for different reasons. BMI and blood pressure are noise to one and the whole point for the other. Today's header is identical for everyone, so every role reads around fields it doesn't need.

The answer is **two levels of control**:

| Level | Who | Controls |
| --- | --- | --- |
| **Agency** | System administrator | Named client headers ("Default Adult", "Prescriber"…), what each shows, which staff roles get which, and whether each is live |
| **User** | Any staff member | Which of the admin's active headers they personally use, and whether it opens collapsed |

Two extremes are deliberately avoided: one header for everyone (serves nobody well), and every field a per-user choice (nobody's header matches a colleague's, so "it's in the header" stops meaning anything).

---

## 2. The client header component

Rendered on every client-specific page, full width, directly under the breadcrumb, pinned under the top bar while the page scrolls. It frames the page rather than sitting inside it.

### Anatomy

| Region | Always shown? | Notes |
| --- | --- | --- |
| **Identity** — avatar, name with preferred name (e.g. `DeShawn "Dee" Carter`), status pill, pronouns, DOB with age | **Always** | Not configurable. The name takes the width it needs; the status pill sits directly after it. |
| **Internal Notes** button | **Always** | First in the action row; not configurable. Red badge top-right with the signed-in user's unread count. Opens the client's **Internal Notes** page (§2a; AX2-10730). Until 2026-12-15 it opened an overlay. |
| **Actions toolbar** — round icon buttons | Configurable (on/off + which buttons) | Followed by two fixed controls whenever the toolbar is on: **More Actions** and **Chat With Chart**. Every round button shows a **tooltip** above it on hover/focus with its name. |
| **Quick-view pills** | Expanded state only | Any number, in the admin's order. They take up to **two rows**; past that, **previous/next arrows** page through them ("1 of 2"). Paging browses — it doesn't change the open quick view. The page only jumps back to the open pill's page when the pills actually regroup (a resize), never because a shorter last page changed the header's height. |
| **Expand Details / Collapse Details** toggle | Always | The only thing that changes expanded/collapsed. |
| **Detail row** | Expanded state only | Content of the selected quick view. |
| **Clinical Info strip** — weight, height, BMI, BP, and counts for allergies, vitals, problems, current meds; biological sex | Configurable (on/off) | Shown in both collapsed and expanded states when on. |

### Interaction rules

- **Collapsed by default** unless the user's preference says otherwise (§8). The expanded header is ~410px, a lot of chart to spend before anything is read.
- **Nothing collapses the header automatically.** An earlier version folded it on scroll; that was removed because a header moving by itself while you read is worse than the height it saves.
- **Opening a different client** resets the header to the user's default collapsed/expanded state and to the first quick view.
- **If an admin removes the quick view a user is looking at**, the header falls back to the first remaining one rather than rendering an empty detail row.
- **Attributes box** (in the General quick view): the chart's *active* attributes plus a pencil icon *inside* the box, opening **Manage Attributes** (§2a).
- **Attribute indicator.** Whenever the box isn't on screen (collapsed, or another quick view), every active attribute's mark sits beside the status badge (on the pronouns line on phones) in the same container as the box: `system/warning/light`, radius-md, spacing/xs. **Never truncated**: a hidden "+2" could be the attribute a clinical decision depends on, so marks wrap instead. Hover or focus lists the names in a tooltip; click or tap opens Manage Attributes. States: hover and pressed draw a ring in the warning border tokens (the warning ramp has no hover fill); focus uses the standard focus outline.
- **Action buttons** are icon-only and each has an accessible name ("Add Note", "Call Client"…). The toolbar is the one exception to the app-wide icon-button style: bordered circles, because so many sit side by side.

---

### 2b. Narrow and phone layouts

**The header lays itself out for its own width, not the viewport's.** Beside an open left nav on a tablet it may get ~500px of a 1024px screen, and a viewport breakpoint would let the action row overflow onto the name. So:

- **Wide (header ≥ 860px), name and actions on one row:** the attribute marks sit after the status only while name + status + every mark fits on that line beside the action buttons. When they don't, the marks move to their own line **below DOB**, about where the expanded header keeps them. This is measured (a hidden one-line copy of the name line against the action buttons' own width), not a fixed breakpoint, because it depends on the name and how many attributes the client has. The action row is held at its full width, so nothing can overlap it; a long name wraps instead.
- **Narrow (header < 860px):** the identity stacks above the actions, and the actions wrap onto more lines instead of overlapping.
- **Phone layout (header < 540px, or a phone viewport):** everything below.

The same component, made denser so it doesn't take half the screen even when collapsed (collapsed: ~160px, down from ~400px):

- **Avatar:** size **M** (28px), the size used for avatars in notes and the top bar. Desktop and tablet use L (44px).
- **Client name:** still the display face, at 17/24 instead of 20/32. The demographic lines drop to 13/18.
- **Status pill:** moves onto the pronouns line, so a long name never pushes it onto a line of its own.
- **Chat With Chart:** a smaller button (12px label, 16px icon, 32px tall like the round buttons), pinned to the header's top-right corner and taken out of the action row. Its label shortens to **Chat** — the one place a label changes by breakpoint, because this pinned space can't grow. Its accessible name stays "Chat With Chart".
- **Attribute indicator:** 16px marks (from 20px) in a 28px-tall button, still above the 24px minimum target.
- **Round action buttons:** 32px (18px icons), down from 34px. Still well above the 24px minimum target size (WCAG 2.5.8), and they fit on one line.
- **Expand / collapse toggle:** sits on the DOB line and reads **Expand** / **Collapse**, so a collapsed header has no extra row for it. Its target is 24px tall; padding cancelled by a negative margin keeps the 18px line from growing. Its accessible name keeps "details".
- **Quick-view pills:** one row with the previous/next arrows on the same line. The "1 of N" count is hidden.
- **Clinical Info:** one line that scrolls sideways, instead of wrapping to four lines.

**Quick-view content never runs past its column, at any width:**

- **Values with no break points truncate.** An email address ends in an ellipsis inside its column, and the full address is the tooltip. A name or role in the Care Team box truncates the same way. Attribute marks are the exception above: they wrap, never truncate.
- **Care Team is never narrower than one member** (a 120px tile plus padding). Beside a wide table, the table gives up the width.
- **Narrow header:** record-table cells wrap and their side padding tightens from md to xs, so a seven-column table (Diagnoses) fits without scrolling.
- **Phone layout:** record tables scroll sideways on their own, so the quick view's title and actions stay put. Vitals drop to two columns, cards and score tiles take the full width, and when a title and its actions don't fit on one line the actions move to a second line.

The top bar follows the DS sizing spec:

- **Desktop (above 1184px):** the full bar.
- **Tablet (850–1184px):** Notifications, Calendar and Messages fold into a **More (…)** menu, which carries the notification badge.
- **Mobile (below 850px):** the agency name and wordmark hide too, and search becomes an icon that opens a full-width search sheet under the bar.

## 2c. Quick actions (the round buttons)

`src/48-quick-actions.jsx`. Every button opens a real interaction. All six are on by default; an admin can remove any per header.

| Button | What it opens |
| --- | --- |
| **Internal Notes** | The client's Internal Notes page (§2a). |
| **Add Note** (Fluent Document Add) | An inline, scrollable menu with no header or footer. **Pick Up Where You Left Off** first (drafts saved from the note editor, notes started from an alert, "Finish your note" tasks), then every note type A–Z. Which notes a user can write will come from agency service configuration later. Save Draft in the note editor now really keeps the draft. |
| **Call** | Confirm the number (mobile or home), then Call. The timer starts when the number is dialled. Mute, Camera (mobile numbers only; follows device permissions), Keypad, Add Caller, End. Ending offers "Add a Note About This Call". |
| **Send Text Message** | Plain text, **Saved Replies** (see below), a character and segment count, and a **phone preview** with the agency's header ("Msg from staff at …") and footer (Reply STOP). **Open Messages** (outward arrow, because it navigates) goes to the chart's Text Messages page; an unsent message is kept. |
| **Send Email** | From (filled, disabled). To: the client, plus care team and support contacts (a contact with no release of information can't be chosen) or any address. Subject, a rich-text editor (bold, italic, underline, lists, link), **Saved Replies**, signatures (the agency's is **locked**), attachments (PDF, Word, PNG, JPG, 10 MB each). |
| **Start Chat** | The secure client-portal thread (an add-on not every agency has): everything the client received, with history above and a composer below, attachments and emoji. Shares its messages with the Client Summary's Messages widget. |
| **Schedule Appointment** (the DS calendar-plus glyph) | Production's New Appointment form: staff, date, guest list (add more clients), start time with Now, duration, end time (follows), site, reason, meeting type, room (follows the site), transportation (**required for in-person**), client in room, comments, reminder, frequency. |
| **More Actions** | Future channels: AI Avatar Check-In, WhatsApp, Video Visit Link. Shown, and explained as unavailable. |

**Unavailable channels** are disabled (aria-disabled, still focusable). The tooltip is one plain sentence about the client, and, when there's a way to recover that the user is allowed to take, a link to do it. Unlike a normal tooltip it stays open as the pointer moves into it, and the link is the next Tab stop. It opens below the button so the top bar can't clip it.

| Case | Tooltip |
| --- | --- |
| Opted out of texts | "Jim has disabled texting as a communication channel." (no fix: it's the client's choice) |
| No mobile number | "Sam has no phone number with texting enabled. To add a text-enabled phone method, **Update Contact Info**." |
| No phone | "Marcus has no phone number on file. To add one, **Update Contact Info**." |
| No email | "… has no email address on file. To add one, **Update Contact Info**." |
| No portal | "Emily hasn't set up the client portal. You can **Send a Portal Invite**." (link not wired yet) |
| Do Not Call | "… has asked not to be called." |

Update Contact Info opens the client's Cover Sheet. Whether a user may edit contact info will come from their role (`CAN_EDIT_CONTACTS`, always true here).

**Saved Replies** (`SavedReplies`, reusable in any composer — notes, service plans and assessments next). A dropdown button. Choose a reply to put it in the message. **Save New Reply** at the top saves what's in the message now; it's disabled until there's text, and its tooltip says "To save a new reply, write your message first, then save it here." A new reply opens straight into naming. Each row has **Rename** (the name becomes an input; the check or Enter keeps it; clicking away or Escape drops the edit) and **Delete** (removed at once; the toast offers **Undo**). The client's first name is stored as `{first}`, so a reply reads right for every client. Replies are each user's own.

## 2d. Admin › User Interface Options › Communications

`src/49-communications.jsx`. How the agency appears when staff email, text and call clients. Same structure as Client Header: a **Communications** card on User Interface Options → a page listing the three areas → one edit page per area, each with Unsaved changes / Discard / Save Changes and the unsaved-changes guard.

- **Email:** the agency's **signatures**, edited in a rich-text editor (bold, italic, underline, placeholders such as staff name, role and credentials), one marked **Default**, with a live preview under a sample email. **Staff Can Edit Agency Signatures** (off by default: signatures appear locked in the staff composer) and **Staff Can Add Their Own Signatures** (on). "No Signature" is only offered when staff may edit.
- **Texting:** the agency's name in three lengths and its sign-off — **Official Name** `{agency}` (Horizon Wellness), **Short Name** `{short}` (Horizon), **Abbreviation** `{abbr}` (HW), **Sign-Off** `{closer}` (—Your Team at Horizon); the **header and footer** on every text; and **message templates** (Greeting, Welcome, Appointment Reminder, No-Show Follow-Up, Billing Question, Office Closure, Crisis Line Reply) with placeholders and a phone preview. Staff get the templates under **From Your Agency** in Saved Replies (insert only). **Staff Can Save Their Own Replies** turns personal replies on or off.
- **Phone Calls:** the **voice** for automated calls (Female / Male, with Play Sample), a **recorded greeting** that plays first (MP3, WAV or M4A, up to 5 MB) or a **spoken greeting** read in that voice, and **Notify Support Contacts for Minors** (for clients under 18, automated calls also go to support contacts with a release of information).

Saved in this browser (`localStorage`, `axiom-comms-config-v1`); recordings are kept in memory only. Template wording is example copy for review.

## 2a. Client attributes

Built to inform direction for attributes across Radicle EHRs, not just AxiomEHR.

- **A finite, admin-managed library.** Clinicians apply attributes from the agency's list; they can't type new ones, because free-text attributes can't be reported on. The dialog says so and points them to an administrator. The prototype ships 39 (`fixtures/reference-data/attribute_library.json`), grouped by category.
- **Every attribute has a mark**: a glyph from the DS or the Fluent attribute set (36 icons, `assets/fluent-attr-icons.js`, regenerated by `tools/fetch-attribute-icons.py`), or an **image an admin uploaded**. LGBTQ+ Identified shows the uploaded-image path (a pride flag; Fluent's flag is colour-only). The admin upload screen is next.
- **Effective dates.** Each attribute on a chart has a start date and an optional end date, inclusive. A future start is *Scheduled*; a past end is *Ended*. Only active attributes show in the header.
- **Audit trail.** Every assignment records who added it and when, and every later change: dates changed, ended, removed. Nothing is deleted: *Remove, Entered in Error* marks the entry removed and it stays, with its history, under "Ended and Removed".
- **Description.** Optional, written by the admin: when the attribute applies (e.g. "Diagnosed by a provider and on the problem list — not just reported by the client"). Clinicians see it as an **info icon with a tooltip** beside the name in Manage Attributes (list and cards). Clicking the icon never ticks the row.
- **High priority.** An admin setting for the few attributes that must not blend in (the prototype marks Suicidal Ideation, Homicidal Ideation, History of Violence, Overdose History, Elopement Risk and Known Medication Allergy). They show a **red flag**: after the name wherever there's a name, and on the corner of the mark in the collapsed header. They sort first, so they're never the ones that wrap away. Red is used for nothing else among attributes; keeping the list short is what keeps the flag meaningful.
- **Substance use is specific.** Alcohol, Opioid, Cannabis, Sedative, Stimulant and Polysubstance Use (each suggested from its ICD-10 F1x code), plus Tobacco Use and Overdose History. The old general entry is **inactive**, so charts that have it keep it and staff can't add it.
- **Safety additions:** Suicidal Ideation, Homicidal Ideation and Self-Harm, each suggested from the matching active problem.
- **Suggested from the chart.** An attribute is suggested when the client has an **active** diagnosis whose ICD-10 code starts with one of the attribute's prefixes, or an **active** problem it names. Suggestions are offered, never applied. Dee Carter shows Alcohol Use (F10.20), Unhoused and On Probation/Parole; Maria Gonzalez shows Homicidal Ideation (active problem). In the fixtures, safety, substance and diagnosis-based attributes are only on charts whose own problems or codes support them, language attributes follow the primary language, and Known Medication Allergy follows the allergy list.
- **Manage Attributes dialog** (`AttributesOverlay`, lg): client name in the header like every other dialog.
  - *Add Attributes* (left): search by name, *Suggested From the Chart*, then *All Attributes* **alphabetically**, with checkboxes. Categories organise the list for administrators and aren't shown here.
  - *On This Chart* (right): each attribute is a **card** with its dates, who added it, its notes, Edit Dates, Add Internal Note and History.
  - **Taking one off is deliberate.** Only an attribute added in this session and not yet saved has a ×, which drops it. A saved one has an explicit **Remove** (pending, with Undo, until Save Changes; it stays in the audit trail). If the library entry's `removal` is `end-date`, set by an admin, the card has no Remove and says the agency requires an end date; Edit Dates is the way off. The prototype sets that for the legal attributes (court order, probation, conservatorship, guardian consent, no-contact order).
  - **Internal notes from an attribute.** Add Internal Note opens the standard note fields (Importance, Topic, Note, Display in Client Header, Notify Care Team) inside the card, with the topic preselected from the library entry's `note_topic`. The note posts with Save Changes and is linked to the attribute: it shows on the card, as an entry in the attribute's history, and in the Client Notes thread (header and Client Summary widget) tagged with the attribute. Notify Care Team works exactly as for any note: it reaches colleagues' notification bells with a read receipt.
  - Start date defaults to today; end date is optional. No Today/7/30 shortcuts on these fields.
  - The footer shows the same amber **unsaved changes** badge as the Discharge Plan. Nothing saves until **Save Changes**; changes are attributed to the signed-in user. On phones the columns stack with *On This Chart* first.

## 2b. Admin › User Interface Options › Client Attributes

`/user-interface-options/client-attributes` (`src/46-attributes-admin.jsx`), reached from a new **Client Attributes** card on the User Interface Options index.

- **What an attribute is, for now:** an icon and a name in the client header, a reminder of what to consider in clinical and administrative decisions. It does nothing on its own. A later iteration could apply or end attributes automatically from other workflows; nothing here depends on that.
- **The agency's list** is a table: attribute, category, a check for **Custom** (made by the agency) and for **End Date on Removal**, how many charts have it now, status, Edit. Checks instead of repeated words, to keep text on screen down. Filter by Active / Inactive / All and search by name or category.
- **Add From Library:** Radicle's standard library (`attribute_catalog.json`, 70 entries), grouped by category, with default names and icons. Entries already in the list show as such. The library now covers nationality flags (images, since flags are colour), immigration, transient stays, special learning needs, low literacy, nonverbal, amputee, fall risk, seizures, severe mental distress, grief, trauma-informed approach, common phobias (needles, dogs, enclosed spaces, heights), domestic violence, no phone or internet, dietary needs and more, plus French Speaking (Canadian flag). The agency list also carries eight **custom uploaded images** for the school-based case: fictional schools and mascots (Lincoln Elementary, Westview Middle Wildcats, Eastlake High Lightning, Northside Stars Academy), IEP in Place, 504 Plan, and grade levels.
- **New Attribute / Edit** (no subtitle; dialog subtitles are for client-specific dialogs): name (unique in the agency), category, an icon from the 63-glyph set or a standard image (flags) **or an uploaded image**, a live preview in the header's attribute box, **Require End Date on Removal**, the default note topic, read-only suggestion rules, and Active/Inactive.
- **Uploads:** PNG, JPG or SVG only, up to 100 KB; anything else is refused with a reason. Shown at 20 × 20. SVGs are only rendered through `<img>`, which doesn't run scripts.
- **Inactive:** staff can't select it any more. No historical data is removed: charts that have it keep it (the dialog says how many), with its history, and its card in Manage Attributes says the agency no longer offers it.
- **Persistence:** the agency list is admin configuration, so like the other UI options it persists in this browser (`localStorage`, key `axiom-attr-config-v2`). Chart edits are still session-only. Clear that key to return to the prototype's defaults.

## 3. Quick-view catalogue

Every quick view except General and Incidents is a **record view**, and they all follow one pattern:

- **What's on file:** a short table of the records, each with its status, when it started (and ended), and **who entered it and when** (an *Entered* column: date over name; "You" for the signed-in user). Scored instruments show the latest score, band and next due.
- **Link out:** **View all ↗** opens the full module page; each record's name links there too. Cover Sheet views link to their section of the Cover Sheet.
- **Quick entry:** **+ Add …** opens a dialog sized to the form; the new record appears in the header *and* on the module page straight away (one shared store). Long or multi-step forms don't get a dialog: notes open the note itself, and PCL-5 and AIMS start on the full page by default.
- **Never from the header:** changing a diagnosis's or problem's status, enrolling or discharging, assigning a payor. Those are clinical or billing decisions made on their own pages.

Option kinds: **bool** (checkbox), **choice** (one of a list), **fields** (any number of a list). Two options recur:

- **Rows to list** (choice: 5 / 10 / All, default 5). Shorter lists end with "Showing 5 of 12. View all 12".
- **Where Add goes is not configurable.** Every record view's add button opens a dialog in the header. This is a product decision made for client safety and consistent UX, not an agency setting. The exceptions are fixed by product: PCL-5 and AIMS (too long or too clinical for a dialog) and notes open their full page, and the button gains ↗.

| Quick view | Shows | Options (default) |
| --- | --- | --- |
| **General** | Identifiers, funding, housing, attributes, care team | *Always shown (locked):* first & last name, preferred name, DOB, age · *Identifiers to display* (fields): Axiom ID, CIN, Shared Service ID, MRN, Funding, Residence, Housing Type, Primary Language (first 6 on except MRN, Primary Language) · Show client attributes (on) · Show care team (on) |
| **Enrollment** | Episodes: program, site, admitted, discharged, status, entered · Payor: payor, policy type and number, coverage dates, authorization, entered, with a **Payor Assignment ↗** link. No add: enrollment and payors are intake and billing workflows. | Include closed enrollments (off) · Show payor and authorisation (on) |
| **Allergies** | Allergen, category, reaction, severity, status, entered · **+ Add Allergy** | Active allergies only (on) · Rows to list (5) |
| **Medications** | Current / Expired / Discontinued / All filters; schedule badge on controlled substances; refills left; pharmacy · bulk **Refill** and **Discontinue** · **+ Add Medication** (§3a) | Opens on (Current) · Show pharmacy (on) |
| **Service Plans** | Active plans with status, last edit, and goal progress against the plan's own start and review dates (dates on hover) · View Plan opens the full plan in place (§3b) | Opens on (Active / All) |
| **Vitals** | Latest BP, pulse, temp, resp, O₂, weight, BMI, pain + earlier readings with who recorded them · **+ Record Vitals** | Readings to list: 3/5 (3) |
| **Immunizations** | Vaccine, dose, date, status (administered / historical / declined), lot, given by · **+ Add Immunization** | Include declined (on) · Rows to list (5) |
| **Injections** | Per injectable: dose, interval, site, last given and by whom, next due (overdue flagged) · **+ Record Injection** | Doses to list: 3/5 (3) |
| **PHQ-9 · PCL-5 · PC-PTSD-5 · ACE · AUDIT · AIMS · SDOH** | Latest **score / max**, result band, date and who gave it, **next due** (from the instrument's cadence; none where it's "as clinically indicated"); AIMS also by region (facial & oral, extremities, trunk), as production's history table does. Earlier administrations below with who gave them. Selecting any opens the captured answers. **+ New** opens the instrument. | Earlier administrations to list: 2/4 (2) · (PCL-5 and AIMS: **+ New** always opens the full page) |
| **Contact Info** | From the Cover Sheet: cell (text enabled / opted out), home, Do Not Call, preferred contact; email, client portal, preferred language; address, county, verified or not, Unhoused, Do Not Mail. "Updated {date} by {name}". **Cover Sheet ↗**. No add: it's one record, edited on the Cover Sheet. | Show mailing address (on) · Show preferred contact method and language (on) |
| **Appointments** | Upcoming / Past filters: date, time and length, reason, staff member, site and room, meeting type, status (no-show flagged). "Next {date} with {name}" · **+ Schedule Appointment** (the header's scheduling form) | Opens on (Upcoming) · Appointments to list: 3/5/10 (5) · Include no-shows and cancellations (on) |
| **Clinical Notes** | Your unfinished notes first (drafts, notes started from an alert), then recent documentation: note, type, date, author, status · **Add Note** is the header's Add Note menu, which opens the note · **View all in Documents ↗** opens Documents filtered to this client | Notes to list: 3/5/10 (5) · Surface drafts and unsigned first (on) |
| **Diagnoses** | Active / All filters: ICD-10 — description (SNOMED optional), behavioral, precedence, condition (acute / chronic), status, start and end, entered · **+ Add Diagnosis** (§3c) | Opens on (Active — includes In Remission and Provisional) · Show ICD-10 codes (on) · Show SNOMED codes (off) · Rows to list (5) |
| **Problems** | Active / All filters: problem, category, status, start and end, program, entered · **+ Add Problem** (§3c) | Opens on (Active) · Show category (on) · Rows to list (5) |
| **Support Contacts** | From the Cover Sheet's Contact History: name, preferred contact, contact type (Emergency Contact, Guardian…), relationship, phone, release (on file / none), entered · care team alongside · **+ Add Contact** (§3d) | Show relationship (on) · Only contacts with a release on file (off) · Show care team (on) |
| **Assessments** | Every instrument on the chart: latest score and band, given (date, by), next due. Overdue first, then soonest due. Includes instruments the agency tracks by due date only, so it agrees with the Client Summary's Needs Attention. Each links to its page. | Show scores and interpretation (on) · Include instruments tracked by due date only (on) · Rows to list (5) |
| **Incidents** | Reportable events | Look-back window: 30 days / 90 days / 12 months (90 days) |
| **Demographics** | From the Cover Sheet: legal and preferred name; DOB and age; primary language and interpreter; gender at birth and pronouns; race, ethnicity and tribal affiliation. "Updated {date} by {name}". **Cover Sheet ↗**. No add. | Show race and ethnicity (on) · Show language and interpreter need (on) · **Show gender identity and sexual orientation (off)**: the header is on screen whenever the chart is, often where others can see it · Show marital, veteran and employment status (off) · Custom fields (none by default) |

The old combined **Medical** view is replaced by Allergies, Medications and Vitals; saved headers that used it are migrated to those three.

Dialogs are sized to the form (sm 480 / md 720 / lg 1040). On a narrow header, a record table scrolls sideways on its own; the title, filters and actions stay put.

### 3a. Medications quick view

- **Bulk actions:** select rows, then **Refill** or **Discontinue**. Ineligible items are listed separately with the reason (Schedule II can't be refilled; discontinued items need a new prescription).
- **Refill overlay:** pharmacy per medication; refilling an expired medication renews it. Controlled substances are sent as EPCS and need a PDMP attestation; they show "Pending signature" until signed.
- **Pharmacy routing (hinted, to refine):** prescriptions often split across pharmacies, so each medication picks its own, with a "Send all to" shortcut. Each pharmacy option shows type, location and hours, the client's preferred pharmacy (the one they fill at most), a coverage/copay result, and whether it is EPCS-enabled. Pharmacies that can't take a prescription are disabled with the reason (not EPCS-enabled for a controlled substance; mail order can't fill Schedule II). If a controlled medication's last pharmacy can't receive it, the refill moves to one that can and says so. A pharmacy can flag limited supply. In production the directory, coverage and EPCS capability come from **Surescripts** (pharmacy directory + real-time prescription benefit); the prototype mocks them.
- **Discontinue overlay:** reason (required), effective date, comment. Items move to Discontinued with the reason shown.
- **Add Medication overlay** (field set from production's form): medication search (name, strength, class, controlled level), provider, sending site, provider's DEA number, form–strength, number, interval, as needed / with food, pharmacy, target symptom, duration, quantity, refills, directions (auto-composed, 1,000 characters), notes to pharmacist, substitutions, sensitivity classification, Dx codes, CPOE, Spanish directions, manual print.
- **Safeguards demonstrated:** controlled schedule shown everywhere; C-II — no refills, 30-day maximum; C-III–V — up to 5 refills; DEA number required for controlled; allergy cross-check that must be acknowledged; 42 CFR Part 2 sensitivity defaulted for substance-use medications. Not a complete prescribing model.

### 3b. Service Plans quick view

**The golden thread:** documentation should trace back to the client's plan, so active plans sit one click from any note being written. Every plan the agency uses shows here. Where a plan template came from (Axiom or agency-built) isn't shown; users don't need it.

- **Card per plan**, wider than other quick-view cards:
  - **Header:** the plan name as plain text, not a link, so it doesn't suggest leaving the page, with the client header's own status badge (Active in green) top-right of the title.
  - **One meta line:** "Last edited {date} by {name} · N objectives, M met".
  - **Goal-progress bar:** the fill is average objective progress, and a thin marker shows *today* within the plan period. The **start / today / review dates appear only on hover or keyboard focus** of the bar. The verdict reads *On track* unless goal progress trails the elapsed plan time by more than 10 points, in which case it reads *Behind schedule* (warning tone). Completed plans read *Completed*.
  - **View Plan** sits to the right of the summary when the card has room, and below it when not.
- **Filters and links:** Active / All. **View all** goes to the Service Plan module. There's no "+ Add": a plan is a long, signed, multi-step form, so it's started from the module.
- **View Plan dialog (large):** the plan as real, selectable text. No "read-only" label: the dialog simply has no fields to edit. It follows production's three steps:
  - **Facts and progress:** status badge, objectives (N · M met), plan → review dates, last edited, and the progress bar with its dates.
  - **Service Plan:** individuals at the meeting, family / natural supports, recommended services, transition plan, SMI determination.
  - **Goals and Objectives:** per goal, the identified need, domain of wellness, specific objective, and baseline / current / target measures, with an interventions table. Each goal has a **copy** button, for pasting a goal into a note.
  - **Agreements:** agreement, copy offered in preferred language, and the signatures table.
  - **Footer:** Close and **Edit Service Plan**, which leaves the page for the module. There's no copy-the-whole-plan action; nobody needs it.

### 3c. Add Diagnosis and Add Problem

- **Fields** (from production's input forms): code search (ICD-10, name or SNOMED; problems by name or category), type, status, condition, precedence (diagnoses), start date (today), end date, program, sensitivity classification, comments.
- **Defaults:** a substance-use code (F10–F19) defaults the sensitivity to 42 CFR Part 2, as medications do. Precedence defaults to Secondary when the chart already has an active primary, and says so if you pick Primary anyway.
- **Duplicates:** choosing one that's already active on the chart says so ("…is already active on this chart (since {date}). To change it, open it on the full page.") and disables Add.

### 3d. Cover Sheet

Demographics, Contact Info and Support Contacts live on the Cover Sheet in production, so their quick views read the same data as the prototype's **Cover Sheet** page and link to their section (the page scrolls to it). The page shows production's sections (Client, Personal Information, Gender, Race and Ethnicity, Identifiers, Attributes, Address, Phone) read-only, and **Contact History** with **Add Contact**. Add Contact asks for contact type, relationship, name, phone, email, preferred contact (its phone or email is then required) and language, plus an emergency-contact flag. It says plainly that adding a contact doesn't let staff share the client's information: that needs a signed release.

### Condensing on scroll (tablet and desktop, 2026-12-18)

When the page is scrolled down more than 80px, the header takes the phone header's sizes, so the person working below it gets more room. Nothing is hidden, and expanded stays expanded. Back at the top of the page (under 12px), it grows back to the breakpoint's own sizes.

- **What changes:**
  - Avatar M (28px).
  - Name 17/24; pronouns and DOB 13/18, on one line.
  - Attribute marks 16px.
  - 32px round buttons and a 32px Chat With Chart with the full label.
  - Expand Details beside the action row when collapsed. It wraps below if the row is full, for example a long name with many attributes at 1024px.
  - Padding 8px.
- **What doesn't change:**
  - The breakpoint's arrangement: narrow stays stacked, wide stays side by side.
  - The Clinical Info strip: it keeps wrapping rather than scrolling sideways, so no item leaves view.
  - The breadcrumbs.
  - The phone layout, which is already this size.
- **Motion:** each piece glides from where it was to where it lands (a FLIP animation, 560ms on `--ease`). The header's height eases with it, so the page below follows instead of jumping. `prefers-reduced-motion` switches instantly.
- **Heights (collapsed):**

  | Viewport | At the top | Condensed |
  | --- | --- | --- |
  | 1440×900 | 160 | 120 |
  | 1024×768 | 176 | 136 |
  | 840×549 | 204 | 180 |
  | 768×1024 | 204 | 180 |

  The narrow gain is smaller because the identity and actions are already stacked there.
- **Guards:**
  - A page that can't scroll at least 240px never condenses, so shrinking can never pull the page back to the top.
  - Scroll anchoring is off on chart pages for the same reason.

### 2a. Internal Notes

> **2026-12-15: Internal Notes is now a page, not an overlay (AX2-10730).** Agencies use notes in very different ways. Some log every contact or use them as an audit trail, so a client can collect dozens of notes a week, and an overlay was too cramped for finding, reading and filtering them. The header button (renamed from **Client Notes**), the Client Summary panel's **View All** / **Add Internal Note**, notification rows, global search and **Clients › Client Management › Internal Notes** in the left nav all open the client's page at `/chart/:id/internal-notes`. With no client in context, `/module/internal-notes` shows the client picker.
>
> **The page** follows AX2-10730. It has two collapsible sections:
> - **Internal Notes History** is a table with these columns: checkbox, Topic, Notes, Importance, Deleted, Create Info, Update Info, Action.
>   - **Sorting:** newest first by default. On first click, dates and Importance sort descending and text sorts ascending; the second click reverses; the third returns to the default. Importance sorts by rank.
>   - **Paging:** 5 to 100 rows per page, default 10. The footer reads "Showing x to y of n rows" and adds "(filtered from N)" when a filter is on.
>   - **Search and filters:** search, All Importance, All Topics and Show Deleted Notes (off by default). Clear Filters appears when a filter is set.
>   - **Bulk delete:** with 2 or more rows checked, a bulk Delete button replaces the search and filters. Deleted rows can't be checked.
>   - **Action column:** each row has a full-cell **Select ▾** menu with Edit and Delete.
> - **Internal Notes Input** has Importance, Topic and Notes, all required, with Save / Reset. Edit loads the note into the form and the buttons become Update / Cancel.
>
> **Unread dot:** a note that counts toward the header badge shows the thread's red dot in the gap before its Topic ("Unread:" for screen readers), so the note behind the badge can be found.
>
> Delete is soft: the UI always says "deleted", and **Show Deleted Notes** brings deleted notes back into the list. The system topic **Other** is always last.
>
> Out of scope, as in the ticket:
> - Critical / read state (AX2-10744): the page has no Mark as Read, so read receipts are still handled from the Client Summary thread;
> - Export / Print;
> - author-only edit.
>
> Notes posted from the page don't notify the care team, because the ticket's input has no Notify Care Team field. The attribute card's note composer still has it.
>
> The thread description below is kept for the Client Summary panel, which still shows it.

Notes care-team staff leave each other about a client. Always shown in the header regardless of configuration; the admin page lists it as a locked, pre-checked item. The overlay title carries a small **(Internal)** label; there is no subtitle. The thread reads as a conversation: oldest at the top, day dividers, each note with its author's avatar, name and role; the signed-in user's own notes sit on the right. Unread notes are marked the way a phone's message list does it: a red dot (the header badge's colour) in a left-hand gutter beside the avatar. The gutter is on every row, empty once read, so avatars stay aligned and the dot is the only difference. **Mark as Read** (tertiary button) sits in a fixed right-hand column, aligned with the note, so it is in the same place on every row; read notes offer **Mark as Unread** there on hover/focus. **Mark All as Read** is in the footer. A composer under the thread collects **the same fields production does**, so the backend doesn't change:

- **Importance** (required): Low, Medium, High, Critical, in that order. Defaults to **Low**.
- **Topic** (required): pick one from the agency's topic table. The prototype uses a generic, de-duplicated list. Production's table has duplicates, and its source is still to be confirmed.
- **Note** (required): free text. ⌘/Ctrl+Enter posts.
- **Display in Client Header:** checked and disabled. Every note shows in the header; the box is kept for now to account for production's "Show in Patient Header" field, and should be removed later.
- **Notify Care Team:** unchecked by default. When checked, the note goes to the notification center of everyone on the client's care team and counts there until each person marks it read (a read receipt). When unchecked, the note just lives on the client's chart. An info tooltip explains the cost, so it isn't overused.

Each bubble shows the **topic** in bold, a **priority** tag (High and Critical in the warning tone) and, when it was sent to the team, a **Care team notified** tag. These replace the old free-text subject and *Important* flag.

- **Deleting:** authors can delete their own notes only (trash icon beside the bubble on hover/focus, then an inline confirm). The note is replaced by a small **Message deleted** placeholder in the disabled colours, so the conversation around it still makes sense.
- **Client Summary widget:** an **Internal Notes** panel showing the thread only, a summary like the page's other widgets. It has no open composer, no count, and no Mark All as Read: the thread scrolls, so "all" could include notes nobody has looked at. Its header has **View All** (opens the Internal Notes page at its top, like every other way in) and **Add Internal Note** (the one intentional exception: it lands on the Input section, just below the pinned header, with focus in Importance). *Before 2026-12-15, Add Internal Note opened a dialog, and the header button opened the thread as an overlay with an inline composer.*
- **Read receipts only for notes sent to the team.** The unread dot, Mark as Read / Unread and the header badge apply only to notes posted with **Notify Care Team**, the same notes the bell counts. A plain note lives on the chart without asking anyone to mark it read, which gives staff room to protect each other's time and lets agencies set it as internal policy.

**Colour restraint in the detail row:** tags are neutral grey. Only things that need chasing take a warning tone — an overdue instrument, a no-show, a high-severity allergy, a support contact with no release.

**Custom fields** (e.g. a school program's "Grade Level", an agency-specific ID) are **provisioned elsewhere in Admin**, not typed in on this page. Where they exist, the options editor lists them under a separate "Custom fields" heading (with "Standard fields" above) and the admin chooses whether each shows on this header.

---

## 4. Header data model

```
header {
  id, name, description,
  status:            'active' | 'inactive',
  roles:             [staff role names],       // exclusive, see §5
  showClinicalStrip: boolean,
  showActions:       boolean,
  actions:           [action keys],            // subset of §4a, catalogue order
  quickViews:        [{ key, options }],       // 1 or more, admin's order
}
agency { headers: [header], defaultHeaderId }
user   { headerPreference: 'auto' | headerId, collapsedByDefault: boolean }
```

### 4a. Quick contact actions catalogue

Add Note · Call Client · Send Text Message · Send Email · Start Chat · Schedule Appointment. Rendered in this fixed order; the admin picks which appear (no reordering). More Actions and Chat With Chart are not in the catalogue — fixed chrome whenever the toolbar is on.

---

## 5. Resolution rules (which header a user actually sees)

1. If the user picked a specific header in Preferences **and it still exists and is active** → that header.
2. Otherwise → the **active** header their role is assigned to.
3. Otherwise → the agency **default** header.

Supporting rules:
- **A role belongs to exactly one header.** Assigning a role to a header removes it from whichever header held it, visibly (the role picker shows where each unselected role currently lives).
- **An inactive header's role assignments don't count** — those staff fall back to the default, as if unassigned. This lets an admin build, assign and preview a header before releasing it.
- **The default header can't be deactivated or deleted.** Pick another default first.
- **Unassigned roles use the default**, and the list page says so (§7).
- A header deleted, or switched to inactive, after a user chose it silently falls back per rule 2–3.

---

## 6. Admin › User Interface Options (index page)

- New link **User Interface Options** in the Admin section of the left navigation.
- Breadcrumb: Admin › User Interface Options.
- Four cards, each with a small stylised preview (drawn with DS tokens, not screenshots), title, description, a meta line, and **Configure**:
  - **Client Header** — in scope. Meta: "3 headers · 14 of 15 roles assigned".
  - **Agency Logo**, **Default Site Colour**, **Tab Sets** — shown with "Not in this prototype"; Configure disabled.

---

## 7. Client header list page

Route: Admin › User Interface Options › Client Header.

- Title, one-line description, **New Header** primary button.
- **Info banner** when any role is unassigned: "N role(s) not assigned to a header and will use *Default*: …".
- **Saved Headers** table:

| Column | Content |
| --- | --- |
| Header | Name (text link to edit) + **Default** badge where applicable; description beneath |
| Roles | First three role names, then "+N more"; "No roles assigned" if empty |
| Status | Active / Inactive badge |
| Users, last 30 days | Count of staff who used the header. **Prototype placeholder** — derived, not real usage data. Inactive = 0. |
| (action) | **Edit** |

---

## 8. Client header edit / create page

Route: …/Client Header/`{header}` or …/Client Header/New. Breadcrumb ends with the header's name, or "New Header".

**Page actions (top right):** Unsaved changes badge (when dirty) · **Preview** · **Discard** (existing — reverts in place) or **Cancel** (new — returns to list) · **Save Changes** or **Create Header** (disabled until something changes on an existing header).

**One continuous section, not collapsible panels** — everything describes the same header and saves together. Subsections separated by dividers:

1. **Name and Assignment**
   - Header name, "What it is for" (description).
   - **Active** toggle (toggle left of label). Disabled on the default header, with the reason stated.
   - **Applies to roles** — searchable **multi-select checkbox dropdown** (built to stay usable with hundreds of roles). Trigger reads "9 of 15 selected". Unselected roles show which header currently owns them.
   - **Set as Default** and **Delete Header** (existing headers only; both take effect immediately with a toast; both disabled on the default header; delete disabled if it's the only header).
2. **What the Header Shows** — toggles for **Medical information strip** and **Actions toolbar**, each with a one-line explanation.
3. **Quick Contact Actions** — multi-select checkbox dropdown over §4a. When the toolbar is off, replaced by a warning: "The actions toolbar is off above, so nothing here shows on the header."
4. **Quick Views (N of 6)**
   - Ordered list. Each row: six-dot drag grip · position number · icon · name · one-line summary of its current options · move up / move down buttons · **Options** · remove.
   - Drag-and-drop *and* up/down buttons — the buttons are the keyboard-accessible path, not a fallback.
   - **Options** expands the row in place with that quick view's controls (§3). General shows the locked "Always shown" fields as disabled, pre-checked checkboxes.
   - Can't remove the last quick view.
   - **Add a quick view** — cards for every catalogue entry not already used. No limit; the header pages past two rows of pills.

**Dropdowns overlay page content**; they are never clipped by the section they sit in.

**Save** strips any newly claimed roles from other headers, writes the header, shows a toast (name · role count · active/inactive), and returns to the list. **Unsaved changes** on this page trigger the same "Unsaved Changes — Leave Without Saving" intercept as clinical notes when the admin navigates away by any other means.

A header URL that no longer exists shows **Header not found** with a way back to the list.

---

## 9. Preview

- **Preview** button on the edit page opens an overlay (not a panel permanently on the page).
- Renders the **real header component** with the draft applied, **including unsaved changes**, forced expanded so the quick views are visible.
- Uses a **fixed, obviously fictional client** so no admin wonders if they're looking at a real chart: Michael "Mickey" Mouse, DOB 11/18/1928 (97), Axiom ID 12345, care team Donald Duck and Minnie Mouse, height 2′3″, attributes Infectious Laugh / Can-Do Attitude / Fear of Lonesome Ghosts. No client switcher.
- Closes with ✕, scrim click or Escape. Works on inactive headers — previewing before release is the point.

---

## 10. User preferences

In the **Preferences** flyout (account menu), alongside Dark mode and Theme:

- **Client Header** dropdown: "Use my role's header (*Name*)" plus every **active** header by name. Inactive headers are not offered.
- **Collapsed by Default** checkbox — checked by default. Help text: opens every chart with the header collapsed; can still be expanded on any chart.
- The whole flyout is a **draft**: nothing changes until **Save Preferences** (disabled until something differs). **Cancel**, ✕, scrim and Escape all discard. Reopening always shows current settings.
- Close icon pinned top right; body scrolls independently of the header and footer.
- Users can't create or edit headers here — no link into Admin.

---

## 11. Mapping to the planned stories

| # | Story | Sections |
| --- | --- | --- |
| 1 | **Build the client header configuration page** (list + edit/create) | §4, §5, §7, §8 |
| 2 | **User Interface Options admin page** | §6 |
| 3 | **Build the client header component** | §2, §3, §4a |
| 4 | **Allow users to set their client header** | §5 (rule 1), §10 |
| 5 | **Preview the client header while building** | §9 |
| 6 | **Axiom default client headers** (so customers don't start from scratch) | Seeds below |
| 7 | **Remove the client from global navigation** | §11a |
| 8 | **Display the new header on all client-specific pages** | §2, §11b |

### Seed headers (story 6)

| Header | Roles | Strip | Actions | Quick views (in order) |
| --- | --- | --- | --- | --- |
| **Default Adult** *(agency default)* — general clinical header for adult behavioural health | Social Worker, Clinical Provider / Therapist, Case Manager, Peer Support Specialist, Housing Supervisor, Program Director, Clinical Director, Executive Director, QA / Compliance Specialist | On | Note, Call, Text, Email, Chat | General · Enrollment · Allergies · Medications · Vitals · Contact Info · Appointments · Clinical Notes · PHQ-9 |
| **Default Child** — children's services; vitals rarely why the chart is open | Intake Coordinator, Front Desk / Administrative Assistant | **Off** | Note, Call, Text, Email, Chat | General (Axiom ID, CIN, MRN, Primary Language) · Demographics · Contact Info · Support Contacts · Appointments (3) · Enrollment |
| **Prescriber** — clinical picture first | Primary Care Provider, Psychiatric Provider, Nurse | On | Note, Call, Text, Email, Chat, **Schedule Appointment** | Medications · Allergies · Vitals · Diagnoses · Problems · Injections · PHQ-9 · PCL-5 · AIMS · AUDIT · Assessments · General (no care team) · Appointments (3) — deliberately long, to show paging |

All seeds start **Active**. Role names come from the shared role fixture; a real customer's role list will differ, so seeding needs a mapping step (§12).

### 11a. Removing the client from global navigation (story 7)

Today the application is permanently tethered to a client: you land in someone's chart, and global navigation carries the client with you. The prototype's model:

- **Client context starts empty.** Home, Reports, Billing, Admin carry no client.
- A client enters context only when the user deliberately opens a chart (caseload list, search result, client link).
- **No client chip or banner in the top bar.** The client header on the chart is the single place identity is shown.
- **Leaving a chart for a non-client page clears the client** — silently if nothing is unsaved, via the unsaved-changes intercept if something is. There is no "keep this client" option.
- **Client-specific modules opened with no client in context** (e.g. Vitals from the left nav) show a caseload picker — "Select a Client to Open Vitals", scoped to the user's direct and indirect caseload — instead of adopting a client.
- Global search finds clients and pages; the client currently in context is marked "In context".
- Switching between clients always goes through the switch intercept naming both clients (see `INTERCEPT-INTERACTION-SPEC.md`).

### 11b. Where the header appears (story 8)

- **Every client-specific route** (the chart and each of its modules/tabs): breadcrumb `Clients › {client name} › {current tab}`, then the header, full width, pinned under the top bar.
- **Never on non-client pages.** If the URL leaves the chart, the header goes with it.
- The chart's own tabs sit below the header; switching chart tab doesn't reset the header, switching client does.

---

## 12. Open questions

1. **Permissions.** The prototype assumes the admin can see and configure everything. Which security role may manage headers, and should some quick views (e.g. Diagnoses, Medical) respect the viewer's clinical access?
2. **Usage metric.** "Users, last 30 days" is a placeholder. Define the event (chart opened with this header? distinct users?) and its source.
3. **Seeding onto a real role list.** Seeds reference fixture role names. How do default headers map to each customer's own roles — by role category, a setup step, or unassigned until an admin assigns them?
4. **Custom fields.** Where exactly are they provisioned, which quick views accept them, and is that a support-ticket process?
5. **Schedule Appointment icon.** No DS glyph exists for it in the round-button family; the prototype borrows a generic calendar icon.
6. **Audit.** Should header changes, activation and role reassignment be audit-logged?
7. **Role conflicts.** Staff with multiple roles — which header wins?
8. **Tooltip spec.** Built from DS tokens; the DS tooltip frame wasn't reachable. Confirm colours, radius and arrow against the DS.
9. **Assessment wording.** The prototype abbreviates item text. Production needs each instrument's validated wording and licensing.
10. **Prescribing.** EPCS, PDMP and DEA handling are demonstrated, not specified — needs its own design and compliance review.
12. **Surescripts.** Which Surescripts services feed the pharmacy picker (directory, real-time benefit, medication history), what happens when a check is slow or fails, and how 'preferred pharmacy' is actually sourced.
11. **Client Notes in notifications.** How notes surface in the notifications center, and who can write them.
