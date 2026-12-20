## Context

Studio already has local import, a dockable workspace and a public data integration. Workspace persistence and notebook workflows are future capabilities. The Python core, browser app and database already live in one repository.

## Goals / Non-Goals

Record dependency direction, product and data ownership, and where maintainers and agents find the status of work. This change introduces no product runtime or data format.

## Decisions

- Use strategic DDD within the existing modular monorepo. Keep scientific contracts and pure calculations independent of Studio state, notebooks and storage. Organize workflow and UI code around the product that owns it. Introduce dependencies and module boundaries incrementally as features cross them.
- Core owns scientific models, data tools and contracts. Studio owns single-user local projects and the graphical UI and calls Core through a local browser adapter. Research owns the library of examples and user notebook workflows and calls Core through its Python interface. Keep notebook publication separate from local execution and Studio project files.
- Put durable architecture in the architecture overview and the product pages. Keep agent rules concise. Use GitHub Issues for backlog and priority, OpenSpec for requirements and verification checklists, and pull requests for review and evidence. An additional task database would duplicate the existing workflow.

## Risks / Trade-offs

- Target architecture could be mistaken for current functionality. Label roadmap items and planned workflows explicitly.
- Extracting modules ahead of use could create unnecessary abstractions. Define only the interface needed by each change.
- Portable artifacts can carry private data through exports or notebook outputs. Specify explicit file handling, publication review and failure recovery in the corresponding product changes.

## Migration Plan

Update the documentation and OpenSpec context in one branch. Leave existing changes, runtime, data and CI intact. A revert rolls back the documentation and configuration.
