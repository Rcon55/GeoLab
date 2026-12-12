## Decisions
Use a React context, an English source message catalog, and a Russian dictionary. The top bar offers both languages. Use a saved preference, or the browser's preferred language if no choice has been made. Fall back to English for unknown messages. Translate metadata labels in the presentation layer and retain original data values and code identifiers. Document language follows the selection, including detached chart windows.

## Rollback
Revert the UI change. The browser preference has no effect without the localization provider.
