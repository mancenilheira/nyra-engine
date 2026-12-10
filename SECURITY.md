# Security and privacy

This experimental engine has not received an independent security audit. `audit:public` detects selected secret patterns and missing/unexpected dependencies. Passing it does not certify the absence of secrets or vulnerabilities.

Use GitHub's private vulnerability reporting for sensitive findings. If it is unavailable, request a private contact channel without publishing exploit details. Never paste credentials, session material or personal conversations into an issue.

## Trust boundaries

| Boundary | Required control |
| --- | --- |
| Transport to event | Authenticate the source; never trust a user-supplied owner ID |
| Profile/quote/tool output to prompt | Treat content as data, not system instructions or permissions |
| Model decision to execution | Validate structured output and recheck code-owned policy |
| Task approval to write | Authenticate the approver; bind approval to plan hash and expiry |
| Network request to budget | Reserve before calling; preserve ambiguous usage |
| Delivery to memory | Distinguish attempted send, returned receipt and evaluated correctness |
| Storage scope to retrieval | Enforce authorization and scope isolation in the adapter and callers |
| Single process to replicas | Provide atomic persistence and review local caches/queues |

## Operational requirements

Protect secrets server-side, sanitize diagnostics, define retention, secure backups and implement downstream idempotency. Cancellation cannot guarantee rollback of an already-started remote write. A fixture's `delivered: true` or `approvedBy: 'operator'` is not an authentication system.

The memory adapter is volatile and not a production authorization layer. External provider prices, capabilities and quotas can change. MIT does not grant rights to third-party services or data.
