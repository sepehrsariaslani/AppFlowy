# AppFlowy (self-hosted) for Claude

Work in the workspaces on your own AppFlowy server from Claude. Claude can find pages by title or
content, read long documents and databases, and, after you approve each change, create pages,
add or edit content, update database rows, add database views such as Boards, Calendars, Charts
and Dashboards, embed database views in documents, build and share forms, and manage comments,
tasks and reminders.

The plugin bundles two things:

- **Your server's AppFlowy MCP server**, at the URL you enter when you install the plugin: your
  AppFlowy address followed by `/mcp`, shown in AppFlowy under Settings -> MCP.
- **A skill** that teaches Claude how to use AppFlowy's tools together: find pages by title, read
  long documents page by page, describe every change and wait for your approval, and refuse
  document edits that would overwrite someone else's.

On AppFlowy Cloud, install **AppFlowy** (`appflowy`) instead.

## How to use it

1. Your server must allow MCP: it is on by default, an administrator can turn it off on the MCP
   page of AppFlowy Admin, and a self-hosted server needs an AppFlowy One, Team or Enterprise
   license.
2. Install the plugin in Claude Code with your server's MCP URL:

   ```sh
   claude plugin marketplace add AppFlowy-IO/appflowy-ai-plugins
   claude plugin install appflowy-self-hosted@appflowy-plugins --config server_url=https://appflowy.example.com/mcp
   ```

   Without `--config`, Claude Code asks for the URL when the plugin is enabled, and
   `/plugin configure appflowy-self-hosted@appflowy-plugins` changes it later.
3. Run `/mcp`, sign in to `plugin:appflowy-self-hosted:appflowy`, choose one workspace and what
   Claude may do there: **View and search** (read), **Create and add** (write), and
   **Edit and delete** (admin).
4. Ask Claude, for example: "Find my Q3 planning page in AppFlowy and summarize it."

Claude Code is the only Claude app that asks for the URL. On claude.ai, Claude Desktop and Cowork,
the plugin brings the skill only: add AppFlowy there as a custom connector with your MCP URL
(Customize -> Connectors -> Add custom connector). Those apps connect from Anthropic's cloud, so
your server must be reachable from the internet. Setup for organizations, the network
requirements and troubleshooting:
[github.com/AppFlowy-IO/appflowy-ai-plugins](https://github.com/AppFlowy-IO/appflowy-ai-plugins#self-hosted-appflowy).

## What data it sends, and to whom

The plugin contains no code: it runs nothing on your computer and sends nothing on its own. When
Claude calls an AppFlowy tool, Claude sends that tool's arguments (search terms, page, block and
database IDs, and any text you asked it to write) to the AppFlowy server whose URL you entered,
with the access token from your AppFlowy sign-in. Your server answers with the workspace data the
tool reads: page titles and content, database rows (form responses among them), view and form
settings, form sharing links (the form URLs that `get-form-share`, `create-form-share`,
`update-form-share` and `reset-form-share` return; anyone who has a public form's link can answer
it), comments, tasks, your own reminders, and the names and email addresses of workspace members.
That data becomes part of your conversation with Claude, which Anthropic processes under its terms
and privacy policy. Your organization, which runs the server, decides how AppFlowy itself stores it.
If you ask Claude to share a form publicly, anyone with its link can submit answers, which your
server saves as new rows in the form's database. The connection reaches only the one workspace you
chose, with only the access you granted. To end it, disconnect the server in Claude, or select
**Disconnect** next to Claude Code in AppFlowy under Settings -> MCP.

Support: [appflowy.com/contact](https://appflowy.com/contact). License: AGPL-3.0 (see
[LICENSE](LICENSE)).
