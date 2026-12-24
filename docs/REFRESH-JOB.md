# Automatic refresh: Cloud Run Job + Cloud Scheduler

What this sets up: the platform re-checks its government sources on its own,
writes down what each one gave, and publishes that record at
`https://apfactcheck.dheeco.com/updates`.

Everything below runs **once**. Afterwards the only maintenance is reading the
updates page and the alert emails, and running step 6 again when the code
changes.

Run these in a **fresh PowerShell** (Start menu, PowerShell), from
`politics-platform\backend`, with `gcloud` on the path. Pass `--project
ap-nadu-nedu` on every command rather than relying on the default project.

---

## Why a Job and not a cron on the API

Cloud Run *services* answer web requests; a scrape that takes four minutes and
returns nothing is not a web request. Cloud Run *Jobs* exist for exactly this:
they run to completion and cost nothing when idle. The job reuses the **same
container image** the API already runs, which already contains `scripts/` and
`seed/`, so there is one image to build, not two.

The region matters. Several AP portals refuse connections from outside India.
`asia-south1` is Mumbai, so the job goes out from an Indian address.

One source is the exception the other way round. `crda.ap.gov.in` (tenders)
drops connections from Google's network entirely, whatever the region, and
answers GitHub's runners in a second. So the job runs with `--skip tenders`
and tenders refresh from GitHub Actions instead. That setup is in
`docs/TENDERS-ON-GITHUB.md`.

---

## 1. Deploy the job

```powershell
gcloud run jobs deploy apnn-refresh `
  --source . `
  --project ap-nadu-nedu `
  --region asia-south1 `
  --tasks 1 `
  --max-retries 0 `
  --task-timeout 1800s `
  --memory 1Gi `
  --cpu 1 `
  --set-secrets "DATABASE_URL=DATABASE_URL:latest,SECRET_KEY=SECRET_KEY:latest,ADMIN_KEY=ADMIN_KEY:latest,RESEND_API_KEY=RESEND_API_KEY:latest" `
  --set-env-vars "^;^APP_ENV=production;ALERT_TO=dheerajgadikota@gmail.com" `
  --set-cloudsql-instances ap-nadu-nedu:asia-south1:apnn-db `
  --command python `
  --args "scripts/run_all_scrapers.py,--skip,tenders,--trigger,scheduled"
```

`--max-retries 0` is deliberate. The run sends its own alert email, so a retry
sends the email twice for the same failure (this happened with `1`). A portal
that is down at 06:00 is still down at 06:01; the next morning's run is the
retry.

`--task-timeout 1800s` (30 minutes) is generous. The whole set takes a few
minutes, but the district scraper walks 26 sites and a slow morning should not
be recorded as a failure.

## 2. First run

```powershell
gcloud run jobs execute apnn-refresh --project ap-nadu-nedu --region asia-south1 --wait
```

The tables already exist (Alembic migrations 0001 to 0007). The run scrapes,
writes its own audit rows, and sends an email if anything failed.

## 3. Let the scheduler invoke the job

Cloud Scheduler needs an identity allowed to start the job.

```powershell
gcloud iam service-accounts create apnn-scheduler `
  --project ap-nadu-nedu `
  --display-name "Cloud Scheduler: refresh job"

gcloud run jobs add-iam-policy-binding apnn-refresh `
  --project ap-nadu-nedu `
  --region asia-south1 `
  --member "serviceAccount:apnn-scheduler@ap-nadu-nedu.iam.gserviceaccount.com" `
  --role roles/run.invoker
```

## 4. Schedule the runs

Cloud Scheduler takes a timezone directly, so this is written in IST.

```powershell
# Documents, budgets, projects: once each morning, before people are reading.
gcloud scheduler jobs create http apnn-refresh-daily `
  --project ap-nadu-nedu `
  --location asia-south1 `
  --schedule "0 6 * * *" `
  --time-zone "Asia/Kolkata" `
  --uri "https://asia-south1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/ap-nadu-nedu/jobs/apnn-refresh:run" `
  --http-method POST `
  --oauth-service-account-email "apnn-scheduler@ap-nadu-nedu.iam.gserviceaccount.com" `
  --description "AP Fact Check: daily source refresh"
```

Create this only after step 2 has produced at least one clean run from the
cloud. A schedule on top of an unproven run turns one problem into a daily
email.

Tenders are not scheduled here. See `docs/TENDERS-ON-GITHUB.md`.

## 5. Getting told when a run fails

The run emails you itself, through Resend, using the key and address set in
step 1. The rules live in `app/services/alerts.py`:

| Event | Email |
|---|---|
| a source that was fine has failed | yes, with one line of advice matched to the error |
| a source is still failing since last time | no; it is listed in the Monday heartbeat |
| a source that was failing works again | yes |
| nothing wrong, Monday | the weekly heartbeat, so silence is never ambiguous |

The job's exit code is non-zero only when **every** source failed; one dead
portal is normal and belongs on the updates page, not in a paging alert. If
you also want a Cloud Monitoring alert on that case: Console, Monitoring,
Alerting, Create policy, metric `job/completed_task_attempt_count` filtered on
`result = failed` and job `apnn-refresh`, trigger above 0 in a 30 minute
window.

## 6. Redeploy the API

```powershell
gcloud run deploy apnn-api `
  --source . `
  --project ap-nadu-nedu `
  --region asia-south1 `
  --allow-unauthenticated `
  --min-instances 1 --max-instances 5 --memory 512Mi `
  --add-cloudsql-instances ap-nadu-nedu:asia-south1:apnn-db `
  --set-secrets "DATABASE_URL=DATABASE_URL:latest,SECRET_KEY=SECRET_KEY:latest,ADMIN_KEY=ADMIN_KEY:latest" `
  --set-env-vars "^;^APP_ENV=production;ALLOWED_ORIGINS=https://ap-nadu-nedu.web.app,https://apfactcheck.dheeco.com"
```

The `^;^` prefix tells gcloud to split the variables on semicolons instead of
commas. Without it the comma inside ALLOWED_ORIGINS is read as a second
variable and the deploy fails with a confusing parse error.

---

## Day to day

| Task | Where |
|---|---|
| Run a refresh now | `gcloud run jobs execute apnn-refresh --project ap-nadu-nedu --region asia-south1` |
| Watch that run | `gcloud run jobs executions list --job apnn-refresh --project ap-nadu-nedu --region asia-south1` |
| Read its logs | `gcloud beta run jobs logs tail apnn-refresh --project ap-nadu-nedu --region asia-south1` |
| Run tenders now | GitHub, Actions, "Refresh tenders", Run workflow |
| Pause the daily schedule | `gcloud scheduler jobs pause apnn-refresh-daily --project ap-nadu-nedu --location asia-south1` |
| Resume it | `gcloud scheduler jobs resume apnn-refresh-daily --project ap-nadu-nedu --location asia-south1` |
| See what changed | https://apfactcheck.dheeco.com/updates |

Running the scrapers from your own PC still works and is still recorded. The
rows carry `trigger = manual` and the page labels them "run by hand".

## Cost

The daily job is a few minutes of one CPU and sits inside Cloud Run's monthly
free allowance in practice. Cloud Scheduler's first three jobs are free. The
GitHub tenders run is inside GitHub's free allowance. The real bill stays what
it is today: Cloud SQL.

## What this does not automate

Some sources publish in ways a machine cannot read reliably. The MoSPI monthly
archive is behind a browser check, and the Socio-Economic Survey annexures are
transcribed by hand. Those stay manual, and the updates page says so in its own
section rather than letting a reader assume full coverage.

## The district papers and /news (static site)

The Cloud Run job above fills the database. The district papers and the /news page are
static pages built from files in git, so they move only when those files are refreshed
and the site is rebuilt. Until 10 December 2026 nothing did that, and the papers sat at
21 October for seven weeks.

Run this once a week, from `backend/` and then `web/`. Every step refuses to write when
its checks fail, and says why.

```powershell
cd backend
python scripts/refresh_district_happenings.py --save reads.json   # read all 28 sites and PIB, report, write nothing
python scripts/refresh_district_happenings.py --from reads.json --write
python scripts/refresh_reservoirs_today.py --write                  # reservoir readings, read twice and checked
python scripts/read_news_on_air.py --write                          # Akashvani headlines that name the state or a place in it
python scripts/read_lok_sabha_days.py --session 9 --from 2026-12-22 --write   # only while Parliament sits: new answers that name us
cd ..\web
python scripts/build_district_editions.py                          # edition number and date move with the refresh
python scripts/build_district_happenings.py                        # runs the quote check first
npm run build
```

| Step | What it checks | When it stops |
|---|---|---|
| refresh_district_happenings.py | Same prepare() as the scrapers: 28 districts, voter rolls refused, personal lists cut to title and link. A notice already stored is never changed. | A site that reads empty where notices are known, a date ahead of today, or a third of the sites down. A district that could not be read keeps its old date and is read in full next time. |
| refresh_reservoirs_today.py | Two reads compared field by field; storage against the map endpoint within 0.005 TMC. | Any difference, fewer than 120 reservoirs, or more than five reservoirs gone. |
| read_news_on_air.py | Only headlines that name Andhra Pradesh or a place in it. Titles as printed, never rewritten. | The site's reader does not answer, or fewer headlines than are already stored. |
| read_lok_sabha_days.py | Reads the day's own question list and each answer. Every sentence kept is found again in a second extraction of the same PDF. Table cells left empty stay "(blank)". An answer that names more than eight districts is left out: it is a list, not news of a place. | An answer it cannot prove twice. |
| build_district_happenings.py | scripts/check_editorial.py: every story's quote is in its official text (kept under web/editorial/sources/), every number is in the quote or title. | Any story that fails. |

What each paper says about freshness comes from the store itself: the collectorate site's
last read date, PIB's, and the reason when one is behind. A source that is refused is
shown as refused, never filled from elsewhere.

### The satellite pictures and the 3D models (once a month in winter)

The pictures on /reports/satellite-pictures and the ground under the 3D models come from the same place, the
European Sentinel-2 satellite. It needs a few extra packages, once: `pip install pillow -r web/scripts/places/requirements.txt`.

```powershell
cd web
python scripts/make_space_views.py --newest      # only where a newer clear day exists; look at each new picture
python scripts/make_places.py                    # every model that stands on an older picture, 5 to 8 minutes each
npm run test:space                               # pictures, words, models and pages agree
npx vite build --mode posters --outDir dist-posters --emptyOutDir   # the one build in which the models run in the page
python scripts/make_posters.py --dist dist-posters   # the pictures of the 26 places that the pages show
npm run test:posters
```

After any change to the 3D code, or a new place, three checks more. The first counts what a moving picture of every place asks
of a graphics chip, against a limit, and the second looks at the pages as a reader has them; both run anywhere. The third
needs a computer with a graphics chip, an ordinary laptop, and is run on the preview address before the preview goes live: it
measures how long the chip makes the rest of the browser wait, which nothing else can see.

```powershell
npm run test:3d
python scripts/check_3d_load.py --dist dist
python scripts/check_3d_live.py --dist dist
python scripts/check_3d_chip.py --url https://<preview address>
```

A new picture can change what is true. Read `src/data/space_notes.json` against it before it goes out: the words
under each place were written by eye from the first and the newest picture. A new sea wall is traced by hand in
`src/three/scenes/places/structures.ts`.

A small cloud on the newest picture does no harm in the report, but it would lie on the model's ground. Name a clearer day
for the model in `data-inputs/space_sites.json` (`model`: which picture it stands in for, the day, and why). It counts only
for as long as that picture is the newest.

To add a place, follow the four steps at the top of `scripts/make_places.py`. A work gets a place only when a paper or an
open map says where it stands. Two of the big works on Home have none (Uttarandhra Sujala Sravanthi and the Kurnool-IV
power line), and their cards say so instead of showing a drawing.

Known on 21 December 2026:
- Final voter rolls for 2026 are being put on the collectorate sites from 22 December. The reader refuses them by
  name and shape (`app/scrapers/district_documents.py`). The live job refuses the new shapes only once it is deployed.
- guntur, nellore (spsnellore) and srikakulam serve certificates that fail. They keep their last read date and their
  papers say so. TLS is never relaxed.
- westgodavari.ap.gov.in drops the connection for some readers. The refresh now tries a dropped connection twice more.
- The RBI Handbook 2025-26 is out (30 November 2026). Its tables sit behind a picture code, which is a no to a
  program. Most state facts on the site come from the 2024-25 edition until someone downloads the new one by hand.

Known on 10 December 2026:
- PIB answers every automated reader with HTTP 403 (cloud and PC alike). PIB items stay at
  21 October and the papers say so. Not routed around.
- guntur.ap.gov.in serves an expired certificate. Guntur stays at 21 October and its
  paper says so. TLS is never relaxed.
- New lead stories are written by hand from the new press releases, then pass the quote
  check. The newest-notices list on /news moves with every refresh on its own.
- Lok Sabha answers come once per session (import_lok_sabha_session.py). The winter
  session sits from 21 to 30 December 2026.
