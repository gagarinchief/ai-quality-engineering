# AI Quality Engineering

[Model comparison](#one-agent-or-two) · [Run the benchmark](#run-the-benchmark) · [Evaluate a live model](#evaluate-a-live-model) · [Test on Toolshop](#test-on-toolshop) · [Scoring rules](docs/evaluation.md) · [CI runs](https://github.com/gagarinchief/ai-quality-engineering/actions/workflows/evaluation.yml)

**Would you merge an AI-generated test that passes twice and still misses the bug?** This project measures whether AI agents produce Playwright tests that detect specific defects in a shopping cart. A separate TypeScript quality gate makes the decision using observed HTTP responses and cart contents.

## One agent or two?

On ten [holdout cart requirements](benchmark/holdout.json), a separate planning call helped Qwen Coder in this run. The same change hurt the general model. Each cell has one sample per task. The gate rejected every batch because at least one case failed.

| Ollama model | Agents | Accepted | Targeted detections | Valid plan and submission | Program coverage | Stable tests | Invalid submissions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| qwen2.5:14b | 1 | 4 | 6 | 5 | 4 | 6 | 2 |
| qwen2.5:14b | 2 | 0 | 0 | 0 | 0 | 0 | 10 |
| qwen2.5-coder:14b | 1 | 2 | 2 | 2 | 2 | 4 | 6 |
| qwen2.5-coder:14b | 2 | 6 | 6 | 6 | 6 | 7 | 0 |

**What happened to the general model?** All ten paired submissions failed validation before execution. [One response](recordings/study/general-pair/HO-03.json) illustrates the failure. Invalid submissions score zero. Every executable test ran twice on clean stores and once per mutant. The 22 executable submissions produced 264 runs. Calibration adds another 240 runs.

![Four model and workflow combinations with the HO-03 quantity check selected](docs/comparison.png)

The [protocol](benchmark/protocol.md) specifies budgets and scoring. The [collection log](docs/collection.md) documents a failed first collection, incomplete timing for one case and replacement of a requirement that the vocabulary could not express. Results are exploratory. Use a fresh split after tuning on these public tasks.

## Development benchmark

The original ten tasks were used for prompt tuning and retain their original HTTP-only plan check. The new comparison uses structured Given, ordered When actions and complete Then facts. Scores across the two experiments are not directly comparable.

In [RQ-08](recordings/early/RQ-08.json), the first test added a hammer and checked that one was present. It passed on both the correct store and a faulty store that lets shoppers buy two. The [revised test](recordings/reference/RQ-08.json) attempts the second add, expects HTTP 400 and reads the cart again. It catches the defect.

| Recorded run · qwen2.5-coder:14b | Stable on baseline | Correct status in plan | Actions and assertions covered | Target defects detected | Accepted | Gate |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Earlier prompts | 10/10 | 6/10 | 9/10 | 9/10 | 6/10 | REJECT |
| Reference prompts | 10/10 | 10/10 | 10/10 | 10/10 | 10/10 | PASS |

![Earlier prompt results showing the undetected duplicate hammer defect, its generated code and the observed responses](docs/dashboard.png)

## Run the benchmark

Use Node.js 24, npm and Docker with Linux containers. The initial install and image build download dependencies. Replay runs locally with the checked-in responses and needs no API key, browser install, model or second repository.

```sh
npm ci
npm run check
npm test
npm run image
npm run evaluate
npm run compare
```

Open `runs/comparison/index.html` and select **HO-03**. Switch between models and workflows to compare the same requirement. Inspect the scoring rubric, the invalid output or the compiled source and the baseline and mutant observations. The `controls.json` file contains all calibration evidence.

Open `runs/offline/index.html` in a browser. Switch to **Earlier prompts**, select **Rejected**, and inspect **RQ-08**. Switch back to **Reference** and select the same row. The dashboard shows the changed actions, response, resulting quantity and gate decision. The JSON report and both generated specs sit beside the HTML file.

The two batches each run 10 tests across two baseline runs and ten single-defect variants. That gives **240 Playwright executions**. CI requires the reference to pass and the earlier prompts to reproduce the known failures. This negative control detects a gate that silently accepts weak tests.

## How it works

1. **Test design agent** reads one [business requirement](benchmark/requirements.json) and returns a Given/When/Then plan.
2. **Automation agent** reads the rule and plan, then returns typed steps and assertions. Both roles use Ollama structured outputs and strict [Zod schemas](src/domain.ts).
3. **Compiler and runner** translate the allowed instructions into [Playwright TypeScript](src/compiler.ts), type-check the generated spec and execute it inside a disposable Docker container. Each test gets a fresh cart and an isolated HTTP store.
4. **Independent quality gate** checks the execution evidence against a [separately specified rubric](benchmark/oracles.json) that is never sent to the model. A timeout, broken fixture or unrelated assertion cannot earn detection credit.
5. **Reviewer** inspects the generated spec, measurements and failures before adopting a test. No test is automatically merged into the companion suite.

See the [evaluation guide](docs/evaluation.md) for all ten defects, trust boundaries, exit codes and limitations.

## Evaluate a live model

Start a local Ollama server on `127.0.0.1:11434`. After the setup above, run the following.

```sh
ollama pull qwen2.5-coder:14b
npm run live
```

This makes 20 sequential model calls and runs 120 Playwright checks. Set `OLLAMA_MODEL` to try another installed model that supports structured responses. Inspect `runs/live/index.html`, individual responses, token counts, elapsed times and `live.spec.ts`. A live run can fail the gate. The tracked recordings remain unchanged.

For separate generation and evaluation use `npm run record` followed by `npm run evaluate -- --live`. The latter replays the last complete local batch without calling Ollama again.

### Collect a new comparison

Install both models listed in the table above in Ollama, then run `npm run compare:live`. Each single-agent call returns both artifacts. In paired mode the automation call gets the plan and the original rule. Both use the same constrained vocabulary and up to 640 output tokens in total. The study makes up to 60 calls. Open `runs/study/index.html`. A rejection returns exit code 1. To replay a completed local collection without further model calls use `npm run compare -- --live`.

## Test on Toolshop

The [Playwright e-commerce framework](https://github.com/gagarinchief/playwright-ecommerce-framework) covers browser journeys, API contracts, SQL and Kafka CDC. This project uses its [product and cart API clients](companion/src/api) to run generated tests against the same application. A four-file snapshot from [717cd23](https://github.com/gagarinchief/playwright-ecommerce-framework/tree/717cd234c9fee93ae66bca5b021056278c3bbfeb/src/api) keeps the default benchmark reproducible.

After building the runner, check out both projects side by side. Start here with ports 14200 and 8091 free.

```sh
npm run verify:companion
cd ../playwright-ecommerce-framework
npm run shop:up
cd ../ai-quality-engineering
npm run test:toolshop
# Open runs/toolshop/index.html
cd ../playwright-ecommerce-framework
npm run shop:down
```

The verification command compares the four files after normalizing line endings. Set `TOOLSHOP_REPO` to override the sibling directory for this check. Toolshop mode runs the ten reference tests once against the real API on the Compose network. Mutations stay in the benchmark service. The cleanup command removes the project's disposable containers and volumes, including any running integration stack.

## Continuous integration

[GitHub Actions](.github/workflows/evaluation.yml) runs static checks, gate tests, container build and offline evaluation on pull requests, pushes to `main` and manual dispatch. The comparison must accept the ten calibration tests, reject the five weakened controls and reproduce every [recorded verdict](recordings/study/outcomes.json). A passing workflow confirms reproducibility. Each model batch keeps its own gate decision.

A parallel job checks out [Toolshop at c3f8f45](https://github.com/gagarinchief/playwright-ecommerce-framework/tree/c3f8f45643857df751b037e662afd15b48849c33), verifies the client snapshot and runs the development reference against the disposable store. It needs no model credentials.

Download **agent-evaluation**, **agent-comparison** and **toolshop-generated-tests** for the three standalone dashboards, evidence and generated specs. Artifacts expire after 14 days.
