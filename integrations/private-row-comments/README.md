# Private row discussions (AppFlowy fork)

This directory contains a **server extension**, not an already deployed service.
The desktop/mobile client calls a private authenticated route on its configured
Cloud origin; the stock Cloud and hosted AppFlowy Cloud do not provide this
route. No page is published and no public-comment API is used.

## Install on a separate self-hosted Cloud checkout

The source is written against the exact client API revision in
`frontend/rust-lib/Cargo.toml`: AppFlowy-Cloud `592f644`.
Review the upstream server and permissions before installing. From this
AppFlowy checkout, stage the files into a separate compatible Cloud checkout:

```sh
python3 integrations/private-row-comments/install.py /path/to/AppFlowy-Cloud
```

The installer stages the Rust module, migration and route registration only. It
does not run SQL, build, deploy, commit or push anything. Review the diff, take
an appropriate PostgreSQL backup, use the normal Cloud migration/build/deploy
procedure, and configure the client to the deployed HTTPS origin (HTTP is
accepted only for loopback development). Do not apply to a different Cloud
revision without reviewing/porting the integration. No build, migration or
runtime test was executed as part of this client-repository change.

## Contract

Base route: `/api/workspace/{workspace_id}/private-row-comments/{view_id}/{row_id}`.

- GET: keyset pagination (50 comments); optional `before` UUID and
  `include_resolved` boolean. Returns comment records, cursor and server
  capabilities.
- POST: UUID request id, body (1–4000 Unicode characters), optional reply_to.
  Same id + same author/body/reply is idempotent.
- PATCH /{comment_id}: edit own body.
- DELETE /{comment_id}: erase body, preserve a tombstone; author or owner.
- PUT /{comment_id}/resolution: resolve/reopen a root discussion; author or owner.
  Replies to resolved threads are rejected.

All requests authenticate via the existing Cloud JWT extractor. The server
resolves the actor from its user cache, checks live workspace membership and
access, verifies view ancestry/private/trash and canonical database row
membership, and scopes SQL to workspace/database/row. Replies use composite
foreign keys; timestamps and author are server-owned. A locked view is
read-only for discussion writes. No anonymous requests, no public comments,
no client-supplied author, and no local fallback on Cloud failure.
The pinned OSS Cloud's underlying permission model is workspace-level, and
its guest-sharing endpoints explicitly return FeatureNotAvailable; do not
deploy this module as a substitute for a full per-page access-control system.
A member/owner with workspace Write may post; guests cannot post (including
comment-only guest intent). Server access checks must be verified before
production. Polling while the dialog is open is every 15 seconds, not WebSocket
push; cloud offline writes, notification delivery, inline document comments,
retention/cleanup of deleted-row discussions, and guest-specific permissions
are not implemented. Workspace hard deletion cascades the SQL records.

Local-only workspaces use the client-owned app data directory, with per-account,
workspace, database and row files; no Cloud requests, no device sync, no
automatic export/backup integration, and no automatic deleted-row cleanup.
Local files are not separately encrypted by this module. The client clearly
labels local-only storage. Comments are never represented as database
properties or view metadata.
