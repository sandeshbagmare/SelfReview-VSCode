# T-006 large-capture performance evidence — 2026-12-02

## Scope and status

The existing unchanged test `tests/unit/git/performance.test.ts` covers 300 changed files plus one 5,000-line file and requires the `getDiff` capture to complete in under 2,000 ms. This gate is **BLOCKED**: two legitimate observations on the same candidate disagree, and the direct test failed.

## Measurements

| Run | Method | Elapsed | Output assertions | Result |
| --- | --- | ---: | --- | --- |
| One-shot profile | Separate process, transparent forwarding `GitRunner`, one `getDiff`, fixture/discovery outside timer | 1,691.891 ms | 301 files; 5,000 additions and deletions | Under 2,000 ms, profile only |
| `02-t006-capture-budget-14` | Existing Vitest performance test, single file, serial worker | 3,656.3078 ms | Test failed only at unchanged `< 2000` assertion | **FAIL** |

The direct test is the gate and remains red. The faster profiling observation is not used to negate it. Conversely, no conclusion that normal product runs always exceed the budget is justified from one sample per harness.

## Profile details

- Candidate HEAD: `2c59ec32293701016ba0b129dbdbba936363b6d2`.
- Runtime: Windows 10.0.26300, Node 24.22.3, pinned npm 11.20.0; lock SHA-256 `f20d0074eda585598ad9c5d457ffeddaa9e7a265e841363aa99bd1cb6a562904`.
- Harness: `C:/Users/bagma/AppData/Local/Temp/opencode/t006-profile-20261202/run-profile.mjs`, SHA-256 `ac622348cffec29d77298332a7387201a8888466d0653688b6abfa186f272e59`.
- Result: `C:/Users/bagma/AppData/Local/Temp/opencode/t006-profile-20261202/profile.json`, SHA-256 `a9631b0457a65269afac8862188396e1e850ba5d5861e7d42be639b141e6dbba`.
- The profile measured 16 Git calls, 1,530.888 ms union time and 161.003 ms residual. It records only safe command categories, byte counts and timings; no paths, arguments, environment or content.
- Direct-test run record: `C:/Users/bagma/Documents/SelfReview-VSCode/evidence/execution-20261201/02-t006-capture-budget-14/`, result SHA-256 `ebd8f16fcf94fe2a2cb4871e990fde4b3d2be6e69ee1920fb71c6739a585e137`.

## Follow-up

Diagnose the harness discrepancy before any product tuning: preserve both observations, instrument the exact Vitest timing boundary with the safe forwarding-runner method, and compare only equivalent one-capture runs on a controlled machine. Do not weaken the assertion, raise a timeout, or repeatedly run until a passing sample appears. No optimization is authorized by these measurements alone.
