# Hambaft Mail

Hambaft Mail presents the server's Roundcube webmail through a Persian interface. The `roundcube/plugins/hambaft` plugin adds Hambaft branding to the existing Elastic skin; Roundcube continues to perform IMAP, SMTP, session management and mailbox actions. The deployed installation uses a host-specific configuration so the other mail domain keeps its own presentation. It is not a Gmail connector and does not implement AI inbox features.

The `admin@hambaft.ir` mailbox is backed by Dovecot and receives mail through Postfix; a copy also forwards to the owner's configured address. Deploy the plugin under the Roundcube plugin directory, configure it for the Hambaft host only, and use the domain's TLS certificate. Existing mailbox credentials and messages must not be committed.

## Deployment

Install Roundcube with the Elastic skin, PHP-FPM, IMAP and SMTP first. Copy `roundcube/plugins/hambaft` into the configured Roundcube plugin directory and make it available under the web-served `plugins` path (Debian may use `/var/lib/roundcube/plugins` for loading and `/usr/share/roundcube/plugins` for static files). Append `deploy/roundcube-host.php` to the existing config without replacing other hosts' settings. `deploy/nginx.conf` is an example for the Hambaft host; adjust the PHP socket and certificate paths to the actual system. Provision real IMAP accounts and SMTP authorization separately. Keep passwords outside the repository. The CSS builds on Roundcube's Elastic skin, whose authors and Creative Commons Attribution-ShareAlike license are documented in the installed skin's `meta.json`.

## Browser smoke check

From `apps/web`, run `pnpm exec playwright test -c ../mail/playwright.config.cjs` with `HAMBAFT_MAIL_TEST_USER` and `HAMBAFT_MAIL_TEST_PASSWORD` set for a dedicated test mailbox. Set `HAMBAFT_MAIL_TEST_URL` for the intended host and optionally `HAMBAFT_CHROMIUM_PATH` for an isolated Chromium executable. The check logs in and opens the compose form at desktop and mobile sizes; it does not send a message.
