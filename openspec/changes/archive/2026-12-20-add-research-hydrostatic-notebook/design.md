# Design

## Context

The native Core hydrostatic function already has a synthetic reference case. Research currently has setup notes without a working notebook.

## Goals / Non-Goals

Make the example readable, editable and executable locally. Keep package installation separate from notebook execution. Public datasets and shared notebook storage are outside this change.

## Decisions

- Use a standard Jupyter notebook for the first example. The notebook can be opened by compatible editors, and NBClient can replay it from a terminal. This is a format choice for the example. Other notebook runtimes remain open.
- Manage a separate Research environment with uv, a transitive lock, and a relative editable dependency on the checked-out Core. Keep Jupyter packages out of the Core project. Document the tested Python version and record Python and Core versions in the notebook output.
- Use the analytical reference of 19,613.3 Pa at 10 m and 200 kg/m³ and check it against the Core result with an absolute tolerance of 0.000001 Pa. Use an independent expected value and a synthetic zero-height reference. State the pressure sign and assumptions and label the inputs as synthetic.

## Risks / Trade-offs

- A notebook editor may select a different kernel. Document the terminal replay and the interpreter path for editors.
- The installed Core package version may be shared by multiple revisions. Record the checkout revision alongside the run when reproducing scientific results.
