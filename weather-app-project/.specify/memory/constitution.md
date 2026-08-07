<!--
Sync Impact Report
- Version change: 1.0.0 → 1.1.0
- Modified principles:
  - III. Application Code Only (Infra Out of Scope)
    → III. Application and Infrastructure Are Separately Tracked
- Modified sections:
  - Technology & Hosting Constraints (infra location corrected: `infra/` is in-repo)
- Added sections: none
- Removed sections: none
- Reason: The original Principle III declared infrastructure out of scope "until infra work is
  deliberately brought in as its own tracked effort". That condition has since been met — infra
  now lives in `infra/` in this repository, with its own README, CLAUDE.md and CI checks — but
  the text was never updated, and Technology & Hosting Constraints still asserted infra was
  "tracked outside this repository", which had become false. Surfaced by the 006-city-search
  analysis (finding C1), where a one-line CSP change was forced to log as a violation despite
  being exactly the tracked-effort case the principle already carved out.
- Classified MINOR, not MAJOR: the principle is not removed or reversed. Its anti-coupling rule
  is unchanged and, if anything, sharper; only the precondition it always contained is now
  recognised as satisfied.
- Templates requiring updates:
  - .specify/templates/plan-template.md ✅ no principle-specific references found
  - .specify/templates/spec-template.md ✅ no principle-specific references found
  - .specify/templates/tasks-template.md ✅ no principle-specific references found
- Downstream artifacts updated:
  - specs/006-city-search/plan.md — Constitution Check row III, Complexity Tracking reframed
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

### III. Application and Infrastructure Are Separately Tracked
This repository holds both the application source (`weather-app-project/`) and the
infrastructure that hosts it (`infra/`). They are developed as **separate tracked efforts with
separate conventions**: application features go through the Spec Kit workflow; infrastructure
changes go through Terraform plan-and-review with decisions recorded in `infra/README.md`, and
are NOT Spec Kit-managed.

Application code MUST NOT take on infra-specific dependencies — IaC templates, cloud SDKs wired
into app logic, or deployment scripts under `public/`. The application MUST remain runnable and
testable with no cloud account.

A feature MAY require an infrastructure change. When it does, the plan MUST name it explicitly,
and it MUST ship as its own commit under the infra conventions rather than inside a feature PR.
A deployment prerequisite is not a code dependency.

**Rationale**: The separation that matters is coupling, not location. Infrastructure lived
outside this repository when this principle was written; it now lives in `infra/` as its own
tracked effort — which is the condition the original principle itself named for infra work
being in bounds. Keeping the two efforts distinct preserves the ability to change hosting
without touching the application, while acknowledging that a static site's CSP and the API
hosts it calls are genuinely coupled facts.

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
deployability. Actual AWS provisioning, IaC, and deployment configuration live in `infra/` and
are tracked outside this repository's *feature-development* workflow — they are not Spec
Kit-managed (see Principle III).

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

**Version**: 1.1.0 | **Ratified**: 2026-07-31 | **Last Amended**: 2026-08-07
