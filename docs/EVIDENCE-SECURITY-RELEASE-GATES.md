# Evidence processing and signature release gates

Manual receipt capture is the default. A user can request optional AI extraction; the Edge Function requires a verified authenticated token with aal2, an explicit request, an approved operator configuration and an allowlisted endpoint. No provider selection or key is supplied by the browser. Unknown evidence stays unknown; credit line amounts are not converted to positive amounts. A provider error returns to manual entry. The optional UI request is not a substitute for any legally required taxpayer consent, and the operator flag does not prove compliance. Do not enable real taxpayer data processing until legal/privacy review and synthetic provider acceptance are complete.

The request-body limit and MIME header checks reduce accidental/unbounded uploads; they are not a malware scan. The audit quota check fails closed on storage errors; concurrent reservations still need an atomic database quota function. Do not claim race-proof rate limiting.

Filing authorization requires aal2 and an engagement matching the authenticated taxpayer and filing year. Notifications are restricted to assigned staff with an explicit role, and contain no taxpayer name, tax form or year. The signature write and filing status write remain two separate operations: a partial update is explicitly reported, and an atomic version-checked database RPC with idempotent recovery is still required. Do not treat this workflow as proof of IRS-compliant signature collection or as permission to transmit a return.

No migrations or Edge Functions have been deployed. No providers or paid services have been activated. Tests use synthetic inputs only.
