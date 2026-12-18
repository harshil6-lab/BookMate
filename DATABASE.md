# Database scope

The health endpoint uses no storage. The browser prototype keeps its existing demo data and draft behavior. This phase introduces no database schema or migration.

Before implementing rental persistence, document access patterns for listing queries, participant rental history, and overlapping reservations. Use existing pure TypeScript rental transitions for business rules and enforce write-time concurrency with the repository.
