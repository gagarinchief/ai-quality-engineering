# Holdout protocol · 1.1

Frozen before collecting the first holdout responses. The commit containing this protocol contains the prompts, semantic vocabulary, schemas, generation options, scoring, ten tasks, ten designated defects and sandbox. Neither experimental prompt includes any worked holdout examples. No model receives the oracles or test results.

## Question

For a fixed cart instruction set, does a separate planning call improve accepted tests relative to one call that emits both a plan and a program? Compare each model to itself first. Both must produce both outputs.

| Ollama model      | Local digest at collection                                       | Modes        |
| ----------------- | ---------------------------------------------------------------- | ------------ |
| qwen2.5:14b       | 7cdf5a0187d5c58cc5d369b255592f7841d1c4696d45a8c8a9489440385b22f6 | single, pair |
| qwen2.5-coder:14b | 3028237cc8c52fea4e77185d72cc997b2e90392791f7c82fe1c71995d56e642d | single, pair |

One sample per cell and task, temperature 0, seed 42. A single call has up to 640 output tokens. A pair has up to 320 per call, with the original rule and plan passed into automation. General runs first, then Coder. Alternate which mode goes first by task. No selection among completions. A failed collection must be disclosed. A partial batch cannot be scored as complete.

## Scoring and reporting

- Primary measure is accepted cases out of ten. Acceptance requires a correct plan, required actions and assertions, identical passing observations on two clean stores, the assigned defect detected on the expected field and value, and no execution errors.
- Score the structured plan separately. Given must be empty, When must preserve ordered operations including repeats, Then must match the complete set of stated facts regardless of order. An omitted or invented fact fails the plan. This is a bounded semantic check within the cart vocabulary.
- Also report design accuracy, program coverage, stable tests, targeted detections, tokens and wall time per batch. Timing includes loading and caching. It is descriptive only.
- Each batch runs 120 tests. Count only the ten designated pairs. A valid rejection is a reported outcome. Incomplete evidence, schema violations and harness errors fail the experiment.
- Check every defect with a hand-authored reference and require five defective controls to be rejected separately from the model scores.
- The development corpus is RQ-01 through RQ-10. HO-01 through HO-10 are new combinations and faults in the same cart domain. Freeze results after first measurement. Any tuning on these public tasks turns them into regression cases. A future generalization claim needs another split.
