# Validation and measurement boundaries

The public demo uses browser-only story logic. The S3 integration example has protocol tests; no S3 inference benchmark has been performed.

Regression tests cover story endings, isolated accounts, quotas, single-use session claims, long-call token expiry, no forced disconnect at 60 seconds, delayed RTC readiness, continued messaging after completion, cancellation cleanup and the reviewed S3 message mapping. Run the suite to obtain the current count; prior production changes passed 37 tests before two S3 mapping tests were added.

## Suggested S3 evaluation

Use an authorized portrait and a documented S3 variant/GPU setup. Record setup time, text TTFT, audio TTFT, first decoded video frame and end-to-end playback separately. Test at least five dialogue rounds including one after the final story goal. Test interrupt, mic stop/resume, explicit session end, idle and moderation paths. Report sample size and failures instead of a single average.

## Community export verification · 2026-12-07

The independent community source package built successfully and passed **39/39** tests, including two S3 protocol-mapping tests. Tests used synthetic identities, an isolated temporary PostgreSQL database and mocked provider services. Browser QA completed a six-goal Lin Zhi story, unlocked the title, restored progress after reload, and verified local draft copying and separate upstream/app feedback links. No production accounts or S3 inference were used in these checks.

Local account tests use a single-connection PGlite fallback, which has one backend and cannot isolate concurrent socket transactions. CI runs the account concurrency test with four connections against a dedicated PostgreSQL 16 service, creating and removing a unique test schema. Provider calls remain mocked.
