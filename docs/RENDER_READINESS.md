# Render liveness and readiness

The Sepolia HTTP service exposes two distinct health endpoints:

- `GET /healthz` is a liveness check. It returns HTTP 200 with
  `{"status":"ok"}` when the HTTP process can serve requests. It does not
  require provider credentials and does not contact Blockscout.
- `GET /readyz` is a configuration-readiness check. It returns HTTP 200 with
  `{"status":"ready"}` when a non-empty Blockscout API key was supplied to
  the server. It returns HTTP 503 with `{"status":"not_ready"}` otherwise.

Both endpoints use `Cache-Control: no-store` and do not disclose credentials,
environment variable names, provider responses, or connection details.

## Scope and limitations

Readiness currently validates required Blockscout credential configuration
only. It does not perform a live provider request and does not claim that
Blockscout is reachable. A future shared rate-limit storage dependency must be
added to readiness only after that storage is selected and wired into the
Render deployment. Until then, do not interpret `/readyz` as a full
end-to-end provider health check.
