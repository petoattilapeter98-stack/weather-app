<!--
Sync Impact Report
- Version change: (none) → 1.0.0
- Modified principles: N/A (initial adoption)
- Added sections:
  - Core Principles: I. Minimal Viable First, II. Static-Site, Client-Side Architecture,
    III. Application Code Only (Infra Out of Scope), IV. Cost-Conscious by Design,
    V. Simplicity Over Abstraction
  - Technology & Hosting Constraints
  - Development Workflow
  - Governance
- Removed sections: none (template placeholders replaced)
- Templates requiring updates:
  - .specify/templates/plan-template.md ⚠ pending manual review (verify Constitution Check
    section references match these 5 principles)
  - .specify/templates/spec-template.md ✅ no principle-specific references found
  - .specify/templates/tasks-template.md ✅ no principle-specific references found
- Follow-up TODOs: none
-->

# Weather App Constitution

## Core Principles

### I. Minimal Viable First, Iterate Deliberately
Every feature starts as the smallest slice that delivers real user value; nothing is built
"just in case." Each iteration MUST be shippable on its own — no half-finished features
merged in anticipation of future work. New capabilities are added only when there is a
concrete, current need, not a speculative future one.

**Rationale**: The project intentionally begins as a minimal weather-forecast site and grows
through iteration. Building ahead of need creates maintenance cost and complexity the project
cannot yet justify.

### II. Static-Site, Client-Side Architecture
The application MUST be deliverable as static assets (HTML/CSS/JS and build output) with no
required server-side runtime or persistent backend process. Dynamic behavior (fetching
forecasts, rendering UI state) MUST run client-side or via calls to external third-party
weather APIs, not via application-owned server logic.

**Rationale**: A static, client-only architecture is what allows the cheapest possible AWS
hosting path (e.g., static object storage plus a CDN) once the project is deployed, without
provisioning or operating servers.

### III. Application Code Only (Infra Out of Scope)
This repository's active development covers application source code, build tooling, and
tests. Cloud infrastructure provisioning, deployment pipelines, and hosting configuration are
explicitly OUT of scope for day-to-day feature work in this repo until infra work is
deliberately brought in as its own tracked effort. Code MUST NOT take on infra-specific
dependencies (IaC templates, cloud SDKs wired into app logic, deployment scripts) as a
side effect of unrelated feature work.

**Rationale**: Keeping infrastructure concerns separate from application development lets the
codebase evolve independently of hosting decisions, and avoids premature coupling to a
specific AWS setup before it exists.

### IV. Cost-Conscious by Design
Technical choices MUST remain compatible with the cheapest viable AWS static-hosting model
(e.g., S3 + CloudFront-class hosting). Features MUST avoid introducing dependencies that
would force paid compute, persistent servers, or costly managed services just to run the
site. Calls to external weather-data APIs MUST be made sparingly and cacheably, since API
usage is the one recurring cost surface this project's architecture cannot fully eliminate.

**Rationale**: The stated goal is the cheapest hosting option; every architectural decision
should preserve that option rather than quietly requiring a more expensive runtime later.

### V. Simplicity Over Abstraction
Prefer the plainest solution that works. Avoid introducing frameworks, build steps, state
management libraries, or abstractions unless the current feature genuinely requires them.
Duplication of a few simple lines is preferable to a premature shared abstraction.

**Rationale**: A minimal, iterative static site stays easiest to reason about, cheapest to
host, and fastest to change when complexity is added only when earned.

## Technology & Hosting Constraints

The site MUST be buildable and runnable as static output suitable for AWS's lowest-cost
static-hosting path (object storage + CDN class services); no principle in this document
requires a specific framework or language, but any choice made MUST preserve static
deployability. Actual AWS provisioning, IaC, and deployment configuration are tracked outside
this repository's feature-development workflow (see Principle III) until that work is
explicitly scoped in.

## Development Workflow

Features are developed through the Spec Kit workflow (`/speckit-specify` → `/speckit-plan` →
`/speckit-tasks` → `/speckit-implement`), with each feature scoped to the smallest useful
increment per Principle I. Plans and tasks MUST call out any point where a change would
introduce a server-side runtime, a paid managed service, or infra-repo coupling, so it can be
weighed against Principles II–IV before implementation.

## Governance

This constitution supersedes ad hoc practice for this repository. Amendments are made by
editing this file directly: propose the change, update the affected principle(s) or
sections, bump the version per the policy below, and update the Sync Impact Report at the top
of this file.

Versioning policy (semantic versioning applied to governance):
- MAJOR: Backward-incompatible removal or redefinition of a principle.
- MINOR: A new principle or materially expanded section is added.
- PATCH: Wording, clarification, or typo fixes with no semantic change.

All feature plans and reviews SHOULD verify alignment with the Core Principles above;
deviations MUST be justified explicitly in the relevant plan's Complexity Tracking rather than
silently introduced.

**Version**: 1.0.0 | **Ratified**: 2026-07-31 | **Last Amended**: 2026-07-31
