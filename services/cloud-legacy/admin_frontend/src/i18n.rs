use serde_json::Value;
use std::sync::OnceLock;

const FA_TRANSLATIONS: &str = include_str!("../../../../frontend/resources/translations/fa.json");
const EN_TRANSLATIONS: &str =
  include_str!("../../../../frontend/resources/translations/en-US.json");

pub struct WebConsoleLabels {
  pub nav_navigate: String,
  pub nav_change_password: String,
  pub nav_invite: String,
  pub nav_user_usage: String,
  pub nav_workspace_usage: String,
  pub console_nav_loading: String,
  pub console_nav_retry: String,
  pub workspace_usage_empty: String,
  pub account_delete_confirmation: String,
  pub delete_account: String,
  pub admin: String,
  pub user_panel: String,
  pub logout: String,
  pub open_app: String,
  pub download_app: String,
  pub redirect_title: String,
  pub redirect_body: String,
  pub redirect_link: String,
  pub open_app_title: String,
  pub open_app_fallback: String,
  pub download_app_fallback: String,
  pub login_callback_title: String,
  pub payment_return_title: String,
  pub password_heading: String,
  pub new_password: String,
  pub confirm_password: String,
  pub confirm_change: String,
  pub invite_app_heading: String,
  pub email: String,
  pub invite: String,
  pub shared_workspaces: String,
  pub workspace_invite_heading: String,
  pub workspace_name: String,
  pub owner_name: String,
  pub members: String,
  pub invitation_from_others: String,
  pub workspace_data_unavailable: String,
  pub inviter: String,
  pub action: String,
  pub accept: String,
  pub leave: String,
  pub leave_confirmation: String,
  pub usage_type: String,
  pub usage_current: String,
  pub usage_limit: String,
  pub usage_workspaces: String,
  pub usage_unavailable: String,
  pub document_storage: String,
  pub object_storage: String,
}

pub struct AdminWorkspaceLabels {
  pub nav: String,
  pub load_failed: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub table_caption: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub owner: String,
  pub members: String,
  pub created_at: String,
  pub status: String,
  pub active: String,
  pub deleted: String,
  pub unnamed: String,
  pub unknown_owner: String,
  pub not_recorded: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
  pub view_members: String,
}

pub struct AdminDashboardLabels {
  pub title: String,
  pub description: String,
  pub registered_users: String,
  pub workspaces: String,
  pub invitations: String,
  pub guests: String,
  pub unavailable: String,
}

pub struct AdminHealthLabels {
  pub nav: String,
  pub title: String,
  pub description: String,
  pub cloud: String,
  pub auth: String,
  pub search: String,
  pub sessions: String,
  pub available: String,
  pub not_responding: String,
  pub response_time: String,
  pub milliseconds: String,
  pub health_check_success: String,
  pub health_check_failure: String,
  pub session_check_success: String,
  pub session_check_failure: String,
  pub email_title: String,
  pub email_configured: String,
  pub email_not_configured: String,
  pub email_unavailable: String,
  pub email_config_note: String,
  pub email_test_button: String,
  pub email_test_accepted: String,
  pub sms_title: String,
  pub sms_unavailable: String,
  pub zibal_title: String,
  pub zibal_unavailable: String,
}

pub struct AdminCommerceLabels {
  pub nav: String,
  pub title: String,
  pub description: String,
  pub checkout_unavailable: String,
  pub overview_unavailable: String,
  pub retry: String,
  pub total_revenue: String,
  pub monthly_revenue: String,
  pub total_fees: String,
  pub monthly_fees: String,
  pub total_expenses: String,
  pub monthly_expenses: String,
  pub estimated_profit: String,
  pub monthly_estimated_profit: String,
  pub active_subscriptions: String,
  pub pending_orders: String,
  pub paid_orders_missing_fee: String,
  pub create_order: String,
  pub workspace_id: String,
  pub workspace_picker_help: String,
  pub select_plan: String,
  pub plus: String,
  pub business: String,
  pub monthly: String,
  pub yearly: String,
  pub create_payment_link: String,
  pub payment_link_ready: String,
  pub payment_url: String,
  pub open_payment_page: String,
  pub create_expense: String,
  pub expense_category: String,
  pub expense_description: String,
  pub expense_date: String,
  pub expense_date_hint: String,
  pub invalid_expense_date: String,
  pub amount: String,
  pub record_expense: String,
  pub orders: String,
  pub subscriptions: String,
  pub expenses: String,
  pub no_orders: String,
  pub orders_unavailable: String,
  pub no_subscriptions: String,
  pub subscriptions_unavailable: String,
  pub no_expenses: String,
  pub expenses_unavailable: String,
  pub page: String,
  pub previous: String,
  pub next: String,
  pub email: String,
  pub workspace: String,
  pub plan: String,
  pub billing_period: String,
  pub seats: String,
  pub status: String,
  pub created_at: String,
  pub paid_at: String,
  pub reference_id: String,
  pub starts_at: String,
  pub ends_at: String,
  pub void: String,
  pub void_reason: String,
  pub pending: String,
  pub paid: String,
  pub cancelled: String,
  pub failed: String,
  pub needs_review: String,
  pub active: String,
  pub renewed: String,
  pub expired: String,
  pub voided: String,
  pub result_title: String,
  pub order_id: String,
  pub result_verification_note: String,
}

pub struct AdminUserAccessLabels {
  pub title: String,
  pub active: String,
  pub suspended_until: String,
  pub unknown_status: String,
  pub duration: String,
  pub choose_duration: String,
  pub one_hour: String,
  pub one_day: String,
  pub one_week: String,
  pub thirty_days: String,
  pub suspend: String,
  pub restore: String,
  pub suspend_confirmation: String,
  pub restore_confirmation: String,
  pub unsupported: String,
  pub suspend_success: String,
  pub restore_success: String,
  pub invalid_duration: String,
  pub protected_target: String,
}

pub struct AdminSyncGuideLabels {
  pub nav: String,
  pub title: String,
  pub description: String,
  pub local_data_warning_title: String,
  pub local_data_warning: String,
  pub steps_title: String,
  pub account_title: String,
  pub account_body: String,
  pub connection_title: String,
  pub connection_body: String,
  pub client_title: String,
  pub client_body: String,
  pub diagnostics_title: String,
  pub diagnostics_body: String,
  pub health_link: String,
}

pub struct AdminInvitationLabels {
  pub nav: String,
  pub load_failed: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub table_caption: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub invite_id: String,
  pub invitee: String,
  pub inviter: String,
  pub role: String,
  pub owner_role: String,
  pub member_role: String,
  pub guest_role: String,
  pub unknown_role: String,
  pub status: String,
  pub pending: String,
  pub accepted: String,
  pub rejected: String,
  pub unknown_status: String,
  pub created_at: String,
  pub updated_at: String,
  pub not_recorded: String,
  pub unnamed_workspace: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
  pub actions: String,
  pub cancel: String,
  pub cancel_confirmation: String,
  pub cancel_success: String,
}

pub struct AdminGuestLabels {
  pub nav: String,
  pub load_failed: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub table_caption: String,
  pub guest: String,
  pub guest_id: String,
  pub email: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub joined_at: String,
  pub not_recorded: String,
  pub unnamed_workspace: String,
  pub unknown_guest: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
  pub actions: String,
  pub promote: String,
  pub promote_confirmation: String,
  pub promote_success: String,
  pub remove: String,
  pub remove_confirmation: String,
  pub remove_success: String,
}

pub struct AdminImportLabels {
  pub nav: String,
  pub load_failed: String,
  pub retry: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub table_caption: String,
  pub task_id: String,
  pub user: String,
  pub workspace: String,
  pub file_size: String,
  pub status: String,
  pub created_at: String,
  pub not_recorded: String,
  pub unknown_user: String,
  pub unnamed_workspace: String,
  pub pending: String,
  pub completed: String,
  pub failed: String,
  pub expired: String,
  pub cancelled: String,
  pub unknown_status: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
}

pub struct AdminWorkspaceMemberLabels {
  pub load_failed: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub back: String,
  pub invite_member: String,
  pub invite_email: String,
  pub invite_role: String,
  pub send_invitation: String,
  pub table_caption: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub member: String,
  pub member_id: String,
  pub email: String,
  pub role: String,
  pub owner_role: String,
  pub regular_role: String,
  pub guest_role: String,
  pub unknown_role: String,
  pub joined_at: String,
  pub not_recorded: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
  pub actions: String,
  pub remove_member: String,
  pub remove_member_confirmation: String,
  pub remove_member_success: String,
  pub demote_to_guest: String,
  pub demote_confirmation: String,
  pub demote_success: String,
}

pub fn admin_workspace_labels() -> AdminWorkspaceLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminWorkspaces")
    .and_then(Value::as_object)
    .expect("adminWorkspaces translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminWorkspaces translation: {key}"))
      .to_owned()
  };

  AdminWorkspaceLabels {
    nav: text("nav"),
    load_failed: text("loadFailed"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    table_caption: text("tableCaption"),
    workspace_name: text("workspaceName"),
    workspace_id: text("workspaceId"),
    owner: text("owner"),
    members: text("members"),
    created_at: text("createdAt"),
    status: text("status"),
    active: text("active"),
    deleted: text("deleted"),
    unnamed: text("unnamed"),
    unknown_owner: text("unknownOwner"),
    not_recorded: text("notRecorded"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
    view_members: text("viewMembers"),
  }
}

pub fn admin_dashboard_labels() -> AdminDashboardLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminDashboard")
    .and_then(Value::as_object)
    .expect("adminDashboard translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminDashboard translation: {key}"))
      .to_owned()
  };

  AdminDashboardLabels {
    title: text("title"),
    description: text("description"),
    registered_users: text("registeredUsers"),
    workspaces: text("workspaces"),
    invitations: text("invitations"),
    guests: text("guests"),
    unavailable: text("unavailable"),
  }
}

pub fn admin_health_labels() -> AdminHealthLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminHealth")
    .and_then(Value::as_object)
    .expect("adminHealth translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminHealth translation: {key}"))
      .to_owned()
  };

  AdminHealthLabels {
    nav: text("nav"),
    title: text("title"),
    description: text("description"),
    cloud: text("cloud"),
    auth: text("auth"),
    search: text("search"),
    sessions: text("sessions"),
    available: text("available"),
    not_responding: text("notResponding"),
    response_time: text("responseTime"),
    milliseconds: text("milliseconds"),
    health_check_success: text("healthCheckSuccess"),
    health_check_failure: text("healthCheckFailure"),
    session_check_success: text("sessionCheckSuccess"),
    session_check_failure: text("sessionCheckFailure"),
    email_title: text("emailTitle"),
    email_configured: text("emailConfigured"),
    email_not_configured: text("emailNotConfigured"),
    email_unavailable: text("emailUnavailable"),
    email_config_note: text("emailConfigNote"),
    email_test_button: text("emailTestButton"),
    email_test_accepted: text("emailTestAccepted"),
    sms_title: text("smsTitle"),
    sms_unavailable: text("smsUnavailable"),
    zibal_title: text("zibalTitle"),
    zibal_unavailable: text("zibalUnavailable"),
  }
}

pub fn admin_commerce_labels() -> AdminCommerceLabels {
  let section = translations("fa")
    .get("adminCommerce")
    .and_then(Value::as_object)
    .expect("adminCommerce translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminCommerce translation: {key}"))
      .to_owned()
  };

  AdminCommerceLabels {
    nav: text("nav"),
    title: text("title"),
    description: text("description"),
    checkout_unavailable: text("checkoutUnavailable"),
    overview_unavailable: text("overviewUnavailable"),
    retry: text("retry"),
    total_revenue: text("totalRevenue"),
    monthly_revenue: text("monthlyRevenue"),
    total_fees: text("totalFees"),
    monthly_fees: text("monthlyFees"),
    total_expenses: text("totalExpenses"),
    monthly_expenses: text("monthlyExpenses"),
    estimated_profit: text("estimatedProfit"),
    monthly_estimated_profit: text("monthlyEstimatedProfit"),
    active_subscriptions: text("activeSubscriptions"),
    pending_orders: text("pendingOrders"),
    paid_orders_missing_fee: text("paidOrdersMissingFee"),
    create_order: text("createOrder"),
    workspace_id: text("workspaceId"),
    workspace_picker_help: text("workspacePickerHelp"),
    select_plan: text("selectPlan"),
    plus: text("plus"),
    business: text("business"),
    monthly: text("monthly"),
    yearly: text("yearly"),
    create_payment_link: text("createPaymentLink"),
    payment_link_ready: text("paymentLinkReady"),
    payment_url: text("paymentUrl"),
    open_payment_page: text("openPaymentPage"),
    create_expense: text("createExpense"),
    expense_category: text("expenseCategory"),
    expense_description: text("expenseDescription"),
    expense_date: text("expenseDate"),
    expense_date_hint: text("expenseDateHint"),
    invalid_expense_date: text("invalidExpenseDate"),
    amount: text("amount"),
    record_expense: text("recordExpense"),
    orders: text("orders"),
    subscriptions: text("subscriptions"),
    expenses: text("expenses"),
    no_orders: text("noOrders"),
    orders_unavailable: text("ordersUnavailable"),
    no_subscriptions: text("noSubscriptions"),
    subscriptions_unavailable: text("subscriptionsUnavailable"),
    no_expenses: text("noExpenses"),
    expenses_unavailable: text("expensesUnavailable"),
    page: text("page"),
    previous: text("previous"),
    next: text("next"),
    email: text("email"),
    workspace: text("workspace"),
    plan: text("plan"),
    billing_period: text("billingPeriod"),
    seats: text("seats"),
    status: text("status"),
    created_at: text("createdAt"),
    paid_at: text("paidAt"),
    reference_id: text("referenceId"),
    starts_at: text("startsAt"),
    ends_at: text("endsAt"),
    void: text("void"),
    void_reason: text("voidReason"),
    pending: text("pending"),
    paid: text("paid"),
    cancelled: text("cancelled"),
    failed: text("failed"),
    needs_review: text("needsReview"),
    active: text("active"),
    renewed: text("renewed"),
    expired: text("expired"),
    voided: text("voided"),
    result_title: text("resultTitle"),
    order_id: text("orderId"),
    result_verification_note: text("resultVerificationNote"),
  }
}

pub fn admin_user_access_labels() -> AdminUserAccessLabels {
  let section = translations("fa")
    .get("adminUserAccess")
    .and_then(Value::as_object)
    .expect("adminUserAccess translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminUserAccess translation: {key}"))
      .to_owned()
  };

  AdminUserAccessLabels {
    title: text("title"),
    active: text("active"),
    suspended_until: text("suspendedUntil"),
    unknown_status: text("unknownStatus"),
    duration: text("duration"),
    choose_duration: text("chooseDuration"),
    one_hour: text("oneHour"),
    one_day: text("oneDay"),
    one_week: text("oneWeek"),
    thirty_days: text("thirtyDays"),
    suspend: text("suspend"),
    restore: text("restore"),
    suspend_confirmation: text("suspendConfirmation"),
    restore_confirmation: text("restoreConfirmation"),
    unsupported: text("unsupported"),
    suspend_success: text("suspendSuccess"),
    restore_success: text("restoreSuccess"),
    invalid_duration: text("invalidDuration"),
    protected_target: text("protectedTarget"),
  }
}

pub fn admin_sync_guide_labels() -> AdminSyncGuideLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminSyncGuide")
    .and_then(Value::as_object)
    .expect("adminSyncGuide translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminSyncGuide translation: {key}"))
      .to_owned()
  };

  AdminSyncGuideLabels {
    nav: text("nav"),
    title: text("title"),
    description: text("description"),
    local_data_warning_title: text("localDataWarningTitle"),
    local_data_warning: text("localDataWarning"),
    steps_title: text("stepsTitle"),
    account_title: text("accountTitle"),
    account_body: text("accountBody"),
    connection_title: text("connectionTitle"),
    connection_body: text("connectionBody"),
    client_title: text("clientTitle"),
    client_body: text("clientBody"),
    diagnostics_title: text("diagnosticsTitle"),
    diagnostics_body: text("diagnosticsBody"),
    health_link: text("healthLink"),
  }
}

pub fn admin_invitation_labels() -> AdminInvitationLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminInvitations")
    .and_then(Value::as_object)
    .expect("adminInvitations translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminInvitations translation: {key}"))
      .to_owned()
  };

  AdminInvitationLabels {
    nav: text("nav"),
    load_failed: text("loadFailed"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    table_caption: text("tableCaption"),
    workspace_name: text("workspaceName"),
    workspace_id: text("workspaceId"),
    invite_id: text("inviteId"),
    invitee: text("invitee"),
    inviter: text("inviter"),
    role: text("role"),
    owner_role: text("ownerRole"),
    member_role: text("memberRole"),
    guest_role: text("guestRole"),
    unknown_role: text("unknownRole"),
    status: text("status"),
    pending: text("pending"),
    accepted: text("accepted"),
    rejected: text("rejected"),
    unknown_status: text("unknownStatus"),
    created_at: text("createdAt"),
    updated_at: text("updatedAt"),
    not_recorded: text("notRecorded"),
    unnamed_workspace: text("unnamedWorkspace"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
    actions: text("actions"),
    cancel: text("cancel"),
    cancel_confirmation: text("cancelConfirmation"),
    cancel_success: text("cancelSuccess"),
  }
}

pub fn admin_guest_labels() -> AdminGuestLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminGuests")
    .and_then(Value::as_object)
    .expect("adminGuests translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminGuests translation: {key}"))
      .to_owned()
  };

  AdminGuestLabels {
    nav: text("nav"),
    load_failed: text("loadFailed"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    table_caption: text("tableCaption"),
    guest: text("guest"),
    guest_id: text("guestId"),
    email: text("email"),
    workspace_name: text("workspaceName"),
    workspace_id: text("workspaceId"),
    joined_at: text("joinedAt"),
    not_recorded: text("notRecorded"),
    unnamed_workspace: text("unnamedWorkspace"),
    unknown_guest: text("unknownGuest"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
    actions: text("actions"),
    promote: text("promote"),
    promote_confirmation: text("promoteConfirmation"),
    promote_success: text("promoteSuccess"),
    remove: text("remove"),
    remove_confirmation: text("removeConfirmation"),
    remove_success: text("removeSuccess"),
  }
}

pub fn admin_import_labels() -> AdminImportLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminImports")
    .and_then(Value::as_object)
    .expect("adminImports translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminImports translation: {key}"))
      .to_owned()
  };

  AdminImportLabels {
    nav: text("nav"),
    load_failed: text("loadFailed"),
    retry: text("retry"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    table_caption: text("tableCaption"),
    task_id: text("taskId"),
    user: text("user"),
    workspace: text("workspace"),
    file_size: text("fileSize"),
    status: text("status"),
    created_at: text("createdAt"),
    not_recorded: text("notRecorded"),
    unknown_user: text("unknownUser"),
    unnamed_workspace: text("unnamedWorkspace"),
    pending: text("pending"),
    completed: text("completed"),
    failed: text("failed"),
    expired: text("expired"),
    cancelled: text("cancelled"),
    unknown_status: text("unknownStatus"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
  }
}

pub fn web_console_labels() -> WebConsoleLabels {
  let section = translations("fa")
    .get("webConsole")
    .and_then(Value::as_object)
    .expect("webConsole translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian webConsole translation: {key}"))
      .to_owned()
  };

  WebConsoleLabels {
    nav_navigate: text("navNavigate"),
    nav_change_password: text("navChangePassword"),
    nav_invite: text("navInvite"),
    nav_user_usage: text("navUserUsage"),
    nav_workspace_usage: text("navWorkspaceUsage"),
    console_nav_loading: text("consoleNavLoading"),
    console_nav_retry: text("consoleNavRetry"),
    workspace_usage_empty: text("workspaceUsageEmpty"),
    account_delete_confirmation: text("accountDeleteConfirmation"),
    delete_account: text("deleteAccount"),
    admin: text("admin"),
    user_panel: text("userPanel"),
    logout: text("logout"),
    open_app: text("openApp"),
    download_app: text("downloadApp"),
    redirect_title: text("redirectTitle"),
    redirect_body: text("redirectBody"),
    redirect_link: text("redirectLink"),
    open_app_title: text("openAppTitle"),
    open_app_fallback: text("openAppFallback"),
    download_app_fallback: text("downloadAppFallback"),
    login_callback_title: text("loginCallbackTitle"),
    payment_return_title: text("paymentReturnTitle"),
    password_heading: text("passwordHeading"),
    new_password: text("newPassword"),
    confirm_password: text("confirmPassword"),
    confirm_change: text("confirmChange"),
    invite_app_heading: text("inviteAppHeading"),
    email: text("email"),
    invite: text("invite"),
    shared_workspaces: text("sharedWorkspaces"),
    workspace_invite_heading: text("workspaceInviteHeading"),
    workspace_name: text("workspaceName"),
    owner_name: text("ownerName"),
    members: text("members"),
    invitation_from_others: text("invitationFromOthers"),
    workspace_data_unavailable: text("workspaceDataUnavailable"),
    inviter: text("inviter"),
    action: text("action"),
    accept: text("accept"),
    leave: text("leave"),
    leave_confirmation: text("leaveConfirmation"),
    usage_type: text("usageType"),
    usage_current: text("usageCurrent"),
    usage_limit: text("usageLimit"),
    usage_workspaces: text("usageWorkspaces"),
    usage_unavailable: text("usageUnavailable"),
    document_storage: text("documentStorage"),
    object_storage: text("objectStorage"),
  }
}

pub fn admin_workspace_member_labels() -> AdminWorkspaceMemberLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminWorkspaceMembers")
    .and_then(Value::as_object)
    .expect("adminWorkspaceMembers translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminWorkspaceMembers translation: {key}"))
      .to_owned()
  };

  AdminWorkspaceMemberLabels {
    load_failed: text("loadFailed"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    back: text("back"),
    invite_member: text("inviteMember"),
    invite_email: text("inviteEmail"),
    invite_role: text("inviteRole"),
    send_invitation: text("sendInvitation"),
    table_caption: text("tableCaption"),
    workspace_name: text("workspaceName"),
    workspace_id: text("workspaceId"),
    member: text("member"),
    member_id: text("memberId"),
    email: text("email"),
    role: text("role"),
    owner_role: text("ownerRole"),
    regular_role: text("regularRole"),
    guest_role: text("guestRole"),
    unknown_role: text("unknownRole"),
    joined_at: text("joinedAt"),
    not_recorded: text("notRecorded"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
    actions: text("actions"),
    remove_member: text("removeMember"),
    remove_member_confirmation: text("removeMemberConfirmation"),
    remove_member_success: text("removeMemberSuccess"),
    demote_to_guest: text("demoteToGuest"),
    demote_confirmation: text("demoteConfirmation"),
    demote_success: text("demoteSuccess"),
  }
}

fn translations(locale: &str) -> &'static Value {
  static FA: OnceLock<Value> = OnceLock::new();
  static EN: OnceLock<Value> = OnceLock::new();
  let (cache, source) = if locale == "en-US" {
    (&EN, EN_TRANSLATIONS)
  } else {
    (&FA, FA_TRANSLATIONS)
  };
  cache
    .get_or_init(|| serde_json::from_str(source).expect("console translations must be valid JSON"))
}

#[cfg(test)]
mod tests {
  use super::translations;

  #[test]
  fn web_console_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("webConsole")
        .and_then(serde_json::Value::as_object)
        .expect("web console locale section");
      for key in [
        "navNavigate",
        "navChangePassword",
        "navInvite",
        "navUserUsage",
        "navWorkspaceUsage",
        "consoleNavLoading",
        "consoleNavRetry",
        "workspaceUsageEmpty",
        "accountDeleteConfirmation",
        "deleteAccount",
        "admin",
        "userPanel",
        "logout",
        "openApp",
        "downloadApp",
        "redirectTitle",
        "redirectBody",
        "redirectLink",
        "openAppTitle",
        "openAppFallback",
        "downloadAppFallback",
        "loginCallbackTitle",
        "paymentReturnTitle",
        "passwordHeading",
        "newPassword",
        "confirmPassword",
        "confirmChange",
        "inviteAppHeading",
        "email",
        "invite",
        "sharedWorkspaces",
        "workspaceInviteHeading",
        "workspaceName",
        "ownerName",
        "members",
        "invitationFromOthers",
        "workspaceDataUnavailable",
        "inviter",
        "action",
        "accept",
        "leave",
        "leaveConfirmation",
        "usageType",
        "usageCurrent",
        "usageLimit",
        "usageWorkspaces",
        "usageUnavailable",
        "documentStorage",
        "objectStorage",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_dashboard_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminDashboard")
        .and_then(serde_json::Value::as_object)
        .expect("admin dashboard locale section");
      for key in [
        "title",
        "description",
        "registeredUsers",
        "workspaces",
        "invitations",
        "guests",
        "unavailable",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_health_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminHealth")
        .and_then(serde_json::Value::as_object)
        .expect("admin health locale section");
      for key in [
        "nav",
        "title",
        "description",
        "cloud",
        "auth",
        "search",
        "sessions",
        "available",
        "notResponding",
        "responseTime",
        "milliseconds",
        "healthCheckSuccess",
        "healthCheckFailure",
        "sessionCheckSuccess",
        "sessionCheckFailure",
        "emailTitle",
        "emailConfigured",
        "emailNotConfigured",
        "emailUnavailable",
        "emailConfigNote",
        "emailTestButton",
        "emailTestAccepted",
        "smsTitle",
        "smsUnavailable",
        "zibalTitle",
        "zibalUnavailable",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_commerce_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminCommerce")
        .and_then(serde_json::Value::as_object)
        .expect("admin commerce locale section");
      for key in [
        "nav",
        "title",
        "description",
        "checkoutUnavailable",
        "overviewUnavailable",
        "retry",
        "totalRevenue",
        "monthlyRevenue",
        "totalFees",
        "monthlyFees",
        "totalExpenses",
        "monthlyExpenses",
        "estimatedProfit",
        "monthlyEstimatedProfit",
        "activeSubscriptions",
        "pendingOrders",
        "paidOrdersMissingFee",
        "createOrder",
        "workspaceId",
        "workspacePickerHelp",
        "selectPlan",
        "plus",
        "business",
        "monthly",
        "yearly",
        "createPaymentLink",
        "paymentLinkReady",
        "paymentUrl",
        "openPaymentPage",
        "createExpense",
        "expenseCategory",
        "expenseDescription",
        "amount",
        "recordExpense",
        "orders",
        "subscriptions",
        "expenses",
        "noOrders",
        "ordersUnavailable",
        "noSubscriptions",
        "subscriptionsUnavailable",
        "noExpenses",
        "expensesUnavailable",
        "page",
        "previous",
        "next",
        "email",
        "workspace",
        "plan",
        "billingPeriod",
        "seats",
        "status",
        "createdAt",
        "paidAt",
        "referenceId",
        "startsAt",
        "endsAt",
        "void",
        "voidReason",
        "pending",
        "paid",
        "cancelled",
        "failed",
        "needsReview",
        "active",
        "renewed",
        "expired",
        "voided",
        "resultTitle",
        "orderId",
        "resultVerificationNote",
      ] {
        assert!(
          section
            .get(key)
            .and_then(serde_json::Value::as_str)
            .is_some(),
          "missing {key} for {locale}"
        );
      }
    }
  }

  #[test]
  fn admin_user_access_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminUserAccess")
        .and_then(serde_json::Value::as_object)
        .expect("admin user access locale section");
      for key in [
        "title",
        "active",
        "suspendedUntil",
        "unknownStatus",
        "duration",
        "chooseDuration",
        "oneHour",
        "oneDay",
        "oneWeek",
        "thirtyDays",
        "suspend",
        "restore",
        "suspendConfirmation",
        "restoreConfirmation",
        "unsupported",
        "suspendSuccess",
        "restoreSuccess",
        "invalidDuration",
        "protectedTarget",
      ] {
        assert!(
          section
            .get(key)
            .and_then(serde_json::Value::as_str)
            .is_some(),
          "missing {key} for {locale}"
        );
      }
    }
  }

  #[test]
  fn admin_sync_guide_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminSyncGuide")
        .and_then(serde_json::Value::as_object)
        .expect("admin sync guide locale section");
      for key in [
        "nav",
        "title",
        "description",
        "localDataWarningTitle",
        "localDataWarning",
        "stepsTitle",
        "accountTitle",
        "accountBody",
        "connectionTitle",
        "connectionBody",
        "clientTitle",
        "clientBody",
        "diagnosticsTitle",
        "diagnosticsBody",
        "healthLink",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_workspace_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminWorkspaces")
        .and_then(serde_json::Value::as_object)
        .expect("admin workspace locale section");
      for key in [
        "nav",
        "loadFailed",
        "title",
        "description",
        "total",
        "tableCaption",
        "workspaceName",
        "workspaceId",
        "owner",
        "members",
        "createdAt",
        "status",
        "active",
        "deleted",
        "unnamed",
        "unknownOwner",
        "notRecorded",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
        "viewMembers",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_invitation_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminInvitations")
        .and_then(serde_json::Value::as_object)
        .expect("admin invitation locale section");
      for key in [
        "nav",
        "loadFailed",
        "title",
        "description",
        "total",
        "tableCaption",
        "workspaceName",
        "workspaceId",
        "inviteId",
        "invitee",
        "inviter",
        "role",
        "ownerRole",
        "memberRole",
        "guestRole",
        "unknownRole",
        "status",
        "pending",
        "accepted",
        "rejected",
        "unknownStatus",
        "createdAt",
        "updatedAt",
        "notRecorded",
        "unnamedWorkspace",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
        "actions",
        "cancel",
        "cancelConfirmation",
        "cancelSuccess",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_guest_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminGuests")
        .and_then(serde_json::Value::as_object)
        .expect("admin guest locale section");
      for key in [
        "nav",
        "loadFailed",
        "title",
        "description",
        "total",
        "tableCaption",
        "guest",
        "guestId",
        "email",
        "workspaceName",
        "workspaceId",
        "joinedAt",
        "notRecorded",
        "unnamedWorkspace",
        "unknownGuest",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
        "actions",
        "promote",
        "promoteConfirmation",
        "promoteSuccess",
        "remove",
        "removeConfirmation",
        "removeSuccess",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_import_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminImports")
        .and_then(serde_json::Value::as_object)
        .expect("admin import locale section");
      for key in [
        "nav",
        "loadFailed",
        "retry",
        "title",
        "description",
        "total",
        "tableCaption",
        "taskId",
        "user",
        "workspace",
        "fileSize",
        "status",
        "createdAt",
        "notRecorded",
        "unknownUser",
        "unnamedWorkspace",
        "pending",
        "completed",
        "failed",
        "expired",
        "cancelled",
        "unknownStatus",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }

  #[test]
  fn admin_workspace_member_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminWorkspaceMembers")
        .and_then(serde_json::Value::as_object)
        .expect("admin workspace member locale section");
      for key in [
        "loadFailed",
        "title",
        "description",
        "total",
        "back",
        "inviteMember",
        "inviteEmail",
        "inviteRole",
        "sendInvitation",
        "tableCaption",
        "workspaceName",
        "workspaceId",
        "member",
        "memberId",
        "email",
        "role",
        "ownerRole",
        "regularRole",
        "guestRole",
        "unknownRole",
        "joinedAt",
        "notRecorded",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
        "actions",
        "removeMember",
        "removeMemberConfirmation",
        "removeMemberSuccess",
        "demoteToGuest",
        "demoteConfirmation",
        "demoteSuccess",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }
}
