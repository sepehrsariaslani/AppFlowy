# AppFlowy for Claude

Work in your AppFlowy Cloud workspace from Claude. Claude can find pages by title or content,
read long documents and databases, and, after you approve each change, create pages, add or edit
content, update database rows, add database views such as Boards, Calendars, Charts and
Dashboards, embed database views in documents, build and share forms, and manage comments, tasks
and reminders.

The plugin bundles two things:

- **AppFlowy's MCP server** at `https://beta.appflowy.cloud/mcp`, the same server as the AppFlowy
  connector in Claude's directory.
- **A skill** that teaches Claude how to use AppFlowy's tools together: find pages by title, read
  long documents page by page, describe every change and wait for your approval, and refuse
  document edits that would overwrite someone else's.

This plugin is for AppFlowy Cloud. If your organization runs its own AppFlowy server, install
**AppFlowy (self-hosted)** (`appflowy-self-hosted`) from
[AppFlowy's plugin repository](https://github.com/AppFlowy-IO/appflowy-ai-plugins) instead.

## How to use it

1. Install the plugin and connect AppFlowy: on claude.ai, Claude Desktop or Cowork, open the
   plugin's **Connectors** tab and connect AppFlowy; in Claude Code, install it from AppFlowy's
   marketplace, then run `/mcp` and sign in to `plugin:appflowy:appflowy`:

   ```
   /plugin install appflowy --marketplace AppFlowy-IO/appflowy-ai-plugins
   ```
2. Sign in to AppFlowy in your browser. Choose one workspace and what Claude may do there:
   **View and search** (read), **Create and add** (write), and **Edit and delete** (admin). You
   can connect again later to change either.
3. Ask Claude, for example:
   - "Find my Q3 planning page in AppFlowy and summarize it."
   - "Which tasks in my Team Tasks database are due this week?"
   - "Add a Next steps section to the end of my meeting notes page."

Claude describes each change (which page, what it adds or removes) and makes it only after you
approve it. Under AppFlowy's default workspace setting, a workspace owner approves Claude Code the
first time someone in the workspace connects it; claude.ai, Claude Desktop and Cowork connect
without that approval. Troubleshooting and the full setup guide:
[github.com/AppFlowy-IO/appflowy-ai-plugins](https://github.com/AppFlowy-IO/appflowy-ai-plugins#readme).

## What data it sends, and to whom

The plugin contains no code: it runs nothing on your computer and sends nothing on its own. When
Claude calls an AppFlowy tool, Claude sends that tool's arguments (search terms, page, block and
database IDs, and any text you asked it to write) to AppFlowy Cloud at `beta.appflowy.cloud`, with
the access token from your AppFlowy sign-in. AppFlowy answers with the workspace data the tool
reads: page titles and content, database rows (form responses among them), view and form settings,
form sharing links (the form URLs that `get-form-share`, `create-form-share`, `update-form-share`
and `reset-form-share` return; anyone who has a public form's link can answer it), comments, tasks,
your own reminders, and the names and email addresses of workspace members. That data becomes part
of your conversation with Claude, which Anthropic processes under its terms and privacy policy.
AppFlowy processes it under the [AppFlowy privacy policy](https://appflowy.com/privacy) and
[terms](https://appflowy.com/terms). If you ask Claude to share a form publicly, anyone with its
link can submit answers, which AppFlowy saves as new rows in the form's database. The connection
reaches only the one workspace you chose, with only the access you granted. To end it, disconnect
the connector in Claude, or select **Disconnect** next to Claude in AppFlowy under Settings -> MCP.

Support: [appflowy.com/contact](https://appflowy.com/contact). License: AGPL-3.0 (see
[LICENSE](LICENSE)).
