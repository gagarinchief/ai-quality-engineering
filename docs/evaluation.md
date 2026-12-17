# Evaluation guide

## Holdout comparison

The [collection log](collection.md) records the protocol amendment. The ten [rules](../benchmark/holdout.json) and [fault rubrics](../benchmark/holdout-oracles.json) use a separate set of variants. The new H11 occupies the withdrawn H02 slot. Each model and workflow gets the same ten requirements. Only valid submissions are executed. Invalid outputs remain in the denominator.

The design check maps the independently specified steps to a business vocabulary. Starting state, ordered actions including repetitions, and the complete set of final facts must match. This does not evaluate arbitrary prose. A plan with a correct HTTP code and a missing count fails even if the program catches a defect.

**Example from HO-03.** The paired Coder program asserts HTTP 422 and one line. The mutant drops the line, so the line-count assertion fails. It earns no targeted detection because the required pliers quantity assertion is missing. This stricter metric differs from counting every failing mutant as killed.

The [controls](../src/study.ts) exercise five isolated mistakes. HO-01 changes the setup, HO-11 omits an action, HO-03 omits a fact, HO-04 drops a required assertion and HO-09 skips the repeated edit. All five programs still pass on the clean store. The other five candidates remain intact. CI also runs a complete positive batch.

Run `npm run compare` to validate all saved decisions and spec hashes. The result file lists requirement ID, executable, correct design, covered program, stable, detected and accepted in that order. The command exits with 2 for incomplete evidence, execution errors or changed outcomes. A live comparison exits with 1 on any rejected batch. Per-call token counts are from Ollama. Timing includes model loading and caching. Missing measurements are displayed as N/A.

## Development benchmark

### What counts as a detection?

Every [requirement](../benchmark/requirements.json) has one designated fault. The [HTTP service](../sandbox/store.ts) activates a single rule change for each mutant. Playwright runs the entire suite against each one, always starting with a fresh store. A row is a generated test. A column is a service variant.

| ID | Deliberate change | Required observation on the correct store → mutant |
| --- | --- | --- |
| M01 | Drop a unit on first add | Pliers 2 → 1 |
| M02 | Overwrite quantity on repeat add | Pliers 3 → 1 |
| M03 | Add the new quantity to the previous value on edit | Pliers 4 → 6 |
| M04 | Clear every line when one is removed | Cutters 1 → 0 |
| M05 | Report success for zero units | HTTP 422 → 200 |
| M06 | Report success for a fractional quantity | HTTP 422 → 200 |
| M07 | Allow two hammers on the first add | Hammers 0 → 2 |
| M08 | Allow another hammer in a second request | Hammers 1 → 2 |
| M09 | Save a rejected quantity edit | Hammers 1 → 2 |
| M10 | Share the first shopper's items with a second cart | Pliers in second cart 0 → 2 |

**RQ-09 is a useful diagnostic.** Both implementations return HTTP 400. Only a follow-up read exposes that M09 changed the quantity. A test checking just the HTTP status stays green on both. Inspect [the generated instructions](../recordings/reference/RQ-09.json) and compare the baseline and M09 observations in the report.

## Decision procedure

The [gate](../src/gate.ts) requires every candidate to satisfy all of the following conditions.

- The plan's Then field contains exactly the expected HTTP status among the 2xx, 4xx and 5xx codes. This is a narrow text check. A human must still read the plan for semantic accuracy.
- The program uses the required actions in order and includes every required assertion. Extra supported assertions are allowed if they pass on the baseline. Equivalent action sequences outside the rubric may be rejected.
- Both baseline runs pass with identical observations. No retries are allowed. Two samples can reveal instability but cannot establish long-term reliability.
- The designated mutant produces a Playwright assertion failure with the expected field, correct baseline expectation and known faulty value. A different failure on another mutant is shown for diagnosis and earns no extra credit.
- There are no execution errors. The host rejects missing, duplicated, unknown or inconsistent evidence. The [reporter](../sandbox/reporter.cjs) distinguishes assertion mismatches from runner errors.

Targeted detection rate is the number of designated pairs with qualifying evidence divided by ten. Accepted cases must also pass the design and coverage checks. These are deliberately seeded business faults. This experiment measures performance on ten known rules used to refine the prompts. It does not estimate a general model success rate.

Toolshop mode checks plan, program and one real API run for each requirement. There is no mutation score in that mode.

## Boundaries and evidence

- The [agents](../src/agents.ts) receive the requirement and, for automation, the design. Neither receives the oracle, variant list, execution results or access to tools. The same local model handles both roles. Independence comes from a separate deterministic evaluator.
- JSON Schema constrains generation. Zod checks the output, including list lengths, before compilation. Only known operations, fields, values and validated IDs become TypeScript. Free text remains data. The runner is intended for compiler-produced specs only.
- The runner receives source via stdin. The benchmark container has no external network, host mounts or model credentials. It runs as a non-root user with a read-only filesystem, a temporary working directory, dropped capabilities, CPU, memory, process and time limits. Toolshop mode explicitly attaches to the disposable store's Docker network to reach the API.
- Each recording contains the model tag, timestamp, prompt and requirement fingerprint, plan, program, latency and token counts. The fingerprint detects prompt or requirement drift. It does not authenticate the recording. The experiment keeps [earlier prompts](../recordings/early/prompts.json) separate from the current ones.
- The dashboard and JSON include the SHA-256 of each generated spec. Recorded generation times and token counts describe the original model calls. Sandbox duration is measured again on each replay. No token cost estimate is inferred.

## Reproducing a decision

Run `npm run evaluate` after building the image. Compare `runs/offline/early.spec.ts` with `reference.spec.ts`. For RQ-08 the earlier spec performed only one add, so both correct and faulty stores returned success. The later spec performed the second add and exposed the defect. Inspect the corresponding rows in `report.json` under `batches[].cases[]`.

| Evaluator exit | Meaning |
| --- | --- |
| 0 | All required checks passed, including the expected negative control in offline mode |
| 1 | A complete primary evaluation was rejected |
| 2 | Evaluation failed, evidence was invalid or the negative control changed unexpectedly |

If live generation stops early, the missing completion marker prevents replay of a mixed batch. Check the command output before retrying. For evaluation errors, inspect `failure.json` when available. Rebuild the image after changing the sandbox, companion files or npm dependencies.

Before promoting a new recording, review the design, source diff and raw observations. Review changes to requirements, prompts, fault implementations and scoring rules independently. Keep the negative control so that a weaker gate cannot appear to improve the model.
