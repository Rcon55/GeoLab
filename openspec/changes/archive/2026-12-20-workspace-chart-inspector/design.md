# Design

The workspace owns the settings panel, its collapsed state and the selected chart ID. Mounted chart panels register a settings host keyed by their Dockview ID. React portals render the existing controls into these hosts, while each chart continues to own its settings and data. Inactive hosts remain mounted so switching charts or collapsing the panel preserves in-progress input. Table panels do not register a host.

The inspector sits beside the dock grid and stacks on narrow screens. Keeping it outside the docking system makes the restore control permanent. When the selected chart closes, the inspector displays the first available chart or an empty state.
