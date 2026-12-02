# Submitting AppFlowy to the plugin directories

A field-by-field checklist for the three submissions, in order:

1. [Anthropic: MCP connector](#1-anthropic-mcp-connector) (the AppFlowy Cloud server itself)
2. [Anthropic: plugin bundle](#2-anthropic-plugin-bundle) (`claude/appflowy`, paired with the
   connector)
3. [OpenAI: plugin](#3-openai-plugin-chatgpt-and-codex) (`codex/appflowy`, one listing for ChatGPT
   and Codex)

Everything here is for **AppFlowy Cloud** at `https://beta.appflowy.cloud/mcp`. Settle the URL
before submitting, because changing it later goes back through each vendor:

- **Anthropic:** the [Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy)
  (3H) says developers "must notify Anthropic of material changes to their Software's
  functionality, tool or capability descriptions, data practices, or connected endpoints after
  inclusion in a Directory. Material changes may be subject to re-review." What happens to users
  already connected to the old URL is not documented (unverified).
- **OpenAI:** the [submission guide](https://developers.openai.com/plugins/deploy/submission)
  says "To change an existing MCP server's URL, contact support; the current update flow does not
  support URL changes." The [review requirements](https://developers.openai.com/plugins/deploy/app-review)
  add that the MCP server origin (scheme, hostname or port) can't change between versions: a new
  origin needs a new plugin with its own scan, submission and review, while the endpoint path can
  change in a new version.

The self-hosted plugins are not submitted; see [Later: per-customer URLs](#later-per-customer-urls).

Items marked **You supply** are not in this repository on purpose: credentials, the demo video
and account settings live only in the portals.

## 0. Prerequisites

Do these before opening either portal.

- [ ] **The hosted MCP server is live at `https://beta.appflowy.cloud/mcp`.** Today that URL
  returns 404. It needs AppFlowy-Cloud-Premium PR #1521 merged, then the `appflowy-mcp`
  deployment and its routes (`/mcp`, `/api/mcp/`, `/.well-known/oauth-authorization-server`,
  `/.well-known/oauth-protected-resource*`, `/.well-known/mcp.json`,
  `/.well-known/openai-apps-challenge`) added to AppFlowy-Cloud-Deployment's chart and rolled out.
  Check, without credentials:

  ```sh
  curl -si https://beta.appflowy.cloud/mcp -X POST -H 'content-type: application/json' -d '{}' | head -5
  # expect 401 with: WWW-Authenticate: Bearer resource_metadata="https://beta.appflowy.cloud/.well-known/oauth-protected-resource"
  curl -s https://beta.appflowy.cloud/.well-known/oauth-protected-resource
  curl -s https://beta.appflowy.cloud/.well-known/oauth-protected-resource/mcp
  # expect the same JSON from both, with "resource": "https://beta.appflowy.cloud/mcp"
  curl -s https://beta.appflowy.cloud/.well-known/oauth-authorization-server
  # expect JSON listing S256, client_id_metadata_document_supported and the /api/mcp endpoints
  ```

- [ ] **Cloudflare lets the vendors through** to `beta.appflowy.cloud` (MCP, discovery and OAuth
  endpoints): Anthropic `160.79.104.0/21` and `153.61.208.0/20`; OpenAI the ranges in
  `https://openai.com/chatgpt-connectors.json`. No bot challenge, JS challenge or strict Origin
  check on `/mcp`, `/api/mcp/*` or `/.well-known/*`.
- [ ] **Every surface works end to end as a custom connection** (neither directory has a staging
  environment): claude.ai custom connector, Claude Desktop, Claude Code
  (`claude mcp add --transport http --scope user appflowy https://beta.appflowy.cloud/mcp`),
  ChatGPT (Plugins -> + -> Add custom MCP server), and Codex
  (`codex mcp add appflowy --url https://beta.appflowy.cloud/mcp`, `codex mcp login appflowy`).
  Call every tool once with the reviewer account below.
- [ ] **The privacy policy covers what the tools return.** OpenAI rejects plugins whose privacy
  policy omits a data category they return. AppFlowy's tools return page titles and content,
  database rows (Form responses among them), view and Form settings, Form sharing links,
  comments, tasks, the caller's reminders, and workspace members' names and email addresses. A
  public Form also collects answers from people outside the workspace (see
  [Public Forms](#data-handling-answers)). Legal confirms https://appflowy.com/privacy covers
  these (its text could not be read without a browser when this was written).
- [ ] **Reviewer account** (**You supply**; one account can serve both vendors):
  - a dedicated AppFlowy Cloud account that signs in with **email and password**: no MFA, no
    email or SMS codes, no magic link, no Google/GitHub sign-in;
  - it **owns** a workspace (for example "AppFlowy Review"). Claude Code and Codex need a
    workspace owner's approval under the default setting, and an owner approves inline;
  - that workspace holds the data the test cases use:
    - document page **Q3 Planning** with headings Goals (three bullets), Milestones (three dated
      items) and Risks (two bullets);
    - document page **Weekly Sync Notes** with a few paragraphs and no "Next steps" section;
    - database page **Team Tasks** (Grid) with properties Name, Status (single select: To Do,
      In Progress, Done) and Due (date); six rows, exactly two of them In Progress;
    - no page named **Launch Checklist** and no task named **Prepare demo** (delete them after
      each review run so the write cases start clean).
- [ ] **Remove the Status note** at the top of README.md once the server is live, and push.

## 1. Anthropic: MCP connector

Portal: https://claude.ai/directory/manage -> **Submit new** -> **MCP connector**. You need a paid
Claude plan; on Team or Enterprise, an Owner (or, on Enterprise, a custom role with the Directory
permission) submits. Escalations: mcp-review@anthropic.com.

| Step | Field | Enter |
| --- | --- | --- |
| 1 Connection | Server type | **Universal URL** |
| | URL | `https://beta.appflowy.cloud/mcp` |
| 2 Tools | Tool list | Synced from the server: 45 tools, each with a title and annotations (the [annotation table](#annotation-justifications) lists them). Fix any tool the step flags. |
| 3 Listing | Name (100) | `AppFlowy` |
| | One-liner (200) | `Search, read and edit your AppFlowy pages, documents, databases and forms, with your approval for every change.` |
| | Description (2,000) | The [connector description](#connector-description) below |
| | Categories (1-5) | Productivity first; add the portal's notes/knowledge and project-management categories if it offers them |
| | Documentation | `https://github.com/AppFlowy-IO/appflowy-ai-plugins#readme` (until an AppFlowy docs page exists; it must be public by the publish date) |
| | Privacy policy | `https://appflowy.com/privacy` |
| | Support | `https://appflowy.com/contact` (or `support@appflowy.io`) |
| | Icon | `claude/appflowy/icon.png` (512x512 PNG) |
| | Slug (permanent) | `appflowy` |
| 4 Use cases | Primary use cases, what users need before they connect, and whether the connector reads, writes or both | The [use-case answers](#use-case-answers) below |
| | Example prompts (at least 3, Directory Policy 3E) | The [example prompts](#example-prompts) below |
| 5 Company | Company, website, contact | AppFlowy, `https://appflowy.com`, **You supply** the contact person |
| 6 Authentication | Requirement | **Always required** (OAuth 2.1 with PKCE; AppFlowy supports CIMD and dynamic client registration) |
| | Anthropic-held credentials | Leave off. AppFlowy registers public clients only. |
| 7 Data handling | Whose API it is; personal health data; sponsored content | The [data-handling answers](#data-handling-answers) below; legal confirms |
| 8 Test & launch | Reviewer access | **You supply** the reviewer email and password in the portal, with the [sign-in steps](#reviewer-sign-in-steps) below |
| | Tested every tool | Confirm after the custom-connector run in the prerequisites |
| 9 Compliance | Seven acknowledgments | Read and accept |
| 10 Submit | | Submit; track status in the portal |

After publishing, new tools deploy without resubmitting, but the tool names shown on the listing
need a listing edit, which a reviewer approves.

### Connector description

> AppFlowy is an open-source workspace for notes, docs, wikis, databases and tasks. The AppFlowy
> connector lets Claude work in your AppFlowy Cloud workspace.
>
> Claude can find pages by title or content, read long documents page by page, list spaces and
> members, query databases by their properties, read view, dashboard and form settings, and read
> comments, tasks and your reminders. With your approval for each change, it can create pages,
> add or edit document content, add and update database rows and properties, add Board, Calendar,
> Timeline, Chart, Dashboard and Form views and edit their filters, sorts, charts and dashboard
> widgets, embed database views in a document, build forms and share them, comment, and manage
> tasks and reminders.
>
> Safety is built in. Each connection works in the one workspace you choose when you sign in, with
> the access you grant there: view and search, create and add, or edit and delete. Every tool that
> changes something requires an explicit confirmation, which Claude sends only after you approve
> that change. A form is shared with workspace members unless you ask for a public link, which
> anyone who has it can answer. Rewriting a document and editing or deleting a block can carry the
> version Claude read, and editing a view's settings or a form must, so AppFlowy refuses those
> changes when someone else edited the same content in the meantime instead of overwriting it.
>
> Workspace owners stay in control: they can require approval before members connect apps, see
> and disconnect connections in Settings -> MCP, and administrators can turn MCP off for the whole
> server.

### Use-case answers

Step 4 asks for "the primary use cases, what users need before they can connect, such as
accounts, plans, or other setup, and whether the connector reads data, writes data, or both."

- **Primary use cases:** find pages by title or content and summarize them; read long documents
  page by page; answer questions from databases by filtering and sorting rows on their
  properties; draft pages and add or edit document content; add and update database rows, tasks
  and reminders; add Board, Calendar, Timeline, Chart and Dashboard views of a database, edit
  their filters, sorts, charts and dashboard widgets, and embed database views in documents; build
  forms, share them with the workspace (or publicly, when the user asks) and analyze their
  responses; read, add and resolve comments.
- **What users need before they connect:** an **AppFlowy Cloud account** that is a member of the
  workspace they want to use. Nothing to install. Under the workspace's default setting,
  claude.ai and Claude Desktop connect right away; Claude Code needs a workspace owner's approval
  the first time anyone in the workspace connects it, and a workspace set to **Approved apps
  only** needs an owner's approval for every app. Workspace plan limits apply as they do in
  AppFlowy (for example, AppFlowy Cloud allows Timeline and Dashboard views only on a Pro or Team
  plan, and a Free workspace can create one Form and one Chart).
- **Reads, writes or both:** **both**. 14 tools only read; 31 change content. Each of those 31
  needs the access the user granted at sign-in (`write` for 18, `admin` for 13) and an explicit
  `confirm: true` on every call.

### Example prompts

1. "Find my Q3 Planning page in AppFlowy and summarize it."
2. "Which tasks in my Team Tasks database are In Progress?"
3. "Create a page called Launch Checklist with three to-do items: draft the announcement, update
   the docs, notify support."
4. "Add a Next steps section with two bullet points to the end of my Weekly Sync Notes page."
5. "Add a task named Prepare demo with Status To Do to my Team Tasks database."

### Data-handling answers

Draft answers from the code; legal confirms before submitting. Step 7 asks "whether the
underlying API is your own, proxied from a partner with permission, or a third party's you don't
control, and whether the connector handles personal health data or sponsored content."

- **Whose API:** **our own.** The MCP server is part of AppFlowy Cloud and calls AppFlowy's own
  first-party API and storage; no partner or third-party API is involved.
- **Personal health data:** **no.** AppFlowy is a notes, docs and databases workspace; it does
  not ask for, classify or process health data. It returns whatever users wrote in their own
  workspace (legal confirms the wording).
- **Sponsored content:** **no.** The connector returns only the user's workspace data: no
  advertisements, sponsored content or paid placements.

Background for follow-up questions:

- **What data the connector accesses:** only the workspace the user chose at sign-in, within the
  access granted (read, write, admin): page titles and content, database rows and properties
  (Form responses among them), view, dashboard and Form settings, Form sharing links, comments,
  tasks, the user's own reminders, and members' names and email addresses.
- **What the MCP server stores:** OAuth client registrations and approvals (PostgreSQL); OAuth
  codes and tokens in Redis (code 60 s, access token 1 h, refresh token 30 days, rotated on each
  use); and an audit row in PostgreSQL for each change to a Form's sharing link (see
  [MCP audit log](#mcp-audit-log)). Apart from the sharing settings in those rows, it stores no
  tool arguments, tool results or conversation content. For metered `create-view` and
  `duplicate-page` calls, AppFlowy's usage ledger (the Gateway, a first-party service) keeps the
  call's `request_id`, a hash of its arguments and the created view IDs, until the workspace is
  deleted. Workspace content changes only through
  the tools the user approved, and is stored as any AppFlowy Cloud content is, under the privacy
  policy.
- **Public Forms:** `create-form-share`, `update-form-share` and `reset-form-share` can make a Form
  public (`reset-form-share` also takes `tier: public`, and creates a link when the Form has no
  active one): anyone with its link, inside or outside the workspace, can then open it and submit
  answers anonymously, without an AppFlowy account. A link is for signed-in workspace members
  unless the user asks for a public one: `create-form-share`'s instructions say to choose public
  only when the user requested anyone-with-link access, and every call needs `confirm: true`, sent
  after the user approves it, full access to the Form in AppFlowy, and the `write` scope
  (`create-form-share`, `update-form-share`) or `admin` (`reset-form-share`). A workspace owner can
  turn public Form sharing off for the workspace (`disable_public_form_sharing`), which also stops
  existing public links and refuses any of the three tools that would leave a link public;
  restricting or closing the link (`update-form-share`), revoking it (`delete-form-share`) or
  rotating it (`reset-form-share`) stops public submissions through it. What is stored: each
  submission's answers wait in AppFlowy Cloud's database until AppFlowy's worker saves them as a new
  row in the Form's database, with no respondent identity on a public Form; files attached to
  answers are stored in AppFlowy Cloud's file storage and count toward the workspace's storage. The
  queued copy of the answers is then cleared, and a receipt without answers or IP address is kept 90
  days by default (30 for a failed submission, and as long as its attached files for one that has
  them). The rows stay in the database like any other row. Public submissions are rate-limited (by
  default 100 a day per link and 1,000 a day per workspace).
- **MCP audit log:** AppFlowy Cloud records one audit row for each MCP change to a Form's sharing
  link (created, updated, revoked or rotated): the user's AppFlowy user ID, the workspace, Form
  view and database IDs, and the previous and new sharing settings, marked GDPR-relevant. No
  code deletes these rows on AppFlowy Cloud. It records no other MCP tool calls. Details and the
  retention question for legal and ops: [MCP audit log](#mcp-audit-log) below.
- **Third parties:** the connector sends data only to Claude (Anthropic), as tool results.
  **You supply** AppFlowy Cloud's hosting subprocessors if the form asks.
- **User controls:** disconnect in Claude, or in AppFlowy under Settings -> MCP -> Disconnect;
  workspace owners revoke apps there; administrators can turn MCP off.

### MCP audit log

From the server code (AppFlowy-Cloud-Premium `libs/appflowy-mcp-core/src/form_tools/sharing.rs`,
`libs/appflowy-form-share/src/lib.rs`, `services/appflowy-mcp/src/server.rs`,
`libs/appflowy-mcp-core/src/audit.rs`, `src/application.rs`) and its audit brief
(`doc/context/permissions/audit_controller_context.md`). MCP writes two kinds of row to the
`af_audit_logs` table:

- **Form sharing changes, in every build, AppFlowy Cloud's included.** Each MCP call that changes
  a Form's sharing link writes one row in the same database transaction as the change:
  `form.share.created` (`create-form-share`), `form.share.updated` (`update-form-share`),
  `form.share.revoked` (`delete-form-share`) or `form.share.reset` (`reset-form-share`). The row
  holds the user's AppFlowy user ID (UUID), the workspace ID, the Form view ID, the database ID,
  the link's previous and new sharing settings (audience, anonymity, submission access, expiry),
  the time, and `api_endpoint` `/mcp`; it is marked GDPR- and SOC 2-relevant and classified
  confidential. It holds no link token or URL, no Form content or answers, and no IP address or
  user agent. A failed audit write rolls the change back, so no sharing change happens without
  its row. A call that changes nothing (settings already as requested, or a link already
  revoked) writes none, and so does `get-form-share`. These rows are written whether or not the
  auditing switch below is on.
- **Tool-call records, only in self-hosted builds.** The MCP server writes a row for each tool call
  (user, workspace, client, tool name and annotations, outcome, IP address, user agent; never tool
  arguments or results) only in builds with the `self-host-af` feature, and only while auditing
  is on (`audit_enabled` in `af_system_config`, falling back to `APPFLOWY_AUDIT_ENABLE`, default
  off). A build without the feature returns before queuing anything. The release images are built
  without `self-host-af` (each Dockerfile's `FEATURES` defaults to empty), so **AppFlowy Cloud
  records no tool-call audit log**: its only MCP audit rows are the Form sharing rows above.
  Confirm that `beta.appflowy.cloud` runs images built without `self-host-af` before answering.
- **Retention.** The daily job that deletes old audit rows runs only in the `appflowy_cloud`
  server built with `self-host-af`, that is on self-hosted servers (`src/application.rs`). There,
  rows are kept 30 days by default (`APPFLOWY_AUDIT_RETENTION_DAYS`; zero or less keeps them
  forever), and the job drops whole monthly partitions once they are entirely older than that, so
  a row can stay up to about a month longer. AppFlowy Cloud's own build does not run that job, so
  `APPFLOWY_AUDIT_RETENTION_DAYS` does not apply to it, and AppFlowy-Cloud-Deployment's chart sets
  no audit retention: nothing in the code deletes AppFlowy Cloud's Form sharing audit rows, so as
  far as the code shows they are kept indefinitely. **Confirm with legal/ops** whether any cleanup
  runs outside the code and what retention to state, before answering any data-retention
  question.

### Reviewer sign-in steps

1. Connect AppFlowy in the app (Claude: **Connect** on the connector; ChatGPT: mention
   @AppFlowy; Codex: `codex mcp login appflowy`; Claude Code: `/mcp`). A browser window opens
   AppFlowy's sign-in page.
2. Enter the account's email, select **Continue with password** (not the emailed link or code),
   and enter the password.
3. On the consent page, choose the **AppFlowy Review** workspace and tick **Create and add** and
   **Edit and delete** in addition to **View and search**, then select **Allow access**. Without
   **Edit and delete**, the tools whose scope is `admin` in the
   [annotation table](#annotation-justifications) stay hidden.
4. Claude Code and Codex only: the account owns the workspace, so the page offers
   **Approve and allow**; select it. For these apps, which run on the reviewer's computer, also
   tick the box confirming you started the connection.

## 2. Anthropic: plugin bundle

Submit after the connector, from the same organization, so the two can be paired: the bundle's
`.mcp.json` points at the same `https://beta.appflowy.cloud/mcp`.

Before you start: connect GitHub on claude.ai with an account that can push to
AppFlowy-IO/appflowy-ai-plugins, and run `python3 scripts/check.py` on the commit you submit. Each
release raises `version` in all four `plugin.json` files.

Portal: https://claude.ai/directory/manage -> **Submit new** -> **Plugin bundle**.

| Step | Field | Enter |
| --- | --- | --- |
| Source | Repository | `AppFlowy-IO/appflowy-ai-plugins` |
| | Plugin path | `claude/appflowy` |
| | Branch | `main` |
| | | Select **Validate**; fix anything **Blocking**, push, then **Re-validate** |
| Listing details | Read from `claude/appflowy/.claude-plugin/plugin.json` and `claude/appflowy/README.md` | name `appflowy` (permanent), displayName `AppFlowy`, description, icon, documentation, support, privacy and terms URLs, license AGPL-3.0-only. Edit the files, not the form. |
| Data handling | Personal data; other services; how long data is kept; under 18 | The [plugin data-handling answers](#plugin-data-handling-answers) below |
| Compliance | Contact email and four acknowledgments | **You supply** the contact email |
| Review and submit | Update source | **GitHub push webhook** (needs repository admin) or **Scheduled check only** |
| | Auto-publish | Leave off until the first version is published |
| | | **Submit for review** |

Then pair the bundle with the AppFlowy connector listing in the portal. After approval, select
**Publish**. Limits: 10 submissions per organization per 24 hours, drafts included; one submission
per repository folder.

### Plugin data-handling answers

The step asks "whether the plugin reads or stores personal data, whether it sends data to
services other than its declared connectors, how long it keeps data, and whether it's intended
for people under 18." The plugin has no code, hooks or binaries: an MCP server address, one skill
and listing metadata. Legal confirms every answer.

- **Reads or stores personal data:** it **reads** personal data through its declared connector
  (workspace members' names and email addresses, whatever users wrote in their pages, databases
  and comments, and Form responses). The plugin itself stores nothing; through the connector,
  AppFlowy Cloud records who changed a Form's sharing link (see "How long it keeps data").
- **Sends data to other services:** **no.** Its only destination is the declared AppFlowy
  connector at `https://beta.appflowy.cloud/mcp`.
- **How long it keeps data:** the plugin keeps nothing. Through the connector, AppFlowy Cloud
  keeps OAuth tokens for 1 hour (access) and 30 days (refresh, renewed each time it is used), and
  keeps workspace content under the [privacy policy](https://appflowy.com/privacy). Audit log:
  for each MCP change to a Form's sharing link (created, updated, revoked or rotated), AppFlowy
  Cloud keeps an audit row with the user's AppFlowy user ID, the workspace, Form view and database
  IDs and the previous and new sharing settings, marked GDPR-relevant; it records no other MCP
  tool calls. No code deletes those rows on AppFlowy Cloud, so as far as the code shows they are
  kept indefinitely (see [MCP audit log](#mcp-audit-log)). **Confirm with legal/ops** the
  retention to state.
- **Intended for people under 18:** **no**; it is a work tool for AppFlowy Cloud account
  holders. **Confirm with legal**, including the minimum age in AppFlowy's
  [terms](https://appflowy.com/terms), which this checklist did not verify. (OpenAI's
  [plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) separately require
  plugins to be "suitable for general audiences, including users aged 13–17.")

## 3. OpenAI: plugin (ChatGPT and Codex)

One listing serves ChatGPT and Codex. Portal: https://platform.openai.com/plugins.

### Account prerequisites

- [ ] **Identity verification** (business, AppFlowy) in platform.openai.com organization
  settings. The listing's developer name comes from this identity.
- [ ] **Role:** an organization owner, or a member with **Apps Management Write**, which an owner
  grants under organization roles (the [submission guide](https://developers.openai.com/plugins/deploy/submission)'s
  name). The [review requirements](https://developers.openai.com/plugins/deploy/app-review) call
  it the `api.apps.write` permission, and add `api.apps.read` to view drafts and review status.
- [ ] **Project with global data residency.** The [review requirements](https://developers.openai.com/plugins/deploy/app-review)
  say: "For now, projects with EU data residency cannot submit plugins with MCP servers for
  review. Use a project with global data residency." The submission guide does not mention
  residency.

### Steps

1. **Build the ZIP** from a clean checkout of the submitted commit:

   ```sh
   python3 scripts/package-openai.py   # runs check.py, writes dist/appflowy-openai-<version>.zip
   ```

   The ZIP holds `codex/appflowy` at its root: `.codex-plugin/plugin.json` with the listing,
   five positive and three negative test cases and the release notes; `.mcp.json` with
   `https://beta.appflowy.cloud/mcp` and its OAuth settings; the skill; the icons; README and
   LICENSE.
2. **Upload:** Plugins -> **Upload new or existing plugin** -> choose the verified developer
   identity -> **Upload plugin** -> the ZIP. Where the portal asks how the plugin connects, choose
   **With MCP**, not **Skills only**: OpenAI says to "Submit remote MCP servers through **With
   MCP**", sends approved local MCP plugins through **Skills only**, and does not support adding
   an MCP server to a skills-only plugin later. Fix every **Metadata & Skills** finding in the
   package and upload again (the skill scans can take up to 2 hours).
3. **Connect the MCP server:** **MCPs** -> the `appflowy` server -> **Connect**.
   - URL `https://beta.appflowy.cloud/mcp`; authentication **OAuth** with client registration
     **CIMD**. The portal reads both from the package's `.mcp.json`
     (`extensions.com.openai.auth` = `{"type": "oauth", "client": {"mode": "cimd"}}`) and has no
     editor for them. OAuth discovery supplies the endpoints and scopes. Per OpenAI, a CIMD
     preference "doesn't disable the DCR fallback"; AppFlowy supports both.
   - **Domain verification:** copy the token the portal shows and set it on the hosted
     deployment as `APPFLOWY_MCP_OPENAI_APPS_CHALLENGE` (Helm:
     `appflowy-mcp.config.openaiAppsChallenge`). Redeploy, then check that
     `curl -s https://beta.appflowy.cloud/.well-known/openai-apps-challenge` prints exactly the
     token, and select **Verify Domain**.
   - Optional while you are there: `APPFLOWY_MCP_PRIVACY_POLICY_URL=https://appflowy.com/privacy`
     and `APPFLOWY_MCP_TERMS_OF_SERVICE_URL=https://appflowy.com/terms` (Helm `privacyPolicyUrl`,
     `termsOfServiceUrl`) publish the policy links in the server's OAuth metadata.
   - Authorize with the reviewer account, wait for the tool scan, and resolve its **Issues**.
4. **Review details:** Metadata & Skills -> **Review information** -> **Review details**.
   - Test cases and release notes are imported from the ZIP (read-only there; change them in
     `codex/appflowy/.codex-plugin/plugin.json` and upload again).
   - **You supply** the demo video URL: a reviewer-accessible recording of the five positive
     cases on ChatGPT and on Codex. Enter it here, or add
     `"demo_recording_url": "<url>"` to `extensions.com.openai.review` before building the ZIP.
   - **You supply** the reviewer credentials: login URL `https://appflowy.com`, the account email
     and password, the workspace name, and the [sign-in steps](#reviewer-sign-in-steps) (in
     ChatGPT, mention @AppFlowy to start the sign-in; in Codex, run `codex mcp login appflowy`).
     Never put credentials in the package; OpenAI rejects `test_credentials` and
     `reviewer_instructions` in it.
   - Annotation justifications: OpenAI's [plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)
     say they "are no longer required" and that an annotation flagged by automated review can be
     appealed; the [review requirements](https://developers.openai.com/plugins/deploy/app-review)
     still describe submission justifications. Use the [table](#annotation-justifications) below
     wherever the portal or an appeal asks.
   - **Save details**.
5. **Submit for review** and accept the attestations. Feedback arrives by email; to appeal, reply
   to the rejection email.
6. After approval, open the approved version and select **Publish plugin**.

Afterwards OpenAI rescans the server daily and approved tool changes go live without a new ZIP.
Listing text, icons and the skill change only through a new ZIP with a new `version`.

### Annotation justifications

From [catalog/tools.json](catalog/tools.json) (catalog version 25), written by
`python3 scripts/annotation-table.py --write`; edit the justifications there, not here, because
`scripts/check.py` fails while this table differs from the catalog or the script. Every tool sets
`openWorldHint: false` because it acts only on the one AppFlowy workspace bound to the user's
OAuth token, never on the open web or another service. Scope is what the user must grant
(`McpScope::required_for` on the server): read-only tools need `read`; destructive tools need
`admin`, except the seven [overwriting tools](#overwriting-tools-are-destructive), which need
`write`; every other write only adds and needs `write`. Every write also requires
`confirm: true`, which the model sends only after the user approves.

| Tool | Title | readOnlyHint | destructiveHint | openWorldHint | Scope | Justification |
| --- | --- | --- | --- | --- | --- | --- |
| `get-self` | Get current AppFlowy user | true | false | false | read | Returns the signed-in user and the bound workspace; changes nothing. |
| `fetch` | Fetch AppFlowy Document | true | false | false | read | Reads one document's blocks or markdown; changes nothing. |
| `search` | Search AppFlowy | true | false | false | read | Searches page titles and content in the bound workspace; changes nothing. |
| `create-pages` | Create AppFlowy Pages | false | false | false | write | Adds new pages; nothing existing is changed or removed. |
| `update-page` | Update AppFlowy Page | false | true | false | admin | Renames a page, changes its icon or moves it (and its children) to trash, so it can hide existing content. |
| `move-pages` | Move AppFlowy Pages | false | true | false | write | Destructive because it overwrites each listed page's location: its parent and, with `prev_view_id`, its place among siblings. Page content and children are not modified. Each move needs the right to manage the page and write access to the new parent, and a move into the page's own subtree is refused. |
| `duplicate-page` | Duplicate AppFlowy Page | false | false | false | write | Copies a page and its children under the same parent; the original is untouched. |
| `append-document-content` | Append to AppFlowy Document | false | false | false | write | Inserts new blocks; existing blocks are not changed. |
| `replace-document-content` | Replace AppFlowy Document Content | false | true | false | admin | Discards the current document body and rebuilds it from markdown. |
| `create-block` | Create AppFlowy Block | false | false | false | write | Inserts one new block; existing blocks are not changed. |
| `embed-database-view` | Embed AppFlowy Database Views | false | false | false | write | Inserts one new database block into a document, with existing views of one database (children of that document) as its tabs; the views, their settings and rows are not copied or changed, and existing blocks stay as they are. |
| `update-block` | Update AppFlowy Block | false | true | false | admin | Overwrites the text of an existing block. |
| `delete-block` | Delete AppFlowy Block | false | true | false | admin | Removes a block and its children from a document. |
| `get-users` | List AppFlowy Users | true | false | false | read | Lists the workspace's visible members; changes nothing. |
| `get-spaces` | List AppFlowy Spaces | true | false | false | read | Lists the workspace's top-level spaces; changes nothing. |
| `get-comments` | List AppFlowy Comments | true | false | false | read | Lists a document's inline comments; changes nothing. |
| `create-comment` | Create AppFlowy Comment | false | false | false | write | Adds a comment; existing comments are not changed. |
| `resolve-comment` | Resolve AppFlowy Comment | false | true | false | admin | Resolves or reopens a comment thread, changing its visible state; treated as destructive so it needs admin access. |
| `delete-comment` | Delete AppFlowy Comment | false | true | false | admin | Deletes a comment. |
| `get-databases` | List AppFlowy Databases | true | false | false | read | Lists the workspace's databases; changes nothing. |
| `get-database-fields` | List AppFlowy Database Properties | true | false | false | read | Lists a database's properties; changes nothing. |
| `query-database` | Query AppFlowy Database | true | false | false | read | Pages through a database's rows; changes nothing. |
| `create-database-row` | Create AppFlowy Database Row | false | false | false | write | Adds one row; existing rows are not changed. |
| `update-database-row` | Update AppFlowy Database Row | false | true | false | write | Destructive because it overwrites: each cell named in `cells` takes the new value, and a supplied `document` replaces the row page's whole body. Every other cell is kept. All cells are validated first, so an unknown field, unknown option or malformed value rejects the whole update before anything changes. |
| `delete-database-rows` | Delete AppFlowy Database Rows | false | true | false | admin | Permanently deletes rows, their row documents and views; there is no row trash. |
| `create-database-field` | Create AppFlowy Database Property | false | false | false | write | Adds a property; existing properties and cells are not changed. |
| `delete-database-field` | Delete AppFlowy Database Property | false | true | false | admin | Removes a property from every view; its cell values stop showing. |
| `update-database-field` | Update AppFlowy Database Property | false | true | false | admin | Renames a property or changes its type or options, which can change how existing cells display. |
| `create-view` | Create AppFlowy Database View | false | false | false | write | Adds a view (Grid, Board, Calendar, Timeline, Form, Chart or Dashboard) of an existing database and removes or overwrites nothing. A Form view also adds a Person property named Respondent, which records who submitted each response, when no Form of that database links one yet; existing rows are not changed, so their Respondent cells stay empty. |
| `get-database-view` | Get AppFlowy Database View Settings | true | false | false | read | Reads a view's saved filters, sorts and chart or dashboard settings; changes nothing and returns no rows. |
| `update-database-view` | Edit AppFlowy Database View | false | true | false | admin | Replaces a view's saved filters, sorts, chart settings or dashboard widgets with the supplied ones, so the earlier settings are lost; rows, fields and source views are never copied or deleted. Refused unless `expected_settings_hash` matches the current settings. |
| `get-tasks` | Get AppFlowy Tasks | true | false | false | read | Reads a database's rows as tasks; changes nothing. |
| `create-task` | Create AppFlowy Task | false | false | false | write | Adds one task row; existing rows are not changed. |
| `update-task` | Update AppFlowy Task | false | true | false | write | Destructive because it overwrites the task fields the caller supplies (title, status, dates, progress, related rows, categories) and, if `document` is given, the row page's whole body; every other cell is kept. Status and category options and related row ids are validated before anything changes. |
| `get-reminders` | Get AppFlowy Reminders | true | false | false | read | Lists the caller's own reminders; changes nothing. |
| `create-reminder` | Create AppFlowy Reminder | false | true | false | write | Destructive because, with `row_id`, it writes the new reminder into that row's shared date cell, replacing the reminder linked there, possibly another member's; that reminder is not deleted but is no longer linked to the cell. The cell's date is kept (or set when empty), linking needs write access to the database, and the new reminder is the caller's alone. Without `row_id` it only adds a reminder. |
| `update-reminder` | Update AppFlowy Reminder | false | true | false | write | Destructive because it overwrites the fields the caller supplies (time, title, message, read state) of one of the caller's own reminders. Other people's reminders are out of reach, and the linked page or date cell is not changed. Rescheduling makes the reminder active again. |
| `delete-reminder` | Delete AppFlowy Reminder | false | true | false | admin | Deletes one of the caller's reminders; a linked date cell keeps its date. |
| `get-form` | Get AppFlowy Form | true | false | false | read | Reads a Form's respondent title and description, its questions and the fields it can ask; changes nothing and returns no responses or sharing link. |
| `update-form` | Configure AppFlowy Form | false | true | false | write | Destructive because it overwrites only what the caller supplies: the respondent title and description, each optional and kept when omitted, and, when `questions` is given, the complete included question list in that order. A question left out becomes hidden, with its field and response data kept, and a listed question keeps each setting it does not supply (required, description and its visibility, long answer), except that supplying a description shows it unless `description_visible` is false. Refused unless `expected_settings_hash` matches the current settings. |
| `get-form-share` | Get AppFlowy Form Sharing | true | false | false | read | Reads a Form's sharing link and its settings; changes nothing. It also needs full access to the Form in AppFlowy. |
| `create-form-share` | Share AppFlowy Form | false | false | false | write | Creates a Form's first sharing link, for workspace members unless the user asks for a public one, which lets anyone with the link submit anonymously; refused when a link already exists, so it never replaces one. Needs full access to the Form. |
| `update-form-share` | Update AppFlowy Form Sharing | false | true | false | write | Destructive because it overwrites the existing link's audience (workspace, public or closed), anonymity and expiry: moving a public link to workspace or closed stops people outside the workspace from submitting, and making it public lets anyone with the link submit anonymously. The URL stays the same. Omitted settings are kept except anonymity: moving a public link to workspace or closed without `anonymous` resets it to false. Needs full access to the Form. |
| `delete-form-share` | Revoke AppFlowy Form Sharing | false | true | false | admin | Permanently revokes a Form's sharing link, so its URL stops working; the Form, its fields and its responses are kept. |
| `reset-form-share` | Rotate AppFlowy Form Sharing Link | false | true | false | admin | Revokes a Form's sharing link and issues a new URL, so the old one stops working; the Form and its responses are kept. Omitted settings are inherited, except that an expired expiry is cleared and anonymity resets to false when a public link moves to workspace or closed without `anonymous`; `tier` can change the audience (public included), and with no active link it creates one with create-form-share's defaults. Needs full access to the Form. |

### Overwriting tools are destructive

Decided: all seven tools that overwrite what they change are `destructiveHint: true`.
`move-pages`, `update-database-row`, `update-task` and `update-reminder` have been since catalog
version 22, `update-form` and `update-form-share` since 23, and `create-reminder` since 24:

- `move-pages` overwrites a page's place in the tree;
- `update-database-row` and `update-task` overwrite the values supplied and, when `document` is
  given, the row page's whole body;
- `update-reminder` overwrites the supplied fields of one of the caller's reminders;
- `update-form` overwrites only what the caller supplies: a Form's respondent title or
  description and, when `questions` is given, its whole included question list (a question left
  out is hidden, its field and responses kept);
- `update-form-share` overwrites a sharing link's audience, anonymity and expiry: moving a public
  link to workspace or closed stops people outside the workspace from submitting, and resets
  anonymity to false unless `anonymous` is given;
- `create-reminder` no longer only adds: given a `row_id`, it writes the new reminder into that
  row's date cell, which everyone with access to the database shares, replacing the reminder
  linked from the cell, which may be another member's. That reminder is not deleted, but the cell
  no longer links it; the cell's date is kept. Without `row_id` it only adds.

That follows both directories:

- OpenAI's [plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) say to
  use `true` for "potentially destructive or irreversible effects, such as deletion, overwriting,
  cancellation, access revocation", `false` "only for additive writes", and that "being able to
  undo an action does not, by itself, justify setting `destructiveHint` to `false`."
- Anthropic's [review criteria](https://claude.com/docs/connectors/building/review-criteria) ask
  for "`destructiveHint: true` for tools that modify or delete data", and add that "destructive
  tools always prompt" in Claude.

All seven keep the `write` scope, so no connection loses them: AppFlowy-Cloud's
`DESTRUCTIVE_WRITE_SCOPE_TOOLS` (`libs/appflowy-mcp-core/src/auth.rs`) exempts them from `admin`
in `McpScope::required_for`, and a user who granted only **Create and add** can still move pages,
update rows, tasks and reminders, create reminders (on a row's date cell too), configure Forms and
change their sharing links.
`scripts/annotation-table.py` mirrors that list. Revoking (`delete-form-share`) and rotating
(`reset-form-share`) a sharing link need `admin`, like every other destructive tool.

Every other tool that writes only adds, and is `destructiveHint: false`: `create-pages`,
`duplicate-page`, `append-document-content`, `create-block`, `embed-database-view`,
`create-comment`, `create-database-row`, `create-database-field`, `create-view`, `create-task`
and `create-form-share`. The server enforces this: its test
`catalog_version_covers_overwriting_tools_marked_destructive`
(`libs/appflowy-mcp-core/src/tool_definitions.rs`) fails when a write tool outside that additive
list is not destructive, or when a tool in `DESTRUCTIVE_WRITE_SCOPE_TOOLS` is not destructive or
does not stay on `write`.

Of the seven, only `update-form` takes a settings hash (`expected_settings_hash`, required); the
other six take no version token or hash, so don't claim one for them.

## Later: per-customer URLs

Self-hosted customers use the `appflowy-self-hosted` plugins from this repository's marketplaces,
custom connectors and custom MCP servers. A public listing for customer URLs needs:

- **Anthropic:** a connector listing with **Multiple URLs** or a **URL pattern** (such as
  `^https://[a-z0-9-]+\.example\.com/mcp$`). Such a listing can be submitted, but it is published
  only once Anthropic marks it **Verified**, which it decides itself; there is no application.
  Ask mcp-review@anthropic.com once the AppFlowy listing is live.
- **OpenAI:** a **Template MCP server URL** (an example URL plus a pattern with `{name}`
  placeholders that a workspace admin fills in). OpenAI offers it only to trusted developers with
  an established relationship; ask an OpenAI contact once the AppFlowy plugin is published.
