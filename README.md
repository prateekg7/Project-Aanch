# SheetLahar Santa

Coordinate winter relief across nearby collection hubs and underserved drop zones. Santas pledge anonymized kits, volunteers claim routes, and coordinators manage fog policy and citizen reports.

## Using the deployed site

Open [SheetLahar Santa](https://main.d15vrqeui11i9.amplifyapp.com/). Choose **Sign in** for email registration. Invited operators sign in with the temporary password from their invitation and set a new one. The AWS project console and app use separate identities.

- **Try a sample kit journey** below the home page counts. Choose a budget and walk through the handoff or a late dropout. The 20-runner practice race tests independent inserts against one unique key in the local browser database. For a server concurrency test use the isolated demo deployment.
- **Be a Santa** accepts a verified app email or the SANTA group. Select a city and a hub, then choose a budget and optionally share a giving circle code. If no hub is available, try the sample or register for standby.
- **Hub check-in** requires a separate coordinator in live cities. Match the printed bundle suffix and hub before entering the donor’s four digits. After pickup the field coordinator matches the route suffix and stop, then gives the runner the stop PIN after receipt. Each ticket is consumed on success. Five failed attempts lock the ticket for ten minutes. These checks establish that both parties know the code. Staff still need to inspect the physical items.
- **Secret Santa with friends** runs separately from relief inventory. Everyone selects the host’s city in the app and uses the private invitation code. Use nicknames, never include a delivery address, save exclusions before drawing and check for changes after a departure. The host can start the draw with at least three members. Each participant sees only their own recipient and that recipient’s wishlist. An impossible repair reopens the circle.
- **Offline reports** require one completed online load in a browser that supports service workers. Select device storage only on a trusted device. Queue anonymous reports explicitly. A browser supporting background sync can retry without the page open. Otherwise reopen online. Reports older than six hours are discarded on the next retry. Private handoffs still require a connection. Downloaded referral files open independently of the app.
- **Volunteer runner** opens a city-specific application. Select the right city, vehicle and availability. Wait for coordinator approval. The form refreshes every 20 seconds and also has a manual status button. Completed routes, delivered stops and kit counts come from your leases. The route preview estimates time with adjustable speed and stop time. Choosing road routing sends coordinates rounded to three decimal places to the public OSRM driving service. Inspect the changed order or shorter trip before claiming. Check road conditions with local staff. The forecast and driving estimate cannot guarantee safe travel.
- **War room** is available to COORDINATOR members after sign-in. Review applications with your team before approving. Revoke city access after an active delivery or check-in is resolved. Approval decisions are recorded in the city database. Cognito RUNNER members have separate cross-city access. Remove that group assignment separately when offboarding.
- **Runner check-ins** lets a coordinator start an eight-hour shift using a team call sign. A runner can choose a contact and return time. A missed return appears in the War Room while it is open. An offline acknowledgment retries on reconnect in the same tab. Confirm receipt and maintain an independent contact method. There is no automatic emergency call, SMS or location tracking.
- **Check a shelter entrance** is available in cities matched to the government directory. Confirm the public gate, hours, service and accessibility with staff. Send only public information. A separate coordinator reviews it. A previously closed or substantially moved entrance requires two different reviewers. The public view expires at closing time and refreshes every minute. Reporting a closed door adds a public warning. A coordinator checks with staff and either confirms the closure or dismisses the warning.
- **Search directory** offers printing, saving as PDF through the browser and offline text downloads. Select a language before saving. The slip includes public information only. Source names, addresses and operator notes stay in their original language. Verify the details before travelling. Downloads are snapshots and cannot receive later corrections.

After rebuilding the shelter dataset, run `python3 -m scripts.build_sites` before packaging the backend. This regenerates the allowlist used for entrance proposals. Recheck changed site IDs before deployment.

## Run locally

Requires Python 3.12+ and Node.js 22+. Start the API from the project root.

```sh
python3 -m backend.local
```

Start the web app in another terminal.

```sh
cd frontend
npm ci
npm run dev
```

Open [the relief dashboard](http://localhost:5173). Local operations use `.local/operations.sqlite3`. The server binds to loopback and permits role switching for development. Never expose this server or its development proxy publicly. Public installations need authenticated role claims, demo authentication disabled, a private PIN salt and a separate empty operational data store.

## Start a city

The default directory contains 112 approximate city centres across 28 states and 8 union territories. Select a city by name, alias or state. Find nearest uses a single browser location reading. Only the city ID is saved as a preference. No fictional stock, requests or hubs are imported. Set `AREA_CONFIG` to replace the directory with an operator registry. Validate any non-sample sites and counts before the first launch.

1. In War room, register a hub with a consenting partner’s public address, coordinates and unreserved kit count. Recounts require the current inventory version. If stock changed while editing, close the form, refresh, and recount.
2. Report a cold spot within 100 km of the city centre. Map and GPS work across the registry. Delhi, Lucknow and Patna have additional offline landmark lists. The last report ticket per city stays in session storage until forgotten or the tab closes.
3. A coordinator checks the approximate location and confirms a headcount. Anonymous report volume alone never authorizes live dispatch. Donors and runners can then fulfil the verified requests.

### Community directory

Find **Search directory** and **DAY-NULM · City reports** below the relief and citizen maps. Local results include mapped places within 30 km of the city centre and address-only listings matching the city and state. Use **All India** to search beyond this area. Filter by source, type or coordinate availability. Selecting a mapped listing opens its marker without submitting a report. An address alone never creates a pin.

The directory is read-only and independent of verified collection hubs, inventory and routes. Confirm services and opening hours locally. NGO offices may provide other services. No listing guarantees a bed.

**Sources and coverage**

- [DAY-NULM city and shelter details](https://nulm.gov.in/SUH/SUH_Rept_City_Shelter_Details.aspx) supplies the all-years state and urban body counts in **City reports**. These include non-scheme shelters. They overlap municipal listings and cover more cities than the detailed import. Never add the totals to directory results.
- By default the importer requests individual records for supported cities, the largest reporting urban body per state or UT and places reporting at least six shelters. It prefers [Delhi DUSIB](https://delhishelterboard.in/occupancy-report/) and [Greater Chennai Corporation](https://portal.chennaicorporation.gov.in/gcc/night-shelter/) for their cities. Delhi coordinates come from the [board map](https://delhishelterboard.in/night-shelter/map/).
- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, supplies additional mapped shelters and NGO offices. The extract excludes unnamed places, private access and conflicting tags such as public transport shelters.
- Matching groups equivalent government records by state, city, name, address and category, preserving source references. OSM joins require a unique candidate within 12 metres, a matching specific name or address within 60 metres, or a reviewed match in `scripts/shelter_merge.py`. Ambiguous matches stay separate. Review nearby sites and changed source records on refresh.

**Refresh from the project root**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements-directory.txt
.venv/bin/python scripts/build_directory.py
.venv/bin/python -m scripts.fetch_shelters
.venv/bin/python -m scripts.build_shelters
python3 -m unittest discover -s tests
npm --prefix frontend run build
```

The first importer accepts a saved Overpass JSON file as its argument. Run the shelter build after any OSM update to refresh links. Government downloads resume from `.local/shelter-source`. Move that folder aside before a fresh snapshot. Keep raw pages private because they may include personal contacts. Retry failed downloads and review coverage before publishing. For smaller towns use `--min-count 1 --workers 1` on the fetch command, allowing for additional requests and rate limits.

Only the generated `frontend/src/directory.json` and `frontend/src/shelters.json` snapshots ship with the app. Visitors make no directory queries to government portals or Overpass. Street tiles remain a separate network dependency.

The hospital campus filter displays municipal listings in Chennai as dashed OSM hospital boundaries. Each polygon links to the hospital footprint and lists the matching municipal references. The linked shelter entrances remain unknown. A change in the municipal address or category removes that association pending review. See `frontend/src/campuses.json` for the five reviewed boundaries. Delhi source links use the board’s NS code.

#### Geocoding and location review

Use the [OpenStreetMap Overpass API](https://overpass-api.de/) for one offline facility extract. The bounding box extends beyond India, so the review step must check city and state as well as the named building. Run before refreshing the shelter build.

```sh
mkdir -p .local
curl --fail -A 'SheetLaharSanta/1.0 (offline shelter matching)' --data-urlencode data@scripts/facilities.overpass https://overpass-api.de/api/interpreter -o .local/facilities.json
python3 -m scripts.match_facilities
.venv/bin/python -m scripts.geocode_shelters --limit 10 --pattern 'specific facility name'
```

The local search compares unmapped listings with OSM names and city proximity where city coordinates are available. Review `.local/facility-review.json` and the separate cached [Photon](https://github.com/komoot/photon) results in `.local/geocodes`. The public Photon endpoint is for small checks only. For bulk address searches use your own Photon instance with `--endpoint http://localhost:2322/api/ --limit 1500`. Only public directory records enter these scripts.

Never publish a street, neighbourhood, nearby landmark or city centroid as a shelter pin. Require a specific facility match with supporting locality evidence. Check duplicate branches, admission restrictions, conflicting markers and ambiguous addresses. Add reviewed matches to `scripts/reviewed_locations.json` with the exact source identity, OSM ID, coordinates and rationale. Mark care institutions explicitly. Run the shelter build again. Changed source identities or conflicting links stop the build. Coordinates describe the mapped facility, with no assurance of walk-in admission or available beds.

### Languages

Use the header language menu for English and all 22 Eighth Schedule languages. The selected code stays in browser storage. The app loads one local language file per selection and switches text direction for Urdu, Kashmiri and Sindhi. No external translation calls are made. Initial translations of static interface strings used [IndicTrans2](https://github.com/AI4Bharat/IndicTrans2) with additional edits and existing Hindi copy. Native-language review is still needed before field use. Source names and addresses retain their original spelling. Some dynamic receipts and errors may remain in English.

For new interface strings, use `tr('English text')` inside the rendering function, add the key to all files in `frontend/src/locales`, and run the language coverage test. Keep identifiers, user input and API payloads independent of translated labels.

### Environmental data

Only public city coordinates are sent to the [Open-Meteo weather](https://open-meteo.com/en/docs) and [CAMS air quality](https://open-meteo.com/en/docs/air-quality-api) feeds. The [free service terms](https://open-meteo.com/en/terms) restrict use to non-commercial projects. No payment credentials or API keys are required. Each active city fetches each feed at most hourly on success. Failed attempts retry on demand after 40 minutes. Keep all instances on a shared cache and monitor aggregate provider limits.

The interactive outlook displays up to 12 hourly samples in IST. CAMS PM2.5 represents a city-scale model concentration. Live priority uses exposure, unmet fraction and available temperature. With a configured OpenAQ key, eligible local observations contribute a confidence-weighted PM2.5 sub-index. Station influence decreases with distance and age. Neither measure is an official multi-pollutant AQI. Visibility determines the first threshold breach or end of the available forecast horizon. Missing visibility pauses new claims and pickups under either policy. Existing deliveries can still be recorded. Cached forecasts expire after two hours. Check actual route conditions before travel.

## Training exercises

Start the local server with `INDIA_DEMO=true python3 -m backend.local` to load the original exercises in `.local/dispatch.sqlite3`. Reload the browser when switching modes. Never reuse a training database for operations.

1. In **War Room**, select a sample area and reset it to start fresh. Open **Try a scenario** and choose **Load evening reports** for three unverified sample groups of 9, 5 and 12 people. Check **Citizen verification** to review them. Repeating the scenario preserves one reporter per location.
2. Run the circle draw. Open **Be a Santa** to see the private budget-based assignment.
3. Return to **War Room** and race 20 runner claims while dispatch is open. One claim succeeds and the API offers the other runners an alternative when stock permits.
4. Trigger fog and dropout. The hub can reserve a replacement as the default **HOLD** policy pauses new claims and pickups. Compare **WARN** against the same conditions in fog settings.
5. Drop two sample citizen pins and watch the grouped report become dispatch-ready.

Use **Volunteer Runner** to plan, claim and confirm pickup. Use **Check bundles** to match the eight-character labels and contents per stop. Print only when necessary. If unable to collect, release the whole route before pickup to make it available immediately. Confirm each stop when you reach it. A funded kit produces a private warmth receipt at its own drop-off. The route closes after its final stop.

## Architecture

```mermaid
flowchart LR
    Web[Amplify web app] --> API[API Gateway]
    Auth[Cognito] -->|Role claims| API
    API --> Commands[Dispatch Lambda]
    Commands -->|Atomic writes| DB[(DynamoDB)]
    DB -->|Streams| Worker[Stream processor]
    Worker -->|Citizen quorum or lease expiry| DB
    Worker -->|Dropout or receipt event| SF[Step Functions]
    SF --> Tasks[Recovery and notification Lambda]
    Tasks --> DB
    Tasks --> SNS[SNS notifications]
    Schedule[EventBridge] --> Jobs[Telemetry and expiry Lambda]
    Jobs --> DB
```

Locally, the API shares the cloud command handlers. SQLite stores dispatch state and the background worker processes quorum, recovery and expiry. Local receipts are visible in the Santa view.

## Verify and deploy

```sh
python3 -m unittest discover -s tests
npm --prefix frontend run build
sam validate --lint --region ap-south-1
sam build
```

The [AWS deployment guide](deploy/AWS.md) covers CloudFormation, Cognito, Amplify, and SNS configuration. A live stack uses DynamoDB transactions for stock and leases, Streams and Step Functions for dropout recovery, and EventBridge for telemetry and lease expiry. The local server exercises the same dispatch commands with SQLite and a local worker.
