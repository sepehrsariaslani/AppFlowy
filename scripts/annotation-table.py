#!/usr/bin/env python3
"""Print SUBMISSION.md's annotation table from catalog/tools.json.

    python3 scripts/annotation-table.py           # print the table
    python3 scripts/annotation-table.py --write   # replace the table in SUBMISSION.md

One row per tool, in catalog order: its name, title, readOnlyHint, destructiveHint and
openWorldHint from the catalog, the scope it needs (scope() below) and its one-line justification
from JUSTIFICATIONS. It fails while a catalog tool has no justification, or a justification names
a tool the catalog no longer lists. scripts/check.py fails while SUBMISSION.md's table differs
from this output, so after exporting a new catalog: add or fix justifications here, run this with
--write, and review the diff.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'catalog/tools.json'
SUBMISSION = ROOT / 'SUBMISSION.md'
SECTION = '### Annotation justifications'
HINTS = ('readOnlyHint', 'destructiveHint', 'openWorldHint')
HEADER = [
    '| Tool | Title | readOnlyHint | destructiveHint | openWorldHint | Scope | Justification |',
    '| --- | --- | --- | --- | --- | --- | --- |',
]

# Mirrors DESTRUCTIVE_WRITE_SCOPE_TOOLS in AppFlowy-Cloud's libs/appflowy-mcp-core/src/auth.rs:
# tools annotated destructive because they overwrite what they change (the first four since
# catalog version 22, update-form and update-form-share since 23, create-reminder since 24),
# which keep the `write` scope they needed before. Change it only together with the server.
DESTRUCTIVE_WRITE_SCOPE_TOOLS = frozenset(
    {'move-pages', 'update-database-row', 'update-task', 'update-reminder', 'update-form',
     'update-form-share', 'create-reminder'})

# Why each tool's annotations are right, from its description, input schema and code. One line
# each, no `|`.
JUSTIFICATIONS = {
    'get-self': 'Returns the signed-in user and the bound workspace; changes nothing.',
    'fetch': "Reads one document's blocks or markdown; changes nothing.",
    'search': 'Searches page titles and content in the bound workspace; changes nothing.',
    'create-pages': 'Adds new pages; nothing existing is changed or removed.',
    'update-page': 'Renames a page, changes its icon or moves it (and its children) to trash, so '
                   'it can hide existing content.',
    'move-pages': "Destructive because it overwrites each listed page's location: its parent and, "
                  'with `prev_view_id`, its place among siblings. Page content and children are '
                  'not modified. Each move needs the right to manage the page and write access to '
                  "the new parent, and a move into the page's own subtree is refused.",
    'duplicate-page': 'Copies a page and its children under the same parent; the original is '
                      'untouched.',
    'append-document-content': 'Inserts new blocks; existing blocks are not changed.',
    'replace-document-content': 'Discards the current document body and rebuilds it from markdown.',
    'create-block': 'Inserts one new block; existing blocks are not changed.',
    'embed-database-view': 'Inserts one new database block into a document, with existing views '
                           'of one database (children of that document) as its tabs; the views, '
                           'their settings and rows are not copied or changed, and existing blocks '
                           'stay as they are.',
    'update-block': 'Overwrites the text of an existing block.',
    'delete-block': 'Removes a block and its children from a document.',
    'get-users': "Lists the workspace's visible members; changes nothing.",
    'get-spaces': "Lists the workspace's top-level spaces; changes nothing.",
    'get-comments': "Lists a document's inline comments; changes nothing.",
    'create-comment': 'Adds a comment; existing comments are not changed.',
    'resolve-comment': 'Resolves or reopens a comment thread, changing its visible state; treated '
                       'as destructive so it needs admin access.',
    'delete-comment': 'Deletes a comment.',
    'get-databases': "Lists the workspace's databases; changes nothing.",
    'get-database-fields': "Lists a database's properties; changes nothing.",
    'query-database': "Pages through a database's rows; changes nothing.",
    'create-database-row': 'Adds one row; existing rows are not changed.',
    'update-database-row': 'Destructive because it overwrites: each cell named in `cells` takes '
                           "the new value, and a supplied `document` replaces the row page's whole "
                           'body. Every other cell is kept. All cells are validated first, so an '
                           'unknown field, unknown option or malformed value rejects the whole '
                           'update before anything changes.',
    'delete-database-rows': 'Permanently deletes rows, their row documents and views; there is no '
                            'row trash.',
    'create-database-field': 'Adds a property; existing properties and cells are not changed.',
    'delete-database-field': 'Removes a property from every view; its cell values stop showing.',
    'update-database-field': 'Renames a property or changes its type or options, which can change '
                             'how existing cells display.',
    'create-view': 'Adds a view (Grid, Board, Calendar, Timeline, Form, Chart or Dashboard) of an '
                   'existing database and removes or overwrites nothing. A Form view also adds a '
                   'Person property named Respondent, which records who submitted each response, '
                   'when no Form of that database links one yet; existing rows are not changed, '
                   'so their Respondent cells stay empty.',
    'get-database-view': "Reads a view's saved filters, sorts and chart or dashboard settings; "
                         'changes nothing and returns no rows.',
    'update-database-view': "Replaces a view's saved filters, sorts, chart settings or dashboard "
                            'widgets with the supplied ones, so the earlier settings are lost; '
                            'rows, fields and source views are never copied or deleted. Refused '
                            'unless `expected_settings_hash` matches the current settings.',
    'get-tasks': "Reads a database's rows as tasks; changes nothing.",
    'create-task': 'Adds one task row; existing rows are not changed.',
    'update-task': 'Destructive because it overwrites the task fields the caller supplies (title, '
                   'status, dates, progress, related rows, categories) and, if `document` is '
                   "given, the row page's whole body; every other cell is kept. Status and "
                   'category options and related row ids are validated before anything changes.',
    'get-reminders': "Lists the caller's own reminders; changes nothing.",
    'create-reminder': "Destructive because, with `row_id`, it writes the new reminder into that "
                       "row's shared date cell, replacing the reminder linked there, possibly "
                       "another member's; that reminder is not deleted but is no longer linked to "
                       "the cell. The cell's date is kept (or set when empty), linking needs write "
                       "access to the database, and the new reminder is the caller's alone. "
                       'Without `row_id` it only adds a reminder.',
    'update-reminder': 'Destructive because it overwrites the fields the caller supplies (time, '
                       "title, message, read state) of one of the caller's own reminders. Other "
                       "people's reminders are out of reach, and the linked page or date cell is "
                       'not changed. Rescheduling makes the reminder active again.',
    'delete-reminder': "Deletes one of the caller's reminders; a linked date cell keeps its date.",
    'get-form': "Reads a Form's respondent title and description, its questions and the fields "
                'it can ask; changes nothing and returns no responses or sharing link.',
    'update-form': 'Destructive because it overwrites only what the caller supplies: the '
                   'respondent title and description, each optional and kept when omitted, and, '
                   'when `questions` is given, the complete included question list in that '
                   'order. A question left out becomes hidden, with its field and response data '
                   'kept, and a listed question keeps each setting it does not supply (required, '
                   'description and its visibility, long answer), except that supplying a '
                   'description shows it unless `description_visible` is false. Refused unless '
                   '`expected_settings_hash` matches the current settings.',
    'get-form-share': "Reads a Form's sharing link and its settings; changes nothing. It also "
                      'needs full access to the Form in AppFlowy.',
    'create-form-share': "Creates a Form's first sharing link, for workspace members unless the "
                         'user asks for a public one, which lets anyone with the link submit '
                         'anonymously; refused when a link already exists, so it never replaces '
                         'one. Needs full access to the Form.',
    'update-form-share': "Destructive because it overwrites the existing link's audience "
                         '(workspace, public or closed), anonymity and expiry: moving a public '
                         'link to workspace or closed stops people outside the workspace from '
                         'submitting, and making it public lets anyone with the link submit '
                         'anonymously. The URL stays the same. Omitted settings are kept except '
                         'anonymity: moving a public link to workspace or closed without '
                         '`anonymous` resets it to false. Needs full access to the Form.',
    'delete-form-share': "Permanently revokes a Form's sharing link, so its URL stops working; the "
                         'Form, its fields and its responses are kept.',
    'reset-form-share': "Revokes a Form's sharing link and issues a new URL, so the old one stops "
                        'working; the Form and its responses are kept. Omitted settings are '
                        'inherited, except that an expired expiry is cleared and anonymity resets '
                        'to false when a public link moves to workspace or closed without '
                        '`anonymous`; `tier` can change the audience (public included), and with no '
                        "active link it creates one with create-form-share's defaults. Needs full "
                        'access to the Form.',
}


def load_catalog():
    return json.loads(CATALOG.read_text())


def scope(tool):
    """The scope a tool needs, decided as McpScope::required_for in auth.rs does: `read` for a
    read-only tool, `admin` for a destructive one outside DESTRUCTIVE_WRITE_SCOPE_TOOLS, else
    `write`."""
    hints = tool['annotations']
    if hints['readOnlyHint']:
        return 'read'
    if hints['destructiveHint'] and tool['name'] not in DESTRUCTIVE_WRITE_SCOPE_TOOLS:
        return 'admin'
    return 'write'


def rows(catalog):
    """The table's lines, header first. Raises ValueError for a tool without a justification, a
    justification without a tool, a hint that is not a boolean or a cell holding `|`."""
    tools = catalog['tools']
    names = [tool['name'] for tool in tools]
    missing = [name for name in names if not JUSTIFICATIONS.get(name, '').strip()]
    stale = sorted(set(JUSTIFICATIONS) - set(names))
    errors = []
    if missing:
        errors.append(f'add a justification for {", ".join(missing)}')
    if stale:
        errors.append(f'remove the justification for {", ".join(stale)} (not in the catalog)')
    lines = list(HEADER)
    for tool in tools:
        hints = tool.get('annotations', {})
        if any(not isinstance(hints.get(hint), bool) for hint in HINTS) or not hints.get('title'):
            errors.append(f'{tool["name"]}: the catalog lacks a title or a boolean hint')
            continue
        cells = [f'`{tool["name"]}`', hints['title'], *(json.dumps(hints[hint]) for hint in HINTS),
                 scope(tool), JUSTIFICATIONS.get(tool['name'], '')]
        if any('|' in cell or '\n' in cell for cell in cells):
            errors.append(f'{tool["name"]}: a cell holds | or a line break')
        lines.append(f'| {" | ".join(cells)} |')
    if errors:
        raise ValueError('scripts/annotation-table.py: ' + '; '.join(errors))
    return lines


def table_span(lines):
    """(start, end) of the table under SECTION among SUBMISSION.md's lines, as a slice. Raises
    ValueError when the section or its table is missing."""
    if SECTION not in lines:
        raise ValueError(f'SUBMISSION.md has no "{SECTION}" section')
    start = lines.index(SECTION) + 1
    while start < len(lines) and not lines[start].startswith('|'):
        if lines[start].startswith('#'):
            raise ValueError(f'SUBMISSION.md: "{SECTION}" has no table')
        start += 1
    end = start
    while end < len(lines) and lines[end].startswith('|'):
        end += 1
    if start == end:
        raise ValueError(f'SUBMISSION.md: "{SECTION}" has no table')
    return start, end


def main(arguments):
    if arguments not in ([], ['--write']):
        print(__doc__, file=sys.stderr)
        return 2
    catalog = load_catalog()
    try:
        table = rows(catalog)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    counts = {name: sum(scope(tool) == name for tool in catalog['tools'])
              for name in ('read', 'write', 'admin')}
    summary = (f'{len(catalog["tools"])} tools (read {counts["read"]}, write {counts["write"]}, '
               f'admin {counts["admin"]}), catalog version {catalog["tools_integrity"]["version"]}')
    if not arguments:
        print('\n'.join(table))
        print(summary, file=sys.stderr)
        return 0
    text = SUBMISSION.read_text()
    lines = text.split('\n')
    try:
        start, end = table_span(lines)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    updated = '\n'.join(lines[:start] + table + lines[end:])
    if updated != text:
        SUBMISSION.write_text(updated)
    print(f'SUBMISSION.md: table {"updated" if updated != text else "unchanged"}; {summary}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
