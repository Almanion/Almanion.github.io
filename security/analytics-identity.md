# Analytics identity model

## Metrics shown in the administration panel

- **Registered accounts**: distinct authenticated Firebase UIDs in
  `accountDirectory`. Opening the site in another browser, Telegram, or an
  incognito window does not increase this number when the visitor signs in to
  the same account.
- **Accounts today**: distinct authenticated Firebase UIDs that produced a
  daily record today.
- **Anonymous browsers today**: distinct Firebase Anonymous Auth UIDs. This is
  deliberately labelled as browser contexts, not people.
- **Online now**: authenticated or anonymous Firebase UIDs with a heartbeat in
  the last 90 seconds, using Firebase's server clock. Tabs sharing one UID count
  once. Heartbeats repeat every 30 seconds and immediately on visibility or
  connection recovery. This is an activity measure, not a unique-human count.
  Closing one tab never deletes another tab's shared presence. Old records stay
  in the database but expire from the count without requiring a manual reset.

Legacy `v_*` records remain available for historical inspection, but are not
mixed into the account totals.

## Owner reports and the data they use

The owner UID is checked by the admin controller and by the database rules.
The owner's five reports and CSV are available in `admin.html#analytics`.
Only the owner UID can read reports, visitor lists, online presence, session
records, daily totals, performance samples and action counters. Assigning
siteAdmin does not grant these rights. Changing accounts drops in-memory
results and invalidates outstanding reads. The CSV contains aggregates and
public headings only. RU/EN is a local preference; it reuses loaded data and
does not contact an external service or send statistics for translation.

- `dailyStats` records presence within a calendar day. `analyticsSessions`
  stores one keyed opening per visible page and signed-in or anonymous
  context. These existing records and `webVitals` are still keyed by UID.
  The collector uses a coarse device type and a source category. It excludes
  URL queries, fragments, local folders, dynamic titles and full user agents.
  The only self-readable visitor field is `visitors/<uid>/firstVisit`, used
  for initialisation. Page views are updated via atomic server increments.
- `usageCounters/d<day>/<page>/<metric>` contains daily sums. The day is
  `floor((serverTimeMs + 10800000) / 86400000)`, in Moscow time. Scope keys
  refer to public pages. The names encode a known action, a public topic ID,
  a home area and destination, or a search scope, format and outcome.
  There are no account keys, per-event timestamps, query strings, answers,
  grades, saved contents, private notes, copied text, filenames or error
  messages in this tree. Counts for a small audience can still be revealing.
  Only the owner can read these counters or clear the tree.
- A bounded in-memory histogram covers early actions during deferred sign-in.
  Public pages send atomic increments in short batches and flush on hide.
  Firebase validates the day (with five minutes of rollover grace), page,
  key and positive integer increase. Clients cannot decrement or reset totals.
  The counts are approximate. Events can be lost before startup or on network
  failure, and a modified client could contribute extra counts. These numbers
  should not be used to grade students or make access decisions.
- `admin-topics.json` is generated from public headings by the site build.
  It carries no visitor data. The report uses current titles, so removed
  topics can lack a name. The collector does not send headings.

### Reading the numbers

Periods span 1–31 Moscow calendar days. Comparison uses the immediately
preceding period of equal length. Today is explicitly partial. Previous
client versions used different day boundaries and included hidden time.
Historical rows are left intact. New counters cannot be reconstructed
retroactively. A dash denotes no observation. A zero is a measured absence.
Activity deltas are withheld when coverage is incomplete.

An estimated visit groups openings for the same context until at least
30 minutes after its last estimated active end. The visit belongs to its
first day within the selected period. The overview's return rate divides
accounts active on at least two of the last seven days by accounts active
in those seven days. The report also shows the account overlap between
the selected and preceding periods. Guests remain separate in both.

The opening stays on its start date. Foreground time uses a monotonic timer
with a 45-second gap cap and a 30-second heartbeat. Topic time pauses during
study and native dialogs, and starts a fresh daily counter at midnight.
Fifteen seconds is a visibility threshold, not proof of reading. Search is
counted once after 1.1 seconds of stable results or on selection. A PDF
action records handoff to the browser. Card evaluations and undo actions
are separate events. Starts, resumes and finishes may occur on different days.

Quality uses the nearest-rank 75th percentile per metric over valid samples,
including genuine zero layout shifts. Unsupported CLS observations are
flagged by new clients. A zero timing is excluded. The response metric is
an estimate from the observed interaction durations. Subsequent observations
update the same page record. The report never averages daily percentiles.

### Release and checks

Publish the reviewed Realtime Database rules before deploying the client.
No backfill, automatic deletion or change to historical roles is required.
Use `npm run test:rules` with the test emulator, `node tests/analytics-client.test.js`
and `node tests/admin-statistics.test.js`. The browser checks are
`e2e/admin-statistics.spec.js` and `e2e/usage-events.spec.js` against a built site.

## Why an exact anonymous-person count is impossible in the current website

Incognito mode and embedded browsers isolate or erase site storage. A static
website receives neither a durable device identifier nor proof that two such
contexts belong to the same person. IP address and browser fingerprinting would
still merge different people, split the same person, and create unnecessary
privacy risk, so Almanion does not use them as identity.

## Optional next level

1. Keep the account number as the canonical unique-user metric.
2. If Telegram identity is important, launch the site as a Telegram Mini App.
   Send its initialization data to a trusted backend, validate the signature,
   then map the verified Telegram user ID to a Firebase account. Never trust a
   Telegram ID supplied only by browser JavaScript.
3. If pre-login activity must be merged into an account, send both the anonymous
   and account ID tokens to the ingestion backend and create an alias only after
   verifying both tokens. Client-only aliases must not affect unique counts.
4. Add retention for anonymous telemetry after aggregate reports no longer need
   it; do not delete legacy data automatically during the migration.
