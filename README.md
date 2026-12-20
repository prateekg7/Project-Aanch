<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/logo-dark.svg">
    <img src="frontend/public/logo.svg" width="42" height="42" align="absmiddle" alt="">
  </picture>
  Project Aanch
</h1>

[![Verify](https://github.com/prateekg7/Project-Aanch/actions/workflows/verify.yml/badge.svg)](https://github.com/prateekg7/Project-Aanch/actions/workflows/verify.yml)

**Winter relief across India, from a neighbour’s first report to a verified handoff.**

[Judge demo · no sign-in](https://demo.d15vrqeui11i9.amplifyapp.com/) · [Open Project Aanch](https://main.d15vrqeui11i9.amplifyapp.com/) · [Impact](#impact) · [AWS services and tools](#aws-services-and-tools) · [Architecture](#architecture) · [Run locally](#run-locally) · [Load test](#what-happened-under-load) · [Field guide](deploy/OPERATIONS.md) · [Deploy on AWS](deploy/AWS.md)

![Project Aanch home page with an illustrated winter scene and actions to give a kit or report a cold spot](assets/readme/home.png)

A neighbour sees someone sleeping outside India Gate. A donor has ₹500 to spend. A volunteer can help until the fog rolls in. How does a local team turn those three offers of help into one delivery, without sharing a stranger’s identity or promising the same blanket twice?

Aanch connects reports, verified demand, hub inventory and delivery receipts. It also helps someone find a shelter when a blanket alone is insufficient.

## Try it in two minutes

**[Open the judge demo](https://demo.d15vrqeui11i9.amplifyapp.com/)** to explore all four roles without an account. Use fictional details only. Changes stay in your demo session. No real deliveries or emails are triggered.

1. Open **War room** in Delhi and compare the exposure of two stops. Try the fog replay or a scenario such as **Race 20 runner claims**.
2. Select **Restart demo** to start fresh. Switch to **Be a Santa**, choose a budget and draw a kit. Explore **Volunteer runner** to plan a sample pickup.
3. Open **Citizen pin**, switch to Hindi and search for a shelter. Download a referral to use offline.

The [live site](https://main.d15vrqeui11i9.amplifyapp.com/) offers this choice on a first visit and keeps a **Judge demo** link in the footer. Live reporting is for real needs. Sign in to donate or apply for a shift. War Room access requires coordinator approval.

## Who uses Aanch?

| Role | What they can do | Why it matters |
| --- | --- | --- |
| Citizen | Report a public landmark, headcount and exposure. Track a ticket or save a report after signing in. | The person needing help can remain unnamed. |
| Coordinator | Verify reports, approve volunteers, register hubs, count stock and monitor return times. | A report enters review before it can create live demand. |
| Donor · Be a Santa | Match a ₹300, ₹500 or ₹800 budget to a need, pack the listed items and show a hub PIN. | A donor knows what to bring and can follow the kit without seeing a recipient’s identity. |
| Volunteer runner | Compare routes, claim a bundle, check its manifest, collect it and confirm delivery with a field PIN. | Other runners see the reservation, and the coordinator can follow up on a missed return. |

The two PINs serve different purposes. At the hub, a coordinator checks the donor’s bundle. At the destination, the field lead shares a separate code after receiving it. Staff still inspect the items. Each successful code is single-use.

### Reporting and shelter access

![Citizen reporting in Hindi with voice drafting, landmark search and a map](assets/readme/citizen.png)

- **Language and connectivity.** English and all 22 Eighth Schedule languages are selectable. A supported browser can turn speech into an editable draft. The browser may send audio to its speech service. Aanch does not store recordings. Translation quality varies and needs native review.
- **Offline use.** After an online load of the production build, users can keep a draft on a trusted device, queue an anonymous pin and download a referral. Offline reports expire after six hours. Inventory changes and private handoffs require a connection.
- **Finding the right door.** Volunteers propose gate landmarks, hours and step-free access. A coordinator reviews them. A reported closure triggers a warning and review. Bilingual posters link back to the listing by QR code. Confirm admission and availability locally.

### What the War Room sees

![Delhi relief map showing a synthetic exposed location, nearby facilities, confidence controls and an unmet kit request](assets/readme/war-room.jpg)

The national watch helps a coordinator find cities with fog risk or missing hubs. Within a city, the team can compare exposure, unmet need, temperature and air readings. The map shows when station data is distant or stale. A fairness comparison shows how prioritising exposure changes the result relative to nearest-first allocation.

| Before dispatch | On the road |
| --- | --- |
| ![Fog replay and HOLD versus WARN policy comparison](assets/readme/fog.jpg) | ![Volunteer comparing route options and vehicle capacity](assets/readme/routes.jpg) |
| Replay up to 12 hours of visibility forecasts. HOLD pauses dispatch at the threshold. WARN displays a warning. Missing visibility blocks new claims and pickups under either policy. | Compare vehicle capacity, travel estimates and time before the cutoff. Optional road routing uses rounded coordinates. Local teams make the final travel decision. |

The operational screenshots use a simulated Delhi run. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

### Following a donation

A donor can download an impact passport and opt in to private email updates. If a pledge expires, a recovery workflow checks for a standby donor, then available hub stock. A separate **Secret Santa** circle supports invitation codes, private wishes, budgets, exclusions and a new draw after a departure. Gift exchanges do not consume relief inventory.

## Impact

When a relief team has three blankets and five requests, the closest stop may already have supplies. Aanch shows who is sleeping outdoors, how many kits are still needed and which routes may be affected by fog. Coordinators can compare that decision with a nearest-first plan before sending a volunteer.

- **For people seeking shelter**, a neighbour can report a need without collecting a name or photo. A printed bilingual referral can help someone without a smartphone find the right gate and check whether it has steps.
- **For volunteers**, a shared stock count helps avoid wasted trips. A return check-in gives the coordinator a reason to follow up if someone is overdue.
- **For donors**, a receipt connects a contribution to a confirmed stop while keeping the recipient anonymous. If a donor drops out, a standby donor can fill the gap.

**What we verified.** In a [controlled test](deploy/LOAD_TEST.md), 100 runners tried to reserve the same kit. Exactly one succeeded. In a separate simulated Delhi delivery, the citizen saw the report marked delivered and the donor received an in-app receipt.

**What remains to measure.** The release check recorded zero live deliveries and zero active volunteers. As field partners join, we plan to track time from report to verification, the share of outdoor requests fulfilled and overdue volunteer returns.

## Coverage and data sources

| Measure | What the number means |
| --- | --- |
| 112 cities across 28 states and 8 union territories | City centres in the registry. The release check returned 112 forecast rows with visibility. Coverage does not imply an operating hub in every city. |
| 1,664 directory listings | The bundled snapshot combines 1,345 government records and 319 additional OpenStreetMap listings after linked entries are excluded. These include NGO offices and specialist facilities. |
| 186 government records with coordinates | The remaining 1,159 government records stay searchable by address. An approximate city centre never becomes a shelter pin. |
| Kits delivered and active volunteers | The live counters use confirmed stops and open routes. **Impact preview** labels sample figures. Choose **Show live counts** for operational totals. |

A public shelter is separate from a verified collection hub. Only registered hubs supply dispatch inventory.

**Data sources.** The [field guide](deploy/OPERATIONS.md#community-directory) documents DAY-NULM, Delhi DUSIB, Greater Chennai Corporation, OpenStreetMap, deduplication and coordinate review. Open-Meteo supplies forecasts and CAMS estimates. Optional OpenAQ observations contribute a distance- and age-weighted PM2.5 sub-index. This is not an official multi-pollutant AQI. See [provider terms and limitations](deploy/OPERATIONS.md#environmental-data).

## AWS services and tools

The [deployment template](template.yaml) defines the backend in Mumbai (`ap-south-1`). The [AWS guide](deploy/AWS.md) covers hosting, configuration and monitoring.

| Service or tool | How Project Aanch uses it |
| --- | --- |
| AWS Amplify Hosting | Serves the React web app, including the public shelter directory and offline app shell. |
| Amazon Cognito | Manages sign-in, email verification and role groups for restricted workspaces such as the War Room. |
| Amazon API Gateway | Routes browser requests to the backend and checks sign-in tokens on protected routes. |
| AWS Lambda | Scores relief needs, checks volunteer eligibility, handles kit claims and processes delivery confirmations. |
| Amazon DynamoDB and DynamoDB Streams | Stores reports, stock and routes. Conditional writes prevent double booking. Streams trigger processing when a pledge expires or a receipt is due. |
| Amazon EventBridge | Schedules expiry checks every minute, active-city weather checks every 30 minutes and national forecasts hourly. |
| AWS Step Functions | Runs the [recovery workflow](statemachine/dropout_fallback.asl.json) that tries standby donors before reserving hub stock. It also coordinates receipt notifications. |
| Amazon SNS | Sends delivery receipts and fog alerts to users who confirm their email subscriptions. |
| Amazon SQS | Collects failure details when the stream processor exhausts its retries so operators can investigate. |
| AWS IAM and AWS Secrets Manager | IAM limits what each function can access. Secrets Manager generates the private value used to derive anonymous reporter identifiers. |
| Amazon CloudWatch | Provides logs and metrics for investigating failed requests and throttling, including during the load test. |
| AWS SAM and AWS CloudFormation | Package and provision the backend from the same template for production and isolated test stacks. |

## Architecture

The API and background workers share the same Python domain logic. The diagram follows a request from the browser through storage, recovery and notification.

```mermaid
flowchart TD
    Browser["React + TypeScript PWA"] <-->|Static assets| Host["Amplify Hosting"]
    Browser <-->|Sign-in with PKCE| Auth["Amazon Cognito"]
    Browser -->|HTTPS| API["API Gateway HTTP API"]
    Auth -->|Claims on protected routes| API
    API --> App["Lambda · commands and queries"]
    App <-->|Conditional transactions| DB[("DynamoDB")]
    DB -->|Streams| Stream["Lambda · event processor"]
    Stream -->|Failed batches| Queue["SQS failure queue"]
    Stream -->|Expired pledge or receipt| Flow["Step Functions"]
    Flow --> Task["Lambda · recovery and receipts"]
    Task <--> DB
    Task --> SNS["SNS · confirmed email subscriptions"]
    Schedule["EventBridge"] --> Jobs["Lambda · forecasts and expiry"]
    Jobs <-->|Public weather and air data| Data["Open-Meteo and OpenAQ"]
    Jobs <--> DB
    Jobs -->|Fog alerts| SNS
```

- **Permissions.** API Gateway verifies tokens on protected routes. Lambda checks role and city eligibility. Verified sign-in alone does not grant coordinator privileges.
- **Stock correctness.** DynamoDB checks versions for the records an operation reads and changes. Independent updates can commit concurrently. A conflicting claim needs fresh inventory. Large writes use a resumable journal and a city-wide fence during recovery.
- **Offline boundary.** The service worker caches the public app shell. IndexedDB holds explicitly queued anonymous reports. The client uses stable request IDs for retries. The API never accepts a browser-selected role in production.

## Repository map

| Path | Contents |
| --- | --- |
| [frontend/src/pages](frontend/src/pages) | Home, Citizen, Santa, Runner and War Room |
| [frontend/src/components](frontend/src/components) | Maps, shelter referrals, fog replay, handoff UI and impact views |
| [frontend/src/services](frontend/src/services) · [worker.js](frontend/worker.js) | Sign-in, API client, retry policy and offline queue |
| [frontend/src/locales](frontend/src/locales) | Indian-language interface dictionaries |
| [backend](backend) | HTTP handlers, scoring, routing, reports, gifts, tickets and cloud workers |
| [backend/config](backend/config) | Area registry and permitted shelter sites |
| [storage.py](backend/storage.py) · [partitions.py](backend/partitions.py) · [journal.py](backend/journal.py) | SQLite and DynamoDB persistence, conflict checks and interrupted-write recovery |
| [statemachine](statemachine) · [template.yaml](template.yaml) · [amplify.yml](amplify.yml) | Step Functions definition, AWS SAM infrastructure and frontend build |
| [scripts](scripts) · [tests](tests) | Directory imports, location review, load checks and automated tests |
| [figma](figma) · [assets/readme](assets/readme) | Design plugins, logo variants and app screenshots |

## Run locally

Use Python 3.12+ and Node.js 22.18+ with npm. Clone the repository and start the API in one terminal.

```sh
git clone https://github.com/prateekg7/Project-Aanch.git
cd Project-Aanch
python3 -m backend.local
```

In a second terminal at the repository root, install the locked frontend dependencies and start Vite.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open [localhost:5173](http://localhost:5173). Vite proxies API requests to port 8000. Local role switching is intended for development on loopback only. No AWS credentials are needed. Live-mode local records use `.local/operations.sqlite3`.

For a complete synthetic exercise, stop the API and restart it with `INDIA_DEMO=true python3 -m backend.local`. Reload the browser, select a sample city and follow the [training scenarios](deploy/OPERATIONS.md#training-exercises). This mode uses a separate SQLite file. Local processing uses a background worker and in-app receipts.

For optional local station data, set `OPENAQ_API_KEY` in the server environment or `openaq` in the ignored root `.env`. Never include this key in a Vite build. Set `VITE_ENABLE_AWAZ_PIN=false` at build time to disable voice drafts.

## What happened under load

We ran short bursts against a disposable Mumbai stack using production settings. The first pass reached the AWS project's **10 concurrent Lambda executions**. CloudWatch recorded 64 throttles. The client now retries temporary failures on reads and anonymous reports with stable request IDs, with jitter and at most five attempts. It never replays claims or PIN confirmations automatically.

| Workload | First pass, no retries | Updated client | Updated p95 |
| --- | ---: | ---: | ---: |
| 20 simultaneous city reads | 20/20 | 20/20 | 1.01 s |
| 100 simultaneous city reads | 53/100 | 100/100 | 9.11 s |
| 20 simultaneous anonymous reports | 10/20 | 20/20 | 0.98 s |

**One kit, 100 competing runners.** Against DynamoDB, 100 claim operations used the same inventory version. One committed, 99 conflicted, and the final state showed one lease, zero available kits and one reserved kit. This was a database concurrency test. The separate HTTP tests used public endpoints.

Recovery has a cost. The 100-read retest made 279 attempts. These bursts do not establish sustained capacity or simulate 100 authenticated browser sessions. Before a large rollout, measure sustained traffic, monitor throttles and review concurrency limits. See [method, raw results and reproduction](deploy/LOAD_TEST.md).

## Verify and deploy

```sh
python3 -m unittest discover -s tests
node --test tests/request.test.mjs
npm --prefix frontend run build
```

The [AWS guide](deploy/AWS.md) covers SAM deployment, Amplify build variables, Cognito roles, alerts, operational checks and cleanup. Keep training and production data separate. The current Amplify release uses manual artifact uploads. Pushing a commit alone does not publish it.
