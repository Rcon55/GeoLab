# GeoLab Research

Research is a planned product for reproducible scientific work with notebooks. A user can open a worked example, examine the methods and intermediate results, modify the workflow, and save a local copy. Curated examples should credit their sources and document dataset versions, model versions, and execution requirements.

## Contracts and ownership

- Notebooks call Core's supported Python interface to load versioned public datasets and local inputs, use scientific data tools, and run models. Core owns the shared scientific contracts for units, identifiers and provenance.
- Research owns notebook documents, execution environments and reproducibility metadata. A notebook may reference a public release or local inputs. Studio workspace layout and state belong to Studio.
- Local notebook execution and files stay on the user's device. Shared storage is for explicitly published notebooks. The publication workflow must review the notebook, saved outputs, metadata and any attached data for permissions, private information and credentials under [data policy](../../DATA_POLICY.md).

## Planned milestones

1. Prove the scientific interface with one locally executed notebook using synthetic data and a versioned public release.
2. Publish a curated example with documented rights and reproducible inputs, then verify that a user can make and rerun a local copy.
3. Specify user publication and shared storage separately, including artifact validation, visibility and removal.

Notebook format, runtime, distribution mechanism and shared storage provider remain open for their respective changes.
