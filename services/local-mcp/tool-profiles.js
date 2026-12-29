// The management endpoint has its own OAuth audience and a stable, focused
// tool inventory. Keep the full endpoint available for existing clients.
export const MANAGEMENT_TOOLS = [
  'generate_worker_component', 'get_worker_draft', 'list_worker_draft_versions', 'get_worker_draft_version',
  'restore_worker_draft_version',
  'preview_worker_component', 'get_worker_preview', 'call_worker_preview', 'publish_worker_component',
  'create_custom_database_view', 'create_custom_view', 'create_custom_block', 'create_html_element', 'create_custom_page',
  'edit_custom_component',
  'get_worker_component_location', 'install_worker_component', 'remove_worker_component', 'set_custom_block_size',
  'get_worker_instance', 'read_worker_instance', 'call_worker_instance',
  'list_workers', 'get_worker', 'deploy_worker', 'run_worker', 'list_worker_runs', 'share_worker',
  'get_worker_members', 'set_worker_members', 'get_worker_project_summary', 'list_worker_projects', 'get_worker_project', 'deploy_worker_project', 'restore_worker_project',
  'list_worker_secret_names', 'migrate_worker_secrets', 'delete_worker_secret',
  'get_worker_sync_status', 'preview_worker_sync', 'reset_worker_sync',
  'get_worker_managed_databases', 'plan_worker_database', 'manage_worker_database',
  'create_worker_webhook', 'list_worker_webhook_deliveries', 'retry_worker_webhook_delivery',
  'get_worker_webhook_verification', 'set_worker_webhook_verification',
  'search_console_list_connections', 'search_console_list_sites', 'search_console_query',
  'search_console_list_databases', 'search_console_get_database', 'search_console_list_syncs',
  'search_console_configure_sync', 'search_console_sync_now', 'search_console_set_sync_enabled', 'search_console_remove_sync',
  'list_skills', 'search_skills', 'get_skill', 'get_skill_requirements', 'validate_skill', 'list_skill_templates', 'get_skill_template', 'check_skill_capabilities',
  'get_supported_cell_formats', 'validate_database_row', 'preview_create_database_row', 'validate_cell_value',
  'get_operation_status', 'get_operation_result', 'list_failed_operations', 'reconcile_operation', 'resume_operation',
  'check_database_integrity', 'get_database_primary_view', 'restore_database_view', 'repair_database_integrity',
  'list_subtables', 'set_subtable_visibility', 'delete_subtable', 'get_subtable_field', 'create_subtable_field', 'set_subtable_relation', 'update_subtable_field',
  'set_subtable_columns', 'set_subtable_filters', 'set_subtable_sorts',
  'query_subtable_rows', 'list_subtable_rows', 'reorder_subtables', 'create_subtable_row', 'update_subtable_row', 'link_subtable_row', 'unlink_subtable_row', 'delete_subtable_row',
  'get_row_detail_layout', 'set_row_detail_layout', 'reset_row_detail_layout', 'set_row_detail_width',
  'set_row_property_pinned', 'set_row_property_order', 'set_row_detail_tabs',
  'get_capabilities', 'list_page_icons', 'set_page_icon', 'set_page_icon_color', 'get_database_icon', 'set_database_icon', 'set_database_icon_color', 'search_attachments', 'list_attachments', 'semantic_search', 'get_backlinks', 'list_row_attachments', 'attach_file_to_row', 'get_workspace', 'list_spaces', 'get_space', 'create_space', 'update_space', 'get_space_permissions', 'set_space_permissions', 'move_page_to_space', 'list_pages', 'get_page', 'get_page_children', 'create_page', 'update_page', 'move_page', 'reorder_pages',
  'get_document', 'get_document_blocks', 'get_block', 'update_block', 'get_block_rich_text', 'set_block_rich_text', 'set_block_equation', 'append_blocks', 'create_column_layout', 'create_simple_table', 'append_markdown', 'export_document_markdown', 'insert_blocks', 'move_block', 'duplicate_block', 'delete_block', 'replace_document_content',
  'ensure_row_document', 'get_row_document', 'get_row_document_blocks', 'append_row_blocks', 'append_row_markdown', 'replace_row_blocks',
  'append_row_document_blocks', 'update_row_document_block', 'delete_row_document_block', 'move_row_document_block',
  'replace_row_document_blocks', 'batch_update_row_documents',
  'create_database_row_template', 'get_database_row_template', 'list_database_row_templates', 'update_database_row_template',
  'set_default_database_row_template', 'apply_database_row_template', 'delete_database_row_template',
  'list_database_print_templates', 'get_database_print_template', 'create_database_print_template',
  'update_database_print_template', 'delete_database_print_template',
  'convert_row_fields_to_blocks', 'bulk_convert_row_fields_to_blocks',
  'list_row_comments', 'create_row_comment', 'update_row_comment', 'resolve_row_comment', 'delete_row_comment',
  'list_databases', 'list_database_fields', 'get_database',
  'get_database_schema', 'create_database', 'update_database', 'duplicate_database', 'move_database', 'duplicate_page', 'get_database_field', 'create_database_field', 'set_database_select_options',
  'update_database_field', 'create_relation_field', 'repair_self_relation', 'update_relation_field', 'get_relation_schema', 'set_row_relations',
  'add_row_relation', 'remove_row_relation', 'preview_bulk_link_rows', 'bulk_link_rows', 'move_database_row',
  'create_formula_field', 'create_rollup_field', 'preview_formula', 'recalculate_database', 'list_database_views', 'get_database_view', 'get_database_view_order', 'reorder_database_views',
  'create_database_view', 'duplicate_database_view', 'create_linked_database_view', 'update_database_view', 'set_view_layout',
  'get_chart_number_colors', 'set_chart_number_colors', 'set_view_filters', 'set_view_filter_tree', 'set_view_sorts', 'set_view_groups', 'set_view_field_visibility', 'query_database',
  'query_database_view', 'query_database_groups', 'get_database_row', 'create_database_row', 'bulk_create_database_rows', 'duplicate_database_row', 'update_database_row',
  'create_project', 'update_project', 'create_task', 'update_task', 'create_subtask', 'complete_task',
  'add_task_dependency', 'remove_task_dependency', 'assign_task', 'list_overdue_tasks', 'list_my_tasks',
  'get_project_summary', 'get_project_progress', 'create_goal', 'create_key_result', 'update_key_result', 'get_goal_progress', 'create_milestone',
  'preview_project_plan', 'apply_project_plan',
  'bulk_update_database_rows', 'rollback_changes', 'get_computed_field_value', 'list_related_rows',
  'export_database', 'preview_import_database', 'import_database',
  'list_automations', 'get_automation', 'create_automation', 'update_automation', 'enable_automation',
  'disable_automation', 'delete_automation', 'test_automation', 'run_automation', 'get_automation_runs',
  'list_buttons', 'get_button', 'create_button', 'update_button', 'execute_button', 'test_button', 'delete_button', 'get_button_runs',
  'list_recurring_templates', 'get_recurring_template', 'create_recurring_template', 'update_recurring_template',
  'enable_recurring_template', 'disable_recurring_template', 'delete_recurring_template', 'get_recurring_template_runs',
  'create_dashboard', 'resume_mcp_operation', 'get_dashboard', 'update_dashboard', 'add_dashboard_widget',
  'set_dashboard_layout', 'set_dashboard_filters', 'list_templates', 'list_template_categories',
  'list_template_creators', 'get_template', 'apply_template', 'create_template', 'update_template', 'delete_template',
  'preview_changes', 'apply_changes',
  'delete_database_row', 'delete_database', 'delete_database_view', 'delete_database_field',
];

export const MCP_PATH = '/mcp';
export const MANAGEMENT_PATH = '/mcp/manage';
export const COMPACT_PATH = '/mcp/agent';

export function resourceForPath(origin, path = MCP_PATH) {
  return origin + path;
}

export function metadataForPath(origin, path = MCP_PATH) {
  return origin + '/.well-known/oauth-protected-resource' + path;
}

export function validResource(origin, resource) {
  return [MCP_PATH, MANAGEMENT_PATH, COMPACT_PATH].some((path) => resource === resourceForPath(origin, path));
}
