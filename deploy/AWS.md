# Deploy Project Aanch

Use a dedicated AWS project or stack for the public demo. Demo identities are chosen by the browser. Keep its table, Cognito pool, SNS subscriptions and area registry limited to synthetic relief operations. Production is the default value of `Environment`.

## SAM backend

1. Install AWS SAM CLI, GNU make and AWS credentials for the target project. Open an Amplify Hosting app attached to this repository and note the branch HTTPS origin. Deployment needs permissions to create the resources in `template.yaml`, including IAM roles and a managed policy.
2. Configure the deployment areas in `backend/config/areas.json`. Every Lambda package includes this registry. Use a stable, unique area ID for the lifetime of its records.
3. From the repository root, run the commands below. Enter the exact frontend origin without a trailing slash. Use distinct stack names such as `sheetlahar-production` and `sheetlahar-demo`. Supply an OpenAQ v3 API key through the masked parameter if live air-quality sampling is required. Keep keys out of source control and saved SAM configuration files.

```sh
sam validate --lint --region ap-south-1
sam build
sam deploy --guided --region ap-south-1
```

4. Use the CloudFormation Outputs tab for `ApiUrl`, `CognitoPoolId`, `CognitoClientId`, `CognitoHostedUrl`, `TopicPrefix` and `WorkflowArn`. Check `GET /areas` against the API URL. The first city command initializes operational records. Scheduled sweeps skip uninitialized cities.
5. Verified app members can save citizen reports, give as Santa and apply to volunteer. Coordinators approve city applications. Assign global RUNNER or COORDINATOR access only after operator review. The optional **Save this report to my account** checkbox uses the protected POST /citizen/reports route. The API derives a city-specific owner key from the authenticated subject and secret salt. History returns at most 30 entries with a date, exposure and status. Rotating the salt breaks links to pre-rotation history. Anonymous receipt tracking uses the current tab. The hosted login uses OAuth authorization code with PKCE. The callback and logout URLs are both the frontend origin followed by a slash. The gateway checks the JWT issuer and audience. The Lambda checks role membership per action. Anonymous routes include `GET /areas`, `POST /citizen/pin`, `GET /entrances` and `POST /entrances/closed`. A verified ID token can request city-specific runner access via `POST /volunteer`. The API rechecks approval inside each runner transaction. Global RUNNER members bypass the city application and require separate group administration.

## Amplify Hosting

Build from the repository root with the checked-in `amplify.yml`. Set these public build-time values in the branch configuration and rebuild.

| Variable | Value |
| --- | --- |
| VITE_API_URL | ApiUrl output |
| VITE_ENABLE_DEMO_AUTH | `false` in production, `true` only for the separate demo stack |
| VITE_COGNITO_AUTHORITY | https://cognito-idp.REGION.amazonaws.com/POOL_ID |
| VITE_COGNITO_DOMAIN | CognitoHostedUrl output |
| VITE_COGNITO_CLIENT_ID | CognitoClientId output |

## Private SNS subscriptions

Signed-in users can request email alerts from Santa or Runner. The API takes the address from verified Cognito ID claims. A browser cannot specify an arbitrary recipient, topic or message. The city and donor subject determine the private receipt topic. Runner fog and dispatch alerts share one city topic. The deployment prefix isolates environments.

Confirm the link from SNS and unsubscribe through an alert email. The service accepts one request per subject and audience per city every 15 minutes, with a city cap of 30 during the window. A successful publish is distinct from inbox delivery. Delivery requires a confirmed subscription. Monitor usage under AWS Settings → Billing.

## Schedules and recovery

Every 30 minutes EventBridge checks operating cities for due provider refreshes. On-demand and scheduled requests share a forecast cache. OpenAQ station refreshes run in the API on demand and in the scheduled function for operating areas when the masked OpenAQApiKey parameter is configured. City forecasts work before the first verified zone. Successful batches cache for an hour. At most six city batches start per UTC minute in this stack. Each uses a directory lookup and up to three latest-observation queries. The SQLite server also accepts openaq in the ignored root .env file. Keep the key out of frontend configuration. A separate one-minute sweep closes expired pledges and repairs missed pickups. The DynamoDB TTL attribute sits on expendable timer rows. Deleting a timer invokes the same idempotent sweep, and request-time deadline checks enforce the pickup window between sweeps. Use `FogBusName` for an immediate forecast refresh with source `sheetlahar.dispatch`, detail type `Refresh pre-fog forecast` and detail `{"area_id":"your-area-id"}`.

The telemetry worker requests an hourly 24-hour visibility forecast around each configured centre and computes the first hour below the area's own threshold. If all forecast hours exceed the threshold, its horizon becomes the next review cutoff. Live forecasts expire after two hours. Missing visibility pauses pickups and claims. OpenAQ sensor timestamps feed the staleness weighting. The PM2.5 single-reading proxy uses Indian sub-index breakpoints and the lower bound of the severe band for concentrations above 250 µg/m³. Live scoring rejects future readings, readings older than six hours and stations farther than 25 km. Missing stations leave the station sub-index unavailable. The city-wide CAMS estimate remains separate. [Open-Meteo](https://open-meteo.com/en/docs) · [OpenAQ latest measurements](https://docs.openaq.org/resources/latest) · [Indian AQI breakpoints](https://ies.gov.in/arthapedia/concept/national-air-quality-index)

DynamoDB Stream inserts start Standard workflows with deterministic execution names for outbox entries. Inspect a recovery in the Step Functions execution graph. Repeated starts for the same event share an execution. Failed stream batches retry before going to `StreamFailureQueue`. Failed workflow tasks retry with backoff. Inspect failed executions for redrive and monitor the stream failure queue for records that need replay.

When removing a test deployment, delete its dynamically created SNS topics and subscriptions separately. SAM owns the other stack resources. Archive operational records before deleting a stack containing real data.

## Current Mumbai release

The production stack is `sheetlahar-production` in `ap-south-1`. The [production website](https://main.d15vrqeui11i9.amplifyapp.com) uses the Amplify main branch with manual artifact upload. The hosted frontend needs the five build-time values above. Public sign-up does not grant access to operational dashboards. Review city applicants in the War Room. Use Cognito groups for global roles. The AWS console profile and the app's user pool have separate sign-ins.

Check that a clean browser loads the city forecast, directory and Cognito sign-in page. Anonymous calls to the operational state and signed-in report history must return 401. Preflight OPTIONS must allow the deployed origin and return no records. Check AWS Settings → Billing for project usage. Scheduled jobs run even when no browser is open.

### National watch and dispatch recovery

The hourly NationalForecast schedule reads Open-Meteo independently of dispatch. It stores eight forecast hours per city in groups of 16 under AREA#_global#weather. The watch joins this with the city registry and operational summaries. Missing or two-hour-old weather is unknown. Cities without operations remain searchable. The alert count is separate from coverage. To refresh after a release, invoke ScheduledFunction with `{"action":"national"}` and compare `/areas?view=surge` with `/areas`.

Ordinary commits use one transaction. Large commits first persist a compressed plan and negative revision together, then advance a conditional cursor with each batch. The final transaction publishes both projections and the new revision and deletes the plan. A reader or the DynamoDB stream can finish an interrupted plan. Check the stream failure queue and retry via DynamoStore.stable_head(area) if a revision remains negative. Never delete journal rows manually or roll back to a reader without journal support while a journal exists. Use the store for operational reads because raw table scans may see intermediate records.

### Concurrent writes and migration

Live commands load collections on first access. They validate version counters for the records used by the command. A lookup checks its stripe, including a lookup that finds nothing. A full scan checks all stripes in that collection to protect decisions based on absence. Updates to policy, zone definitions and metadata advance every copy of the corresponding read counter. Disjoint commands can commit from the same city snapshot. Stock changes, runner slots and single-use handoffs still reject stale versions.

The first write to an existing city upgrades its manifest and publishes partitioned impact, surge and scheduling summaries in the same commit. The reader also understands the previous layout. During deployment keep all writers on compatible code. After the first migration an older city-only writer is unsafe. Roll forward with partition-aware code or restore to an isolated table using point-in-time recovery before changing readers. Keep the hash function, stripe counts and shared-counter replication stable until an explicit migration.

Only initialization, upgrades and large operations take the city-wide fence. Journal reservation advances all partition clocks before any batches run. Keep enough room in the 100-item reservation for the manifest and up to twelve compressed chunks. Each encoded change is limited to 380,000 JSON bytes and the compressed recovery plan to 3.6 MB. A journal protects publication within the application. It does not guarantee exactly-once external email delivery.

Check for rising conflict retries on busy hubs and monitor read and write capacity. Multiple records can share a stripe. Full scans intentionally see more conflicts than exact lookups. SQLite keeps a single local revision for development.


## Public judge demo

The [demo branch](https://demo.d15vrqeui11i9.amplifyapp.com/) uses a separate [SAM template](../template-judge.yaml) and stack named `aanch-judge`. The demo uses synthetic operations and simplified training handoffs. Its function has access only to its own session table and logs. It has no production data, Cognito or notification integration.

1. Build with `sam build --template-file template-judge.yaml` and deploy the built template in Mumbai under its own stack name. Set `FrontendOrigin` to the exact HTTPS demo origin without the trailing slash.
2. For the demo frontend alone, set `VITE_API_URL` to that stack's API output, `VITE_ENABLE_DEMO_AUTH=true` and `VITE_JUDGE_MODE=true`. Omit all Cognito settings. Build and upload only to the demo branch. Keep both demo flags off for production.
3. The production and demo hostnames are paired in [JudgeWelcome.tsx](../frontend/src/components/JudgeWelcome.tsx). Review both URLs if moving to another domain. Verify that a fresh visit prompts once and direct shelter and sign-in callback links bypass the dialog.
4. Each tab uses a random session ID. Restarting rotates it. A city snapshot expires 24 hours after its last write and DynamoDB TTL removes expired rows asynchronously. Sample recovery and expiry run when the War Room or runner workspace requests state. Browser session IDs are for separating exercises, not for protecting personal data.
