# Contributing

Check GitHub Issues, active OpenSpec changes and open PRs for related work. Use an issue for an item that needs prioritization or follow-up. Substantive changes follow the [OpenSpec workflow](docs/development/openspec.md) and [agent rules](AGENTS.md). Propose, review scope, implement in a feature branch, verify, submit a focused PR, and archive after acceptance. Small fixes without a behavior change can use a focused PR alone.

Scientific changes require source references, assumptions, unit conventions, validation and a reproducible example. Data contributions require a source manifest and documented permission under DATA_POLICY.md. Never upload employer or confidential information.

Новые задачи GitHub, описания PR и документацию пишите в первую очередь на русском. При добавлении перевода укажите исходный документ и версию. Для пользовательских текстов используйте каталог переводов и проверяйте переключение языка в затронутом сценарии. [Правила локализации Studio](docs/architecture/studio.md#локализация)

Keep shared contributor and agent rules in the repository. Keep personal model choices, account connections, local permissions and experimental profiles in your local Codex settings. Store credentials in a secret store. The shared [Codex configuration](.codex/config.toml) sets the project instruction size limit.

## Лицензия правок

Отправляя правку в любую часть GeoLab, включая Studio в `apps/web`, вы предоставляете её под [Apache-2.0](LICENSE). Сама Studio распространяется под [PolyForm Noncommercial](apps/web/LICENSE), и ваша правка может войти также в её коммерческую версию. Авторские права остаются у вас. Границы лицензий описаны в [LICENSING.md](LICENSING.md).

Отправляйте только то, на что у вас есть права. Если код написан по работе, сначала получите согласие работодателя. Подтвердите это строкой `Signed-off-by` в каждом коммите (`git commit -s`) по правилам [Developer Certificate of Origin](https://developercertificate.org/).

## Data contributions

Data contributions are governed separately and must not be attached to public issues or pull requests unless explicitly cleared for public release. See the proposed [data contribution workflow](docs/architecture/data-contributions.md).
