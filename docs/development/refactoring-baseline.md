# Refactoring baseline

This baseline supports [GeoLab issue #28](https://github.com/Rcon55/GeoLab/issues/28). It records observed behavior at commit `ded0363` and the current OpenSpec reconciliation. The checks use synthetic data. The record does not change requirements or establish a new scientific contract.

## OpenSpec and integration

| Change | Evidence and remaining work |
| --- | --- |
| `introduce-studio-shell` | [PR #20](https://github.com/Rcon55/GeoLab/pull/20) merged. The Blueprint shell and separate import route exist. |
| `introduce-dockable-workspace` | [PR #23](https://github.com/Rcon55/GeoLab/pull/23) merged with `/workspace` and a dockable view in the authenticated Query Builder. Independent panel instances and session-scoped sources are implemented. The original requirement includes split, move and drag. The current Dockview instance disables drag and the add action places a new panel in a tab group. Keep the unresolved requirements visible until the maintainer decides the supported interaction. |
| `compact-dock-charts` | [PR #24](https://github.com/Rcon55/GeoLab/pull/24) merged. Current panels have vertical resize and open as tabs. This later change does not establish that the original split and move requirements shipped. |
| `link-workspace-selection` | `ded0363` implements linked selection between workspace crossplots and tables, including session-only named color categories. Browser tests cover filtering and sorting with selection. |
| `enhance-chart-controls` | The checklist is empty even though `CurvePlot` exposes numeric coloring and the current chart code contains shared styling and scale controls. Verify each scenario against the current implementation before checking off the change. |
| Capillary quality control | [PR #27](https://github.com/Rcon55/GeoLab/pull/27) was open during the audit. Studio's current curve grouping and display baseline is independent of the proposed Python quality-control workflow. |

Canonical OpenSpec specs were empty at the audit. The subsequent sync captured 13 completed changes in seven canonical specs. A merged PR does not prove that every scenario in its original change still holds.

При итоговой сверке 25 завершённых изменений перенесены в архив, включая `enhance-chart-controls` и документационное изменение `define-project-foundation`. Канонические спецификации актуализированы. Открыты `introduce-dockable-workspace` (разделение и перемещение панелей) и `add-education-pilot` (реализация учебного пилота).

## Studio capillary curves

The current entry points are the structured Query Builder curve view and its Dockview curve panel. Generic local tables have chart and table panels. Local column mapping into the structured capillary workflow is future work.

- Axes distinguish quantity, units, method, phase and other measurement semantics. The MICP label says **reported saturation**. It makes no claim that this is water saturation.
- Grouping separates dataset, release version, experiment, branch, cycle and replicate. Within a segment, pairing uses the step ID and checks that the step index agrees. Multiple equivalent series can make a segment ambiguous.
- Missing axis values, quality exclusions, invalid values and condition mismatches are explicit. The default admits accepted and unreviewed rows. Accepted-only mode can leave too few valid pairs. A curve needs at least two eligible pairs before log-axis filtering.
- Display conversion leaves source measurements intact. Zero can be plotted on linear axes. A nonpositive value on a log axis or a missing acquisition step creates a break in the line.

[Synthetic unit tests](../../apps/web/tests/curveModel.test.mjs) exercise the grouping and plotting pipeline. The [database browser suite](../../apps/web/e2e-database/browser.spec.mjs) uses mocked responses and exercises the structured curve view and dockable curve panel. Hosted login and real datasets are outside this baseline.

## Verification

- `npm --prefix apps/web test`: 36 passed, including six curve tests.
- `npm --prefix apps/web run build`: passed.
- `npm --prefix apps/web run test:browser`: 16 passed against a preview built with the Supabase variables cleared for the suite.
- `npm exec -- playwright test --config playwright.database.config.mjs` from `apps/web`: four passed against mocked Supabase responses.
- `openspec validate --all --strict`: 16 changes passed.
