# Database design

`prisma/schema.prisma` defines the relational model. Supabase owns authentication credentials; the `User` row and `UserRoleGrant` rows provide trusted FARMSETU authorization. Sellers, products, carts, parent orders, per-seller orders, payments, refunds, delivery, settlements, audit events, and the financial ledger are relationally modeled.

Money is stored as integer paise. Order items and address snapshots preserve checkout-time details. Product stock is decremented in the serializable checkout transaction. Each order reservation has a 20-minute `reservedUntil` and a one-time `inventoryReleasedAt`; expiry cancels the unpaid order and restores stock inside one transaction. Late captures are tracked and refunded rather than fulfilled from released stock.

The initial migration is checked in at `prisma/migrations/20261201000000_init/migration.sql` and statically matches the current schema. It has not been applied to PostgreSQL in this workspace. Before deploying a migration, back up the database and verify a restore path. Prisma migration history is forward-only here; use a reviewed corrective migration or a verified database restore rather than resetting a shared database.
