## Design
App state owns parsed local tables and authenticated release references. Explorer lazily reads releases through the existing bounded, read-only query. Data loaded for a release is scoped to the active session. Local tables retain their decimal convention and per-import row identity. Import retains its preview and reviewed export workflow.

Each selection has an ID, source reference, name and independent filters. Filters are typed and combined with AND. Category values are combined with OR. Overlay axes map independently per selection to an explicitly shared quantity and canonical unit. The projected chart table retains source and record identifiers. Existing same-sample scalar pairing remains the only database pairing path in Explorer. Database Browser still offers curve analysis.

Local data and filters live in memory. A refresh clears them. Existing URLs and storage formats require no migration. Validation and browser checks cover source handoff, failure states and selection scope.
