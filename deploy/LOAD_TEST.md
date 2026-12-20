# Project Aanch load check

[Back to the project](../README.md) · [Deployment guide](AWS.md)

The test used an isolated AWS SAM stack in Mumbai with production authorization settings, the deployed Lambda package and a fresh DynamoDB table. No production inventory, message subscriptions or user identities were used. The test stack and its Lambda log groups were removed afterwards.

## Results

Each public read wave requested the city registry three times for every national watch request. Successful reads had to return the full city count. Reports used different synthetic locations around Delhi and each successful response had to include a ticket. Latencies include response parsing and are in milliseconds. Percentiles use nearest rank and include failed attempts in the baseline.

| Baseline burst | HTTP 200 | HTTP 503 | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10 city reads | 10 | 0 | 704 | 915 | 915 |
| 20 city reads | 20 | 0 | 728 | 2,045 | 2,104 |
| 40 city reads | 33 | 7 | 1,128 | 1,335 | 2,503 |
| 100 city reads | 53 | 47 | 3,140 | 3,210 | 4,503 |
| 20 citizen reports | 10 | 10 | 41 | 496 | 603 |

The API Lambda reached 10 concurrent executions. CloudWatch recorded 64 throttles and zero function errors in the peak minute. The SAM HTTP stage configures a per-route rate of 20 requests per second with a burst of 40.

| Client retest | Completed | HTTP 429 attempts | HTTP 503 attempts | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 city reads | 20/20 | 0 | 9 | 342 | 1,014 | 1,081 |
| 100 city reads | 100/100 | 89 | 90 | 586 | 9,111 | 9,970 |
| 20 citizen reports | 20/20 | 0 | 10 | 323 | 983 | 1,069 |

The retest used the [frontend request helper](../frontend/src/services/request.ts) from Node. End-to-end latency includes backoff. The client retries 429, 502, 503 and 504 for reads and keyed anonymous pins only. It shares a single timeout across attempts. Claims, handoffs, approvals and donations remain single-attempt. The raw baseline used Python and a separate connection pool, so warm containers, network timing and client differences can affect the comparison.

The table contained 30 distinct pins, 30 deduplication keys, 30 cells and zero dispatch zones after the 10 baseline and 20 retest successes. No reports were promoted.

## Stock race

The harness loaded a single synthetic hub with one available kit, took one snapshot, and submitted claims from 100 different runner IDs using the same version. This exercises the application claim logic and conditional DynamoDB commits directly, without API Gateway or Cognito.

- One commit succeeded and 99 returned conflicts.
- The final table contained one lease, one reserved kit and zero available stock.
- The median operation took 3,838 ms, p95 took 4,352 ms and the slowest took 4,659 ms. Conflicts are expected in this test.

## Reproduce safely

Use a dedicated test project where possible. Even isolated stacks in one project share regional concurrency and billing. Run only with permission, monitor the selected Region and check AWS Settings → Billing. Use the default city registry. The load tool writes synthetic reports and stock records.

1. Deploy a fresh copy using the [SAM guide](AWS.md) with a unique name such as `aanch-load-1234abcd`, `Environment=production`, `FrontendOrigin=http://localhost:5287` and an empty OpenAQ key. The load harness only accepts names ending in eight lowercase hexadecimal digits and a localhost frontend.
2. With Python 3.12+, Node 22.18+ and authorized AWS credentials, run from the repository root.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install boto3 urllib3
export STACK=aanch-load-1234abcd
python -m scripts.load_check "$STACK"
python -m scripts.load_check "$STACK" --client
```

3. A failed burst exits nonzero. Record it before running the client retest. The first command uses a 15-second request timeout, three-second pauses between read waves, and a four-second pause before the write wave. The retest uses 3.5 seconds between waves. Run each once against fresh data for the counts above.
4. Confirm the stack name, save your measurements and remove the disposable stack using `sam delete --stack-name "$STACK" --region ap-south-1`. Check for leftover Lambda log groups and dynamically created SNS topics belonging to that stack.

## Limits

This is a single, bounded burst experiment. It does not establish sustained users per second, concurrent authenticated session capacity, third-party weather or routing throughput, email deliverability or performance on low-bandwidth phones. Retries improve completion at the cost of extra traffic and longer waits. The regional concurrency ceiling still applies.
