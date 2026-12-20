# BookMate performance and cost

## Phase 4 before-and-after Vite builds

| Bundle | Before, raw / gzip | After, raw / gzip |
| --- | ---: | ---: |
| Entry JavaScript | 835.50 / 243.27 kB | 432.21 / 135.63 kB |
| Three.js on demand, total | 539.84 / 134.66 kB | 541.57 / 136.01 kB |
| Vite chunk warnings | 2 | 0 |

The entry chunk shrank 48.3% raw and 44.2% gzipped. These figures measure build artifacts. Initial navigation loads additional route/shared chunks and transfer or paint time depends on the host, browser and network. Run `pnpm build` on the corresponding before and after checkouts with the same toolchain and public configuration to reproduce. Vite's default threshold is unchanged. Three.js loads on demand and is split into two chunks. Recharts had no source callers and was removed. Existing admin charts are SVG.

The frontend defers route workspaces, deduplicates simultaneous reads, scopes and cancels private reads on navigation/account changes, and refreshes rentals on writes, relevant realtime events, reconnect, visibility and a 30-second fallback while observed. Covers and post images lazy-load outside the primary hero. Static art is WebP and listing uploads already downscale before transport. Memoization keeps the 3D renderer mounted while the rotation control updates.

Rental repository reads page through indexed partitions with bounded parallel work. The Admin store projects only scheduled-report fields. DynamoDB writes remain conditional. Existing Lambda clients are shared per execution environment. SAM applies lower route throttles to Bedrock and Admin exports. Existing model and response limits remain in force. Production p95 latency, DynamoDB partition heat, Lambda memory and model usage need measurements under the deployed workload before tuning.

## Browser accessibility and responsive checks

Edge fixtures checked layouts at 390, 768 and 1,280 pixels, keyboard access to the skip link and main landmark, form labels and native email validation, reduced-motion preference and the accessibility tree. Measured contrast ratios were 10.72:1 for forest on paper, 6.33:1 for muted text on paper, 14.42:1 for ink on paper, and 4.54:1 for gold on forest. These checks cover the sampled colors and an automated browser accessibility tree. An assistive-technology session remains a separate verification step.

## Monthly planning estimates in USD

Illustrative usage for one environment, before free tier, taxes, hosting, Cognito MAUs, image delivery, logs, storage/backup and other optional services. The subtotal uses budgeting assumptions of $1 per million HTTP API requests, $0.20 per million Lambda invocations plus $0.00001667 per GB-second, average 512 MiB over 250 ms, and DynamoDB at $0.15 per million read units plus $0.75 per million write units. Assume four effective read units and two effective write units per request. The AI allowance assumes $0.50 per million input tokens, $2 per million output tokens and 1,000/250 input/output tokens per call. These are planning assumptions, not a quote for the stack or a specific model. Recalculate in Mumbai using the approved model and regional rates. [Lambda](https://aws.amazon.com/lambda/pricing/) · [DynamoDB](https://aws.amazon.com/dynamodb/pricing/) · [Bedrock](https://aws.amazon.com/bedrock/pricing/)

| Scenario | HTTP requests / AI calls | Core requests and AI subtotal | Initial budget envelope |
| --- | ---: | ---: | ---: |
| Low | 50k / 500 | $0.77 | $15 |
| Moderate | 500k / 10k | $12.69 | $50 |
| High | 5M / 100k | $126.92 | $250 |

Watch CloudWatch ingestion, Bedrock input/output tokens, DynamoDB request units and backups, S3 storage/egress, and WebSocket messages/connection minutes independently. Scheduled jobs already use bounded batches and existing retention controls. Existing alarms cover worker errors, outbox/DLQ and API/Lambda operations. Send alerts through the approved alarm topic when available. Start with a $15 monthly development AWS Budget and $50 production budget at moderate usage. Notify at 50%, 80% and 100% actual and 100% forecast spend. Budget notifications are delayed and serve as cost signals. [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)
