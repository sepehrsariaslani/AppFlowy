# File Explorer service

The web File Explorer uses the API in `server.js` when the deployed Cloud does not
provide the feature. It checks the active GoTrue session and current Cloud
workspace role on every request. Files and folders are private to the user
within a workspace. Guests have read access to their own items. The service
uses a dedicated database role with row-level security and a private MinIO
bucket with object-only credentials.

## Deployment

Build with `docker build -f services/file-explorer/Dockerfile -t IMAGE .`.
Set `HAMBFT_FILE_EXPLORER_ENV` to an absolute, root-readable environment file
path and `HAMBFT_FILE_EXPLORER_IMAGE` to the built image. The compose fragment
must run in the same project network as PostgreSQL, MinIO and Cloud.

Back up the database first. Create the login role
`hambaft_file_explorer_runtime` with a generated password, then apply
`../cloud-legacy/migrations/20261218010000_hambaft_file_explorer.sql` and
`schema.sql` as the database owner in a single transaction. Provision a private
bucket and credentials limited to that bucket. Set `DATABASE_URL`,
`GOTRUE_JWT_SECRET`, `CLOUD_URL`, `S3_ENDPOINT`, `S3_BUCKET`,
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in the protected environment
file. Never commit credentials. Add `nginx-location.conf` to the HTTPS server
and validate the proxy configuration before reloading. The existing Cloud and
its migration history remain in place.

## Checks

Run `npm ci` in this directory and `node --test server.test.js`. For the
PostgreSQL lifecycle and owner-boundary tests, run
`EXPLORER_TEST_PG_IMAGE=postgres:16 bash test-integration.sh` with a local
PostgreSQL image already available. The integration test uses a disposable
database and a storage substitute.
