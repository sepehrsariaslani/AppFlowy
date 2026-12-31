#[cfg(test)]
mod tests {
    use askama::Template;

    #[derive(Template)]
    #[template(path = "pages/admin_home.html")]
    struct AdminFixture<'a> {
        user: &'a UserFixture,
        path_prefix: &'a str,
        dashboard_title: &'a str,
        dashboard_description: &'a str,
        dashboard_metrics: &'a [DashboardMetricFixture],
        health_nav_label: &'a str,
        workspaces_nav_label: &'a str,
        invitations_nav_label: &'a str,
        guests_nav_label: &'a str,
        sync_guide_nav_label: &'a str,
        imports_nav_label: &'a str,
        commerce_nav_label: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    struct WebConsoleFixture {
        nav_navigate: &'static str,
        nav_change_password: &'static str,
        nav_invite: &'static str,
        nav_user_usage: &'static str,
        nav_workspace_usage: &'static str,
        console_nav_loading: &'static str,
        account_delete_confirmation: &'static str,
        delete_account: &'static str,
        admin: &'static str,
        user_panel: &'static str,
        logout: &'static str,
        open_app: &'static str,
        download_app: &'static str,
        redirect_title: &'static str,
        redirect_body: &'static str,
        redirect_link: &'static str,
        open_app_title: &'static str,
        open_app_fallback: &'static str,
        download_app_fallback: &'static str,
        login_callback_title: &'static str,
        payment_return_title: &'static str,
    }

    static WEB_CONSOLE_LABELS: WebConsoleFixture = WebConsoleFixture {
        nav_navigate: "ابزارها",
        nav_change_password: "تغییر رمز عبور",
        nav_invite: "دعوت‌ها و فضاهای کاری",
        nav_user_usage: "سهمیهٔ کاربر",
        nav_workspace_usage: "مصرف فضاهای کاری",
        console_nav_loading: "در حال باز کردن بخش…",
        account_delete_confirmation: "با این کار همهٔ داده‌های مرتبط با این حساب پاک می‌شوند.",
        delete_account: "حذف حساب",
        admin: "پنل مدیریت",
        user_panel: "پنل کاربری",
        logout: "خروج",
        open_app: "باز کردن هم‌بافت",
        download_app: "بارگیری هم‌بافت",
        redirect_title: "در حال انتقال…",
        redirect_body: "اگر به‌طور خودکار منتقل نشدید، از پیوند زیر ادامه دهید.",
        redirect_link: "ادامه",
        open_app_title: "در حال باز کردن هم‌بافت",
        open_app_fallback: "اگر برنامه باز نشد، این پیوند را برای بازکردن انتخاب کنید.",
        download_app_fallback: "اگر هم‌بافت نصب نیست، نسخهٔ برنامه را دریافت کنید.",
        login_callback_title: "در حال تکمیل ورود…",
        payment_return_title: "در حال بازگشت به هم‌بافت…",
    };

    struct DashboardMetricFixture {
        label: &'static str,
        value: &'static str,
    }

    static DASHBOARD_METRICS: [DashboardMetricFixture; 4] = [
        DashboardMetricFixture { label: "کاربران ثبت‌شده", value: "2" },
        DashboardMetricFixture { label: "فضاهای کاری", value: "3" },
        DashboardMetricFixture { label: "دعوت‌ها", value: "1" },
        DashboardMetricFixture { label: "مهمان‌های فعال", value: "در دسترس نیست" },
    ];

    fn admin_fixture<'a>(user: &'a UserFixture, path_prefix: &'a str) -> AdminFixture<'a> {
        AdminFixture {
            user,
            path_prefix,
            dashboard_title: "نمای کلی سامانه",
            dashboard_description: "خلاصهٔ زندهٔ کاربران و داده‌های فضای کاری.",
            dashboard_metrics: &DASHBOARD_METRICS,
            health_nav_label: "وضعیت سرویس‌ها",
            workspaces_nav_label: "فهرست فضاهای کاری",
            invitations_nav_label: "فهرست دعوت‌ها",
            guests_nav_label: "فهرست مهمان‌ها",
            sync_guide_nav_label: "راهنمای همگام‌سازی",
            imports_nav_label: "وضعیت واردسازی‌ها",
            commerce_nav_label: "فروش و مالی",
            web_console: &WEB_CONSOLE_LABELS,
        }
    }

    struct SyncGuideLabelsFixture {
        title: &'static str,
        description: &'static str,
        local_data_warning_title: &'static str,
        local_data_warning: &'static str,
        steps_title: &'static str,
        account_title: &'static str,
        account_body: &'static str,
        connection_title: &'static str,
        connection_body: &'static str,
        client_title: &'static str,
        client_body: &'static str,
        diagnostics_title: &'static str,
        diagnostics_body: &'static str,
        health_link: &'static str,
    }

    #[derive(Template)]
    #[template(path = "components/admin_sync_guide.html")]
    struct AdminSyncGuideFixture<'a> {
        labels: &'a SyncGuideLabelsFixture,
    }

    struct UserFixture {
        email: &'static str,
    }

    #[derive(Template)]
    #[template(path = "pages/home.html")]
    struct UserFixturePage<'a> {
        user: &'a UserFixture,
        is_admin: bool,
        path_prefix: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    #[derive(Template)]
    #[template(path = "pages/login.html")]
    struct LegacyLoginFixture<'a> {
        path_prefix: &'a str,
        oauth_providers: &'a [&'a str],
        redirect_to: Option<&'a str>,
        oauth_redirect_to: &'a str,
    }

    #[derive(Template)]
    #[template(path = "pages/login_v2.html")]
    struct LoginV2Fixture<'a> {
        path_prefix: &'a str,
        oauth_providers: &'a [&'a str],
        redirect_to: Option<&'a str>,
        oauth_redirect_to: &'a str,
    }

    #[derive(Template)]
    #[template(path = "pages/redirect.html")]
    struct RedirectFixture<'a> {
        redirect_url: &'a str,
        path_prefix: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    #[derive(Template)]
    #[template(path = "pages/open_appflowy_or_download.html")]
    struct OpenAppFlowyOrDownloadFixture<'a> {
        path_prefix: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    #[derive(Template)]
    #[template(path = "pages/payment_success_redirect.html")]
    struct PaymentSuccessRedirectFixture<'a> {
        path_prefix: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    #[derive(Template)]
    #[template(path = "pages/login_callback.html")]
    struct LoginCallbackFixture<'a> {
        path_prefix: &'a str,
        web_console: &'a WebConsoleFixture,
    }

    struct HealthCheckFixture {
        name: &'static str,
        status: &'static str,
        detail: &'static str,
        is_healthy: bool,
        response_time_ms: u128,
    }

    struct HealthLabelsFixture {
        title: &'static str,
        description: &'static str,
        response_time: &'static str,
        milliseconds: &'static str,
        email_title: &'static str,
        email_configured: &'static str,
        email_not_configured: &'static str,
        email_unavailable: &'static str,
        email_config_note: &'static str,
        email_test_button: &'static str,
        sms_title: &'static str,
        sms_unavailable: &'static str,
        zibal_title: &'static str,
        zibal_unavailable: &'static str,
    }

    #[derive(Template)]
    #[template(path = "components/admin_health.html")]
    struct AdminHealthFixture<'a> {
        checks: &'a [HealthCheckFixture],
        email_configured: bool,
        email_unavailable: bool,
        labels: &'a HealthLabelsFixture,
    }

    struct WorkspaceLabelsFixture {
        load_failed: &'static str,
        title: &'static str,
        description: &'static str,
        total: &'static str,
        table_caption: &'static str,
        workspace_name: &'static str,
        workspace_id: &'static str,
        owner: &'static str,
        members: &'static str,
        created_at: &'static str,
        status: &'static str,
        active: &'static str,
        deleted: &'static str,
        unknown_owner: &'static str,
        not_recorded: &'static str,
        empty: &'static str,
        page: &'static str,
        of: &'static str,
        pagination: &'static str,
        previous: &'static str,
        next: &'static str,
        view_members: &'static str,
    }

    struct WorkspaceRowFixture {
        workspace_id: &'static str,
        workspace_name: &'static str,
        owner_name: &'static str,
        owner_email: &'static str,
        member_count: i64,
        created_at: &'static str,
        is_deleted: bool,
    }

    struct WorkspaceMemberLabelsFixture {
        load_failed: &'static str,
        title: &'static str,
        description: &'static str,
        total: &'static str,
        back: &'static str,
        invite_member: &'static str,
        invite_email: &'static str,
        invite_role: &'static str,
        send_invitation: &'static str,
        regular_role: &'static str,
        guest_role: &'static str,
        table_caption: &'static str,
        workspace_name: &'static str,
        workspace_id: &'static str,
        member: &'static str,
        member_id: &'static str,
        email: &'static str,
        role: &'static str,
        owner_role: &'static str,
        joined_at: &'static str,
        not_recorded: &'static str,
        empty: &'static str,
        page: &'static str,
        of: &'static str,
        pagination: &'static str,
        previous: &'static str,
        next: &'static str,
        actions: &'static str,
        remove_member: &'static str,
        remove_member_confirmation: &'static str,
        remove_member_success: &'static str,
        demote_to_guest: &'static str,
        demote_confirmation: &'static str,
        demote_success: &'static str,
    }

    struct WorkspaceMemberRowFixture {
        user_id: &'static str,
        name: &'static str,
        email: &'static str,
        role: &'static str,
        joined_at: &'static str,
        can_remove: bool,
        can_demote_to_guest: bool,
    }

    struct InvitationLabelsFixture {
        load_failed: &'static str,
        title: &'static str,
        description: &'static str,
        total: &'static str,
        table_caption: &'static str,
        workspace_name: &'static str,
        workspace_id: &'static str,
        invite_id: &'static str,
        invitee: &'static str,
        inviter: &'static str,
        role: &'static str,
        status: &'static str,
        created_at: &'static str,
        updated_at: &'static str,
        not_recorded: &'static str,
        empty: &'static str,
        page: &'static str,
        of: &'static str,
        pagination: &'static str,
        previous: &'static str,
        next: &'static str,
        actions: &'static str,
        cancel: &'static str,
        cancel_confirmation: &'static str,
        cancel_success: &'static str,
    }

    struct InvitationRowFixture {
        invite_id: &'static str,
        workspace_id: &'static str,
        workspace_name: &'static str,
        invitee_email: &'static str,
        inviter_name: &'static str,
        inviter_email: &'static str,
        role: &'static str,
        status: &'static str,
        is_pending: bool,
        created_at: &'static str,
        updated_at: &'static str,
    }

    struct GuestLabelsFixture {
        load_failed: &'static str,
        title: &'static str,
        description: &'static str,
        total: &'static str,
        table_caption: &'static str,
        guest: &'static str,
        guest_id: &'static str,
        email: &'static str,
        workspace_name: &'static str,
        workspace_id: &'static str,
        joined_at: &'static str,
        not_recorded: &'static str,
        unknown_guest: &'static str,
        empty: &'static str,
        page: &'static str,
        of: &'static str,
        pagination: &'static str,
        previous: &'static str,
        next: &'static str,
        actions: &'static str,
        promote: &'static str,
        promote_confirmation: &'static str,
        promote_success: &'static str,
        remove: &'static str,
        remove_confirmation: &'static str,
        remove_success: &'static str,
    }

    struct GuestRowFixture {
        guest_id: &'static str,
        guest_name: &'static str,
        guest_email: &'static str,
        workspace_id: &'static str,
        workspace_name: &'static str,
        joined_at: &'static str,
    }

    struct ImportLabelsFixture {
        load_failed: &'static str,
        retry: &'static str,
        title: &'static str,
        description: &'static str,
        total: &'static str,
        table_caption: &'static str,
        task_id: &'static str,
        user: &'static str,
        workspace: &'static str,
        file_size: &'static str,
        status: &'static str,
        created_at: &'static str,
        not_recorded: &'static str,
        empty: &'static str,
        page: &'static str,
        of: &'static str,
        pagination: &'static str,
        previous: &'static str,
        next: &'static str,
    }

    struct ImportRowFixture {
        task_id: &'static str,
        user_name: &'static str,
        user_email: &'static str,
        workspace_name: &'static str,
        workspace_id: &'static str,
        file_size: &'static str,
        status: &'static str,
        created_at: &'static str,
    }

    #[derive(Template)]
    #[template(path = "components/admin_imports.html")]
    struct AdminImportsFixture<'a> {
        rows: &'a [ImportRowFixture],
        data_unavailable: bool,
        total_count: i64,
        current_page: u32,
        page_count: u32,
        previous_page: u32,
        next_page: u32,
        show_previous: bool,
        show_next: bool,
        labels: &'a ImportLabelsFixture,
    }

    #[derive(Template)]
    #[template(path = "components/admin_guests.html")]
    struct AdminGuestsFixture<'a> {
        rows: &'a [GuestRowFixture],
        data_unavailable: bool,
        total_count: i64,
        current_page: u32,
        page_count: u32,
        previous_page: u32,
        next_page: u32,
        show_previous: bool,
        show_next: bool,
        labels: &'a GuestLabelsFixture,
    }

    #[derive(Template)]
    #[template(path = "components/admin_invitations.html")]
    struct AdminInvitationsFixture<'a> {
        rows: &'a [InvitationRowFixture],
        data_unavailable: bool,
        total_count: i64,
        current_page: u32,
        page_count: u32,
        previous_page: u32,
        next_page: u32,
        show_previous: bool,
        show_next: bool,
        labels: &'a InvitationLabelsFixture,
    }

    #[derive(Template)]
    #[template(path = "components/admin_workspaces.html")]
    struct AdminWorkspacesFixture<'a> {
        rows: &'a [WorkspaceRowFixture],
        total_count: i64,
        current_page: u32,
        page_count: u32,
        previous_page: u32,
        next_page: u32,
        show_previous: bool,
        show_next: bool,
        data_unavailable: bool,
        labels: &'a WorkspaceLabelsFixture,
    }

    #[derive(Template)]
    #[template(path = "components/admin_workspace_members.html")]
    struct AdminWorkspaceMembersFixture<'a> {
        rows: &'a [WorkspaceMemberRowFixture],
        workspace_id: &'a str,
        workspace_name: &'a str,
        refresh_url: &'a str,
        total_count: i64,
        current_page: u32,
        page_count: u32,
        previous_page: u32,
        next_page: u32,
        show_previous: bool,
        show_next: bool,
        data_unavailable: bool,
        labels: &'a WorkspaceMemberLabelsFixture,
    }

    #[test]
    fn admin_health_lists_live_services_in_persian() {
        let checks = [
            HealthCheckFixture {
                name: "ورود کاربران",
                status: "در دسترس",
                detail: "بررسی سلامت موفق بود.",
                is_healthy: true,
                response_time_ms: 18,
            },
            HealthCheckFixture {
                name: "جست‌وجو",
                status: "پاسخ‌گو نیست",
                detail: "اتصال یا بررسی سلامت سرویس ناموفق بود.",
                is_healthy: false,
                response_time_ms: 3000,
            },
        ];
        let labels = HealthLabelsFixture {
            title: "سلامت سرویس‌های هم‌بافت",
            description: "وضعیت لحظه‌ای سرویس‌هایی که برای ورود و کار کنسول لازم‌اند.",
            response_time: "زمان پاسخ",
            milliseconds: "میلی‌ثانیه",
            email_title: "ایمیل‌های سامانه",
            email_configured: "SMTP تنظیم شده است.",
            email_not_configured: "SMTP تنظیم نشده است.",
            email_unavailable: "وضعیت ایمیل خوانده نشد.",
            email_config_note: "گذرواژه نمایش داده نمی‌شود.",
            email_test_button: "ارسال آزمایشی به ایمیل حساب من",
            sms_title: "پیامک",
            sms_unavailable: "ارسال پیامک در دسترس نیست.",
            zibal_title: "درگاه Zibal",
            zibal_unavailable: "اتصال Zibal در دسترس نیست.",
        };
        let html = AdminHealthFixture {
            checks: &checks,
            email_configured: true,
            email_unavailable: false,
            labels: &labels,
        }.render().unwrap();

        assert!(html.contains(r#"data-console-section="health""#));
        assert!(html.contains("سلامت سرویس‌های هم‌بافت"));
        assert!(html.contains("وضعیت لحظه‌ای سرویس‌هایی که برای ورود و کار کنسول لازم‌اند."));
        assert!(html.contains(r#"data-health-state="healthy""#));
        assert!(html.contains(r#"data-health-state="unavailable""#));
        assert!(html.contains("ورود کاربران"));
        assert!(html.contains("جست‌وجو"));
        assert!(html.contains("زمان پاسخ: <strong>18 میلی‌ثانیه</strong>"));
        assert!(html.contains("زمان پاسخ: <strong>3000 میلی‌ثانیه</strong>"));
        assert!(html.contains("ایمیل‌های سامانه"));
        assert!(html.contains("admin/integrations/email-test"));
        assert!(html.contains("ارسال پیامک در دسترس نیست."));
        assert!(html.contains("اتصال Zibal در دسترس نیست."));

        let unconfigured = AdminHealthFixture {
            checks: &checks,
            email_configured: false,
            email_unavailable: false,
            labels: &labels,
        }.render().unwrap();
        assert!(unconfigured.contains("SMTP تنظیم نشده است."));
        assert!(unconfigured.contains("type=\"submit\" disabled"));
    }

    #[test]
    fn admin_sync_guide_explains_local_data_risk_and_service_health_scope() {
        let labels = SyncGuideLabelsFixture {
            title: "عیب‌یابی همگام‌سازی",
            description: "کنسول وضعیت صف تغییرات دستگاه را نمی‌خواند.",
            local_data_warning_title: "پیش از پاک‌کردن دادهٔ برنامه",
            local_data_warning: "تغییرات در انتظار را بررسی کنید.",
            steps_title: "مراحل بررسی",
            account_title: "حساب و فضای کاری",
            account_body: "حساب درست را بررسی کنید.",
            connection_title: "شبکه و نشانی سرور",
            connection_body: "اتصال WebSocket باید برقرار باشد.",
            client_title: "وضعیت برنامه",
            client_body: "نشانگر همگام‌سازی برنامه را بررسی کنید.",
            diagnostics_title: "گزارش عیب‌یابی",
            diagnostics_body: "گزارش ممکن است متن ویرایش‌ها را ثبت کند.",
            health_link: "بررسی سلامت سرویس‌ها",
        };
        let html = AdminSyncGuideFixture { labels: &labels }.render().unwrap();

        assert!(html.contains(r#"data-console-section="sync-guide""#));
        assert!(html.contains("پیش از پاک‌کردن دادهٔ برنامه"));
        assert!(html.contains("کنسول وضعیت صف تغییرات دستگاه را نمی‌خواند."));
        assert!(html.contains("گزارش ممکن است متن ویرایش‌ها را ثبت کند."));
        assert!(html.contains(r#"hx-get="../../web/components/admin/health""#));
        assert!(html.contains(r##"hx-target="#sidebar-content""##));
    }

    #[test]
    fn admin_workspace_list_renders_owner_status_and_pagination_safely() {
        let rows = [WorkspaceRowFixture {
            workspace_id: "8f8b50aa-8dcb-4139-bb56-0883a221416e",
            workspace_name: "فضای <اصلی>",
            owner_name: "مالک",
            owner_email: "owner@example.invalid",
            member_count: 3,
            created_at: "2026-12-12T10:00:00Z",
            is_deleted: true,
        }];
        let labels = WorkspaceLabelsFixture {
            load_failed: "بارگذاری فضای کاری در دسترس نیست.",
            title: "فضاهای کاری",
            description: "فهرست سراسری فضاهای کاری ثبت‌شده در سرویس هم‌بافت.",
            total: "تعداد فضاهای کاری",
            table_caption: "فهرست فضاهای کاری",
            workspace_name: "نام فضا",
            workspace_id: "شناسهٔ فضا",
            owner: "مالک",
            members: "اعضای عادی",
            created_at: "زمان ایجاد",
            status: "وضعیت",
            active: "فعال",
            deleted: "حذف‌شده",
            unknown_owner: "مالک ثبت نشده",
            not_recorded: "ثبت نشده",
            empty: "فضای کاری برای نمایش وجود ندارد.",
            page: "صفحه",
            of: "از",
            pagination: "صفحه‌بندی",
            previous: "صفحهٔ قبل",
            next: "صفحهٔ بعد",
            view_members: "نمایش اعضا",
        };
        let html = AdminWorkspacesFixture {
            rows: &rows,
            total_count: 51,
            current_page: 2,
            page_count: 2,
            previous_page: 1,
            next_page: 3,
            show_previous: true,
            show_next: false,
            data_unavailable: false,
            labels: &labels,
        }
        .render()
        .unwrap();

        assert!(html.contains(r#"data-console-section="workspaces""#));
        assert!(html.contains("فضاهای کاری"));
        assert!(html.contains("&lt;اصلی&gt;"));
        assert!(html.contains("owner@example.invalid"));
        assert!(html.contains("حذف‌شده"));
        assert!(html.contains("تعداد فضاهای کاری"));
        assert!(html.contains("نمایش اعضا"));
        assert!(html.contains("workspaces/8f8b50aa-8dcb-4139-bb56-0883a221416e/members"));
        assert!(html.contains("page=1&amp;page_size=50"));
        assert!(!html.contains("page=3&amp;page_size=50"));
        assert!(!html.contains("<اصلی>"));

        let unavailable_html = AdminWorkspacesFixture {
            rows: &[],
            total_count: 0,
            current_page: 1,
            page_count: 0,
            previous_page: 0,
            next_page: 2,
            show_previous: false,
            show_next: false,
            data_unavailable: true,
            labels: &labels,
        }
        .render()
        .unwrap();
        assert!(unavailable_html.contains("role=\"status\">بارگذاری فضای کاری در دسترس نیست."));
        assert!(!unavailable_html.contains("تعداد فضاهای کاری"));
        assert!(!unavailable_html.contains("فضای کاری برای نمایش وجود ندارد."));
    }

    #[test]
    fn admin_workspace_members_renders_roles_and_escapes_data() {
        let rows = [
            WorkspaceMemberRowFixture {
                user_id: "8f8b50aa-8dcb-4139-bb56-0883a221416e",
                name: "<مالک اصلی>",
                email: "owner@example.invalid",
                role: "مالک",
                joined_at: "2026-12-12T10:00:00Z",
                can_remove: false,
                can_demote_to_guest: false,
            },
            WorkspaceMemberRowFixture {
                user_id: "337b88de-ab36-49ce-aab6-bec4e2a53a98",
                name: "عضو نمونه",
                email: "member@example.invalid",
                role: "عضو عادی",
                joined_at: "2026-12-12T11:00:00Z",
                can_remove: true,
                can_demote_to_guest: true,
            },
        ];
        let labels = WorkspaceMemberLabelsFixture {
            load_failed: "بارگذاری اعضا در دسترس نیست.",
            title: "اعضای فضای کاری",
            description: "اعضای فعال و نقش‌ها را ببینید و دعوت بفرستید.",
            total: "تعداد اعضا",
            back: "بازگشت به فضاهای کاری",
            invite_member: "دعوت از عضو جدید",
            invite_email: "نشانی ایمیل",
            invite_role: "نقش دسترسی",
            send_invitation: "ارسال دعوت‌نامه",
            regular_role: "عضو عادی",
            guest_role: "مهمان",
            table_caption: "فهرست اعضا",
            workspace_name: "نام فضا",
            workspace_id: "شناسهٔ فضا",
            member: "عضو",
            member_id: "شناسهٔ کاربر",
            email: "ایمیل",
            role: "نقش",
            owner_role: "مالک",
            joined_at: "زمان عضویت",
            not_recorded: "ثبت نشده",
            empty: "عضوی برای نمایش وجود ندارد.",
            page: "صفحه",
            of: "از",
            pagination: "صفحه‌بندی اعضا",
            previous: "صفحهٔ قبل",
            next: "صفحهٔ بعد",
            actions: "عملیات",
            remove_member: "حذف از فضا",
            remove_member_confirmation: "دسترسی عضو حذف شود؟",
            remove_member_success: "دسترسی عضو حذف شد.",
            demote_to_guest: "تبدیل به مهمان",
            demote_confirmation: "نقش این عضو به مهمان تغییر کند؟",
            demote_success: "نقش عضو به مهمان تغییر کرد.",
        };
        let html = AdminWorkspaceMembersFixture {
            rows: &rows,
            workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
            workspace_name: "فضای کاری نمونه",
            refresh_url: "../../web/components/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/members?page=2&page_size=50",
            total_count: 51,
            current_page: 2,
            page_count: 2,
            previous_page: 1,
            next_page: 3,
            show_previous: true,
            show_next: false,
            data_unavailable: false,
            labels: &labels,
        }
        .render()
        .unwrap();

        assert!(html.contains(r#"data-console-section="workspace-members""#));
        assert!(html.contains("بازگشت به فضاهای کاری"));
        assert!(html.contains("دعوت از عضو جدید"));
        assert!(html.contains(
            "hx-post=\"../../web-api/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/invite\""
        ));
        assert!(html.contains(
            r#"name="email" type="email" dir="ltr" maxlength="320" autocomplete="email" required"#
        ));
        assert!(html.contains(r#"name="role""#));
        assert!(html.contains(r#"<option value="member">"#));
        assert!(html.contains(r#"<option value="guest">"#));
        assert!(html.contains("&lt;مالک اصلی&gt;"));
        assert!(html.contains("owner@example.invalid"));
        assert!(html.contains("مالک"));
        assert!(html.contains("member@example.invalid"));
        assert!(html.contains("data-remove-success=\"دسترسی عضو حذف شد.\""));
        assert!(html.contains(r#"hx-trigger="adminWorkspaceMembersUpdated from:body""#));
        assert!(html.contains("تبدیل به مهمان"));
        assert!(html.contains("نقش این عضو به مهمان تغییر کند؟"));
        assert!(html.contains("data-demote-success=\"نقش عضو به مهمان تغییر کرد.\""));
        assert!(html.contains(
            "hx-post=\"../../web-api/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/members/337b88de-ab36-49ce-aab6-bec4e2a53a98/demote\""
        ));
        assert!(html.contains(
            "data-refresh-url=\"../../web/components/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/members?page=2&amp;page_size=50\""
        ));
        assert!(html.contains(
            "hx-delete=\"../../web-api/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/members/337b88de-ab36-49ce-aab6-bec4e2a53a98\""
        ));
        assert_eq!(html.matches("hx-delete=").count(), 1, "owner action must be hidden");
        assert_eq!(html.matches("/demote\"").count(), 1, "owner role change must be hidden");
        assert!(html.contains("page=1&amp;page_size=50"));
        assert!(!html.contains("<مالک اصلی>"));

        let unavailable_html = AdminWorkspaceMembersFixture {
            rows: &[],
            workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
            workspace_name: "ثبت نشده",
            refresh_url: "../../web/components/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/members?page=1&page_size=50",
            total_count: 0,
            current_page: 1,
            page_count: 0,
            previous_page: 0,
            next_page: 2,
            show_previous: false,
            show_next: false,
            data_unavailable: true,
            labels: &labels,
        }
        .render()
        .unwrap();
        assert!(unavailable_html.contains("role=\"status\">بارگذاری اعضا در دسترس نیست."));
        assert!(!unavailable_html.contains("عضوی برای نمایش وجود ندارد."));
        assert!(!html.contains("page=3&amp;page_size=50"));
    }

    #[test]
    fn admin_invitation_list_renders_translated_values_and_escapes_data() {
        let rows = [
            InvitationRowFixture {
                invite_id: "8f8b50aa-8dcb-4139-bb56-0883a221416e",
                workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
                workspace_name: "فضای <اصلی>",
                invitee_email: "<guest>@example.invalid",
                inviter_name: "دعوت‌کننده",
                inviter_email: "owner@example.invalid",
                role: "مهمان",
                status: "در انتظار",
                is_pending: true,
                created_at: "2026-12-12T10:00:00Z",
                updated_at: "2026-12-12T10:30:00Z",
            },
            InvitationRowFixture {
                invite_id: "4e479e98-4a2d-4c48-9b29-846a0a5d122c",
                workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
                workspace_name: "فضای اصلی",
                invitee_email: "accepted@example.invalid",
                inviter_name: "دعوت‌کننده",
                inviter_email: "owner@example.invalid",
                role: "عضو",
                status: "پذیرفته‌شده",
                is_pending: false,
                created_at: "2026-12-12T10:00:00Z",
                updated_at: "2026-12-12T10:30:00Z",
            },
        ];
        let labels = InvitationLabelsFixture {
            load_failed: "فهرست دعوت‌ها در دسترس نیست.",
            title: "دعوت‌های فضاهای کاری",
            description: "دعوت‌های ثبت‌شده؛ دعوت‌های درانتظار قابل لغو هستند.",
            total: "تعداد دعوت‌ها",
            table_caption: "فهرست دعوت‌ها",
            workspace_name: "فضای کاری",
            workspace_id: "شناسهٔ فضا",
            invite_id: "شناسهٔ دعوت",
            invitee: "دعوت‌شده",
            inviter: "دعوت‌کننده",
            role: "نقش",
            status: "وضعیت",
            created_at: "زمان ارسال",
            updated_at: "آخرین تغییر",
            not_recorded: "ثبت نشده",
            empty: "دعوتی برای نمایش وجود ندارد.",
            page: "صفحه",
            of: "از",
            pagination: "صفحه‌بندی دعوت‌ها",
            previous: "صفحهٔ قبل",
            next: "صفحهٔ بعد",
            actions: "عملیات",
            cancel: "لغو دعوت",
            cancel_confirmation: "دعوت درانتظار لغو شود؟",
            cancel_success: "دعوت درانتظار لغو شد.",
        };
        let html = AdminInvitationsFixture {
            rows: &rows,
            data_unavailable: false,
            total_count: 51,
            current_page: 2,
            page_count: 2,
            previous_page: 1,
            next_page: 3,
            show_previous: true,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();

        assert!(html.contains(r#"data-console-section="invitations""#));
        assert!(html.contains("دعوت‌های فضاهای کاری"));
        assert!(html.contains("&lt;guest&gt;@example.invalid"));
        assert!(html.contains("&lt;اصلی&gt;"));
        assert!(html.contains("مهمان"));
        assert!(html.contains("در انتظار"));
        assert!(html.contains("hx-delete=\"../../web-api/admin/invitations/8f8b50aa-8dcb-4139-bb56-0883a221416e/cancel\""));
        assert!(html.contains("دعوت درانتظار لغو شود؟"));
        assert!(!html.contains("hx-delete=\"../../web-api/admin/invitations/4e479e98-4a2d-4c48-9b29-846a0a5d122c/cancel\""));
        assert!(html.contains("data-cancel-success=\"دعوت درانتظار لغو شد.\""));
        assert!(html.contains("page=1&amp;page_size=50"));
        assert!(!html.contains("<guest>"));
        assert!(!html.contains("<اصلی>"));
        assert!(!html.contains("page=3&amp;page_size=50"));

        let unavailable_html = AdminInvitationsFixture {
            rows: &[],
            data_unavailable: true,
            total_count: 0,
            current_page: 1,
            page_count: 1,
            previous_page: 0,
            next_page: 2,
            show_previous: false,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();
        assert!(unavailable_html.contains("role=\"status\">فهرست دعوت‌ها در دسترس نیست."));
        assert!(!unavailable_html.contains("تعداد دعوت‌ها"));
        assert!(!unavailable_html.contains("دعوتی برای نمایش وجود ندارد."));
        assert!(!unavailable_html.contains("<table"));
    }

    #[test]
    fn admin_guest_list_renders_translated_values_and_escapes_data() {
        let rows = [GuestRowFixture {
            guest_id: "8f8b50aa-8dcb-4139-bb56-0883a221416e",
            guest_name: "مهمان <ویژه>",
            guest_email: "<guest>@example.invalid",
            workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
            workspace_name: "فضای <اصلی>",
            joined_at: "2026-12-12T10:30:00Z",
        }];
        let labels = GuestLabelsFixture {
            load_failed: "فهرست مهمان‌ها در دسترس نیست.",
            title: "مهمان‌های فضاهای کاری",
            description: "مهمان فعال را به عضو تبدیل یا از فضا حذف کنید.",
            total: "تعداد مهمان‌ها",
            table_caption: "فهرست مهمان‌ها",
            guest: "مهمان",
            guest_id: "شناسهٔ کاربر",
            email: "ایمیل",
            workspace_name: "فضای کاری",
            workspace_id: "شناسهٔ فضا",
            joined_at: "زمان عضویت",
            not_recorded: "ثبت نشده",
            unknown_guest: "نام ثبت نشده",
            empty: "مهمانی برای نمایش وجود ندارد.",
            page: "صفحه",
            of: "از",
            pagination: "صفحه‌بندی مهمان‌ها",
            previous: "صفحهٔ قبل",
            next: "صفحهٔ بعد",
            actions: "عملیات",
            promote: "تبدیل به عضو",
            promote_confirmation: "دسترسی مهمان عوض شود؟",
            promote_success: "دسترسی مهمان تغییر کرد.",
            remove: "حذف از فضا",
            remove_confirmation: "مهمان از این فضا حذف شود؟",
            remove_success: "مهمان حذف شد.",
        };
        let html = AdminGuestsFixture {
            rows: &rows,
            data_unavailable: false,
            total_count: 51,
            current_page: 2,
            page_count: 2,
            previous_page: 1,
            next_page: 3,
            show_previous: true,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();

        assert!(html.contains(r#"data-console-section="guests""#));
        assert!(html.contains("مهمان‌های فضاهای کاری"));
        assert!(html.contains("&lt;guest&gt;@example.invalid"));
        assert!(html.contains("&lt;ویژه&gt;"));
        assert!(html.contains("&lt;اصلی&gt;"));
        assert!(html.contains("hx-post=\"../../web-api/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/guests/8f8b50aa-8dcb-4139-bb56-0883a221416e/promote\""));
        assert!(html.contains("hx-delete=\"../../web-api/admin/workspaces/a7e214a2-65a1-499c-ae69-68f29bedf4e1/guests/8f8b50aa-8dcb-4139-bb56-0883a221416e/remove\""));
        assert!(html.contains("دسترسی مهمان عوض شود؟"));
        assert!(html.contains("مهمان از این فضا حذف شود؟"));
        assert!(html.contains("page=1&amp;page_size=50"));
        assert!(!html.contains("<guest>"));
        assert!(!html.contains("<ویژه>"));
        assert!(!html.contains("<اصلی>"));
        assert!(!html.contains("page=3&amp;page_size=50"));

        let unavailable_html = AdminGuestsFixture {
            rows: &[],
            data_unavailable: true,
            total_count: 0,
            current_page: 1,
            page_count: 1,
            previous_page: 0,
            next_page: 2,
            show_previous: false,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();
        assert!(unavailable_html.contains("role=\"status\">فهرست مهمان‌ها در دسترس نیست."));
        assert!(!unavailable_html.contains("تعداد مهمان‌ها"));
        assert!(!unavailable_html.contains("مهمانی برای نمایش وجود ندارد."));
        assert!(!unavailable_html.contains("<table"));
    }

    #[test]
    fn admin_import_list_renders_real_status_fields_without_private_file_data() {
        let rows = [ImportRowFixture {
            task_id: "8f8b50aa-8dcb-4139-bb56-0883a221416e",
            user_name: "کاربر <آزمایشی>",
            user_email: "user@example.invalid",
            workspace_name: "فضای <اصلی>",
            workspace_id: "a7e214a2-65a1-499c-ae69-68f29bedf4e1",
            file_size: "1.2 kB",
            status: "در انتظار یا در حال اجرا",
            created_at: "2026-12-12T10:30:00Z",
        }];
        let labels = ImportLabelsFixture {
            load_failed: "وضعیت واردسازی‌ها در دسترس نیست.",
            retry: "تلاش دوباره",
            title: "کارهای واردسازی",
            description: "وضعیت واقعی؛ نشانی فایل نمایش داده نمی‌شود.",
            total: "تعداد کارها",
            table_caption: "فهرست کارهای واردسازی",
            task_id: "شناسهٔ کار",
            user: "کاربر",
            workspace: "فضای کاری",
            file_size: "حجم فایل",
            status: "وضعیت",
            created_at: "زمان ثبت",
            not_recorded: "ثبت نشده",
            empty: "کاری برای نمایش نیست.",
            page: "صفحه",
            of: "از",
            pagination: "صفحه‌بندی کارها",
            previous: "صفحهٔ قبل",
            next: "صفحهٔ بعد",
        };
        let html = AdminImportsFixture {
            rows: &rows,
            data_unavailable: false,
            total_count: 51,
            current_page: 2,
            page_count: 2,
            previous_page: 1,
            next_page: 3,
            show_previous: true,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();

        assert!(html.contains(r#"data-console-section="imports""#));
        assert!(html.contains("hx-get=\"../../web/components/admin/imports?page=1&amp;page_size=50\""));
        assert!(html.contains("&lt;آزمایشی&gt;"));
        assert!(html.contains("&lt;اصلی&gt;"));
        assert!(html.contains("در انتظار یا در حال اجرا"));
        assert!(html.contains("1.2 kB"));
        assert!(!html.contains("<آزمایشی>"));
        assert!(!html.contains("presigned"));
        assert!(!html.contains("file_url"));
        assert!(!html.contains("page=3&amp;page_size=50"));

        let unavailable_html = AdminImportsFixture {
            rows: &[],
            data_unavailable: true,
            total_count: 0,
            current_page: 1,
            page_count: 1,
            previous_page: 0,
            next_page: 2,
            show_previous: false,
            show_next: false,
            labels: &labels,
        }
        .render()
        .unwrap();
        assert!(unavailable_html.contains(r#"data-console-unavailable="true""#));
        assert!(unavailable_html.contains("وضعیت واردسازی‌ها در دسترس نیست."));
        assert!(unavailable_html.contains("تلاش دوباره"));
        assert!(!unavailable_html.contains("کاری برای نمایش نیست."));
    }

    #[test]
    fn hambaft_login_uses_persian_labels_and_only_configured_oauth_providers() {
        let html = LoginV2Fixture {
            path_prefix: "/hambaft-console",
            oauth_providers: &[],
            redirect_to: Some("/hambaft-console/web/admin/home"),
            oauth_redirect_to: "/hambaft-console/web/login-callback",
        }
        .render()
        .unwrap();

        for expected in [
            r#"<html lang="fa" dir="rtl">"#,
            "ورود به هم‌بافت",
            r#"<label for="email">نشانی ایمیل</label>"#,
            "ایمیل خود را وارد کنید",
            "دریافت پیوند ورود",
            "برای ساخت یا بازیابی حساب هم‌بافت، با مدیر سامانه تماس بگیرید.",
            r#"hx-post="../web-api/signin""#,
            r#"name="redirect_to" value="/hambaft-console/web/admin/home""#,
        ] {
            assert!(html.contains(expected), "missing {expected}");
        }
        assert!(!html.contains("Continue with"));
        assert!(!html.contains("Google"));
        assert!(!html.contains("Apple"));
        assert!(!html.contains("Github"));
        assert!(!html.contains("Discord"));
    }

    #[test]
    fn legacy_console_login_is_persian_without_changing_form_contracts() {
        let html = LegacyLoginFixture {
            path_prefix: "/console-test",
            oauth_providers: &["Google"],
            redirect_to: Some("/console-test/admin/home"),
            oauth_redirect_to: "/console-test/login-callback",
        }.render().unwrap();

        for expected in [
            r#"<html lang="fa" dir="rtl">"#,
            "ورود به هم‌بافت",
            r#"id="console-login-root""#,
            r#"data-sign-in-url="/console-test/web-api/signin""#,
            r#"data-sign-up-url="/console-test/web-api/signup""#,
            r#"name="redirect_to" value="/console-test/admin/home""#,
            r#"/gotrue/authorize?provider=Google"#,
            r#"<span>Google</span>"#,
        ] {
            assert!(html.contains(expected), "missing {expected}");
        }
        assert!(!html.contains("legacy-login-password-help"));
        assert!(!html.contains("appflowy.io"));
    }

    #[test]
    fn preserves_admin_controls_and_renders_the_rtl_shell_from_real_templates() {
        let html = admin_fixture(
            &UserFixture { email: "<b>synthetic@example.invalid</b>" },
            "/console-test",
        )
        .render()
        .unwrap();

        assert!(html.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(html.contains(r#"href="/console-test/assets/console.css""#));
        assert!(html.contains("کنسول مدیریت هم‌بافت"));
        assert!(html.contains("data-console-ui-loading"));
        assert!(html.contains("id=\"console-startup\""));
        assert!(html.contains(r#"data-console-section="dashboard""#));
        assert!(html.contains(r#"data-console-section="dashboard" hidden"#));
        assert!(html.contains("نمای کلی سامانه"));
        assert!(html.contains("کاربران ثبت‌شده"));
        assert!(html.contains("فضاهای کاری"));
        assert!(html.contains("در دسترس نیست"));
        assert!(html.contains(r#"href="/console-test/assets/hambaft-console-mark.svg" data-console-icon"#));
        assert!(html.contains(r#"data-console-brand="hambaft" aria-hidden="true" focusable="false""#));
        assert!(html.contains("فهرست کاربران"));
        assert!(html.contains("فروش و مالی"));
        for (name, endpoint, label) in [
            ("navigate", "../../web/components/user/navigate", "ابزارها"),
            ("change-password", "../../web/components/user/change-password", "تغییر رمز عبور"),
            ("invite", "../../web/components/user/invite", "دعوت‌ها و فضاهای کاری"),
            ("user-usage", "../../web/components/user/user-usage", "سهمیهٔ کاربر"),
            ("workspace-usage", "../../web/components/user/workspace-usage", "مصرف فضاهای کاری"),
        ] {
            assert!(html.contains(&format!("data-console-nav=\"{name}\"")));
            assert!(html.contains(&format!("hx-get=\"{endpoint}\"")));
            assert!(html.contains(label));
        }
        assert!(html.contains(r#"data-console-nav="health""#));
        assert!(html.contains("وضعیت سرویس‌ها"));
        assert!(html.contains("راهنمای همگام‌سازی"));
        assert!(html.contains(r#"data-console-nav="sync-guide""#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/sync-guide""#));
        assert!(html.contains("وضعیت واردسازی‌ها"));
        assert!(html.contains(r#"data-console-nav="imports""#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/imports""#));
        assert!(html.contains(r#"data-console-nav="health""#));
        assert!(html.contains(r#"data-console-nav="workspaces""#));
        assert!(html.contains(r#"data-console-nav="invitations""#));
        assert!(html.contains(r#"data-console-nav="guests""#));
        assert!(html.contains(r#"id="admin-navigation-status" class="admin-navigation-status" role="status" aria-atomic="true""#));
        assert!(html.contains("بخش باز نشد. دوباره همان بخش را انتخاب کنید."));
        assert!(html.contains(r#"data-console-nav="self-profile""#));
        assert!(html.contains(r#"src="/console-test/assets/console-navigation.js""#));
        assert!(html.contains(r#"src="/console-test/assets/console-forms.js""#));
        assert!(html.contains(r#"data-console-section="tools""#));
        assert_eq!(html.matches(r#"aria-current="true""#).count(), 1);
        assert!(html.contains(r##"hx-target="#sidebar-content""##));
        assert!(html.contains("افزودن ارائه‌دهندهٔ ورود یکپارچه"));
        assert!(html.contains(r#"hx-get="../../web/components/admin/users""#));
        assert!(html.contains(r#"hx-post="../../web-api/logout""#));
        assert!(html.contains(r#"aria-describedby="console-self-profile-email""#));
        assert!(html.contains(r#"<bdi id="console-self-profile-email" dir="ltr">&lt;b&gt;synthetic@example.invalid&lt;/b&gt;</bdi>"#));
        assert!(!html.contains("<b>synthetic@example.invalid</b>"));
        assert!(html.contains("مدیریت پایگاه‌دادهٔ"));
        assert!(html.contains("مدیریت فضای ذخیره‌سازی اشیا"));
        assert!(html.contains(r#"href="/pgadmin" aria-label="باز کردن pgAdmin" aria-describedby="admin-console-pgadmin-purpose admin-console-service-access""#));
        assert!(html.contains(r#"href="/minio" aria-label="باز کردن MinIO" aria-describedby="admin-console-minio-purpose admin-console-service-access""#));
        assert!(html.contains(r#"href="/minio""#));
    }

    #[test]
    fn keeps_self_profile_action_available_without_an_email_description() {
        let html = admin_fixture(&UserFixture { email: "  \t" }, "/console-test")
            .render()
            .unwrap();
        assert!(html.contains(r#"aria-label="مشاهدهٔ حساب من""#));
        assert!(html.contains(r#"hx-get="../../web/components/user/user""#));
        assert!(!html.contains("console-self-profile-email"));
    }

    #[test]
    fn exports_synthetic_persian_console_for_isolated_browser() {
        let Some(output) = std::env::var_os("CONSOLE_BROWSER_FIXTURE") else { return; };
        let output = std::path::PathBuf::from(output);
        let user = UserFixture { email: "long-console-fixture-preferred-name-and-role@example.invalid" };
        let mut html = admin_fixture(&user, "../..").render().unwrap();
        let remote_source = r#"src="https://unpkg.com/htmx.org@1.9.6""#;
        if let Some(src) = html.find(remote_source) {
            let start = html[..src].rfind("<script").unwrap();
            let end = src + html[src..].find("</script>").unwrap() + "</script>".len();
            html.replace_range(start..end, "");
        }
        std::fs::write(&output, &html).unwrap();
        // Legacy login has its own layout and serves assets relative to /web.
        let login = LegacyLoginFixture {
            path_prefix: "..",
            oauth_providers: &["Google"],
            redirect_to: Some("/web/admin/home"),
            oauth_redirect_to: "/web/login-callback",
        }.render().unwrap();
        // Keep the fixture offline without changing the real template or its links.
        let login = login.replacen(
            "<head>",
            r#"<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src file: 'unsafe-inline'; img-src file: data:; form-action 'none'">"#,
            1,
        );
        std::fs::write(output.parent().unwrap().join("../legacy-login.html"), login).unwrap();

        let start = html.find(r#"<main id="sidebar-content""#).unwrap();
        let content = start + html[start..].find('>').unwrap() + 1;
        let end = content + html[content..].find("</main>").unwrap();
        let scroll_mapping = format!("[\n{}\"fixture-last\"\n]", "\"fixture-item\",\n".repeat(55));
        for (filename, fragment) in [
            ("create-user.html", CreateUserFixture.render().unwrap()),
            ("create-sso.html", AdminSsoCreateFixture.render().unwrap()),
            ("sso-detail-empty.html", render_sso_without_entries(Some("  "), r#"{"keys": null}"#)),
            ("sso-detail-scroll.html", render_sso_without_entries(Some("<synthetic/>"), &scroll_mapping)),
            ("admin-role.html", render_admin_user_role("authenticated")),
            ("admin-missing-email.html", render_admin_user_contact("authenticated", "  ")),
            ("admin-console-role.html", render_admin_user_role("supabase_admin")),
            ("admin-templates.html", AdminTemplatesFixture {
                can_manage: true,
                rows: &[AdminTemplateRowFixture {
                    id: "00000000-0000-0000-0000-000000000012",
                    name: "QA-12 (قالب نمونهٔ مدیریت پروژه)",
                    description: "توضیحات ساختگی برای QA-12 (desktop)",
                    view_url: "https://app.example.invalid/preview",
                    edit_url: "https://app.example.invalid/edit",
                }, AdminTemplateRowFixture {
                    id: "00000000-0000-0000-0000-000000000013",
                    name: "نمونهٔ دوم QA-13",
                    description: "توضیح دوم",
                    view_url: "https://app.example.invalid/second",
                    edit_url: "https://app.example.invalid/edit-second",
                }],
                app_url: "https://app.example.invalid",
                category_api_url: "/console/web-api/admin/template-categories",
                template_api_url: "/console/web-api/admin/templates",
                creator_api_url: "/console/web-api/admin/template-creators",
            }.render().unwrap()),
            ("self-profile.html", render_self_profile("<example>")),
            ("self-profile-role.html", render_self_profile("authenticated")),
            ("self-profile-no-contact.html", render_self_profile_with_contact("authenticated", "", "  ")),
            ("sso-table.html", AdminSsoListFixture { sso_providers: &[
                SsoRow {
                    id: "fixture-sso",
                    saml: SsoSaml { entity_id: "fixture-domain.example.invalid" },
                    created_at: "2026-12-06T09:00:00Z",
                },
                SsoRow {
                    id: "another-fixture",
                    saml: SsoSaml { entity_id: "urn:fixture:SECOND" },
                    created_at: "2026-12-05T09:00:00Z",
                },
            ] }.render().unwrap()),
            ("sso-no-entity.html", AdminSsoListFixture { sso_providers: &[
                SsoRow {
                    id: "fixture-absent",
                    saml: SsoSaml { entity_id: "  " },
                    created_at: "2026-12-06T09:00:00Z",
                },
                SsoRow {
                    id: "fixture-present",
                    saml: SsoSaml { entity_id: "urn:fixture:present" },
                    created_at: "2026-12-05T09:00:00Z",
                },
            ] }.render().unwrap()),
            ("user-contact.html", AdminUsersFixture { users: &[
                AdminRow { id: "missing", email: "  ", created_at: "2026-12-06T09:00:00Z" },
                AdminRow { id: "known", email: "valid@example.invalid", created_at: "2026-12-06T09:00:00Z" },
            ], user_count: 2 }.render().unwrap()),
            ("user-times.html", AdminUsersFixture { users: &[
                AdminRow { id: "valid", email: "valid@example.invalid", created_at: "2026-12-06T09:00:00Z" },
                AdminRow { id: "offset", email: "offset@example.invalid", created_at: "2026-12-06T12:30:00+03:30" },
                AdminRow { id: "invalid", email: "invalid@example.invalid", created_at: "2026-02-31T09:00:00Z" },
            ], user_count: 3 }.render().unwrap()),
        ] {
            let rendered = format!("{}{}{}", &html[..content], fragment, &html[end..]);
            std::fs::write(output.with_file_name(filename), rendered).unwrap();
        }
    }

    #[derive(Template)]
    #[template(path = "components/admin_templates.html")]
    struct AdminTemplatesFixture<'a> {
        rows: &'a [AdminTemplateRowFixture],
        app_url: &'a str,
        category_api_url: &'a str,
        template_api_url: &'a str,
        creator_api_url: &'a str,
        can_manage: bool,
    }

    struct AdminTemplateRowFixture {
        id: &'static str,
        name: &'static str,
        description: &'static str,
        view_url: &'static str,
        edit_url: &'static str,
    }

    #[test]
    fn renders_persian_template_catalog_empty_and_populated() {
        let app_url = "https://app.example.invalid";
        let empty = AdminTemplatesFixture {
            rows: &[],
            app_url,
            category_api_url: "/console/web-api/admin/template-categories",
            template_api_url: "/console/web-api/admin/templates",
            creator_api_url: "/console/web-api/admin/template-creators",
            can_manage: true,
        }.render().unwrap();
        assert!(empty.contains(r#"<section lang="fa" dir="rtl" data-console-section="templates""#));
        assert!(empty.contains("مدیریت قالب‌های هم‌بافت"));
        assert!(empty.contains(r#"<p role="status">هنوز قالبی ثبت نشده است.</p>"#));
        assert!(empty.contains(r#"href="https://app.example.invalid""#));
        assert!(!empty.contains("<table"));
        assert!(!empty.contains("admin-templates-table-scroll"));
        assert!(!empty.contains("admin-templates-caption"));

        let populated = AdminTemplatesFixture {
            can_manage: true,
            rows: &[AdminTemplateRowFixture {
                id: "00000000-0000-0000-0000-000000000014",
                name: "<b>قالب نمونه</b>",
                description: "پروژهٔ ساختگی",
                view_url: "https://app.example.invalid/preview",
                edit_url: "https://app.example.invalid/edit",
            }, AdminTemplateRowFixture {
                id: "00000000-0000-0000-0000-000000000015",
                name: "   ",
                description: "\t ",
                view_url: "https://app.example.invalid/unnamed",
                edit_url: "https://app.example.invalid/edit-unnamed",
            }],
            app_url,
            category_api_url: "/console/web-api/admin/template-categories",
            template_api_url: "/console/web-api/admin/templates",
            creator_api_url: "/console/web-api/admin/template-creators",
        }.render().unwrap();
        assert!(populated.contains(r#"<th scope="col">نام قالب</th>"#));
        assert!(populated.contains(r#"role="region" aria-labelledby="admin-templates-caption" tabindex="0""#));
        assert!(populated.contains(r#"<caption id="admin-templates-caption">فهرست قالب‌ها</caption>"#));
        assert_eq!(populated.matches(r#"id="admin-templates-caption""#).count(), 1);
        assert!(populated.contains(r#"<th scope="row"><bdi id="console-template-name-1" dir="auto">&lt;b&gt;قالب نمونه&lt;/b&gt;</bdi></th>"#));
        assert!(!populated.contains("<b>قالب نمونه</b>"));
        assert!(populated.contains(r#"<td data-template-description-missing="false"><bdi dir="auto">پروژهٔ ساختگی</bdi></td>"#));
        assert!(populated.contains(r#"href="https://app.example.invalid/preview" target="_blank" rel="noopener noreferrer""#));
        assert!(populated.contains(r#"href="https://app.example.invalid/edit" target="_blank" rel="noopener noreferrer""#));
        assert_eq!(populated.matches(r#"aria-describedby="console-template-external-note""#).count(), 5);
        for row in 1..=2 {
            for (action, label) in [("preview", "پیش‌نمایش"), ("edit", "ویرایش اطلاعات قالب")] {
                assert!(populated.contains(&format!(r#"aria-labelledby="console-template-{action}-{row} console-template-name-{row}""#)));
                assert!(populated.contains(&format!(r#"<span id="console-template-{action}-{row}">{label}</span>"#)));
            }
        }
        assert!(populated.contains(r#"<p id="console-template-external-note">پیوندهای افزودن، پیش‌نمایش و ویرایش قالب در برگهٔ جدید باز می‌شوند.</p>"#));
        assert_eq!(populated.matches(r#"id="console-template-name-2""#).count(), 1);
        assert!(populated.contains(r#"<th scope="row"><span id="console-template-name-2">عنوانی ثبت نشده است.</span></th>"#));
        assert!(populated.contains(r#"<td data-template-description-missing="true"><span>توضیحی ثبت نشده است.</span></td>"#));
        assert!(!populated.contains("هنوز قالبی ثبت نشده است."));

        let read_only = AdminTemplatesFixture {
            can_manage: false,
            rows: &[AdminTemplateRowFixture {
                id: "00000000-0000-0000-0000-000000000016",
                name: "قالب فقط‌خواندنی",
                description: "توضیح",
                view_url: "https://app.example.invalid/preview",
                edit_url: "",
            }],
            app_url,
            category_api_url: "/console/web-api/admin/template-categories",
            template_api_url: "/console/web-api/admin/templates",
            creator_api_url: "/console/web-api/admin/template-creators",
        }.render().unwrap();
        assert!(read_only.contains(r#"data-template-can-manage="false""#));
        assert!(read_only.contains(r#"href="https://app.example.invalid/preview""#));
        assert!(!read_only.contains(r#"href="https://app.example.invalid""#));
        assert!(!read_only.contains("ویرایش اطلاعات قالب"));
    }

    #[test]
    fn offers_a_native_keyboard_skip_link_only_in_the_administrator_shell() {
        let user = UserFixture { email: "fixture@example.invalid" };
        let admin = admin_fixture(&user, "/console-test").render().unwrap();
        let ordinary = UserFixturePage {
            user: &user,
            is_admin: false,
            path_prefix: "/console-test",
            web_console: &WEB_CONSOLE_LABELS,
        }
        .render()
        .unwrap();
        let skip = r##"<a class="admin-console-skip" href="#sidebar-content">پرش به محتوای اصلی</a>"##;
        let target = r#"<div id="sidebar-content" class="admin-console-content" tabindex="-1" aria-label="محتوای کنسول مدیریت">"#;
        assert!(admin.find(skip).unwrap() < admin.find(r#"id="top-menu-bar""#).unwrap());
        assert!(admin.contains(r#"<header id="top-menu-bar" aria-labelledby="admin-console-title">"#));
        assert!(admin.contains(r#"<h1 id="admin-console-title">کنسول مدیریت هم‌بافت</h1>"#));
        assert_eq!(admin.matches(r#"id="admin-console-title""#).count(), 1);
        assert!(!ordinary.contains("admin-console-title"));
        assert!(admin.contains(target));
        assert_eq!(admin.matches(r#"id="sidebar-content""#).count(), 1);
        assert!(!ordinary.contains("admin-console-skip"));
        assert!(!ordinary.contains("data-console-icon"));
    }

    #[derive(Template)]
    #[template(path = "components/admin_users.html")]
    struct AdminUsersFixture<'a> {
        users: &'a [AdminRow],
        user_count: usize,
    }

    struct AdminRow {
        id: &'static str,
        email: &'static str,
        created_at: &'static str,
    }

    #[test]
    fn renders_farsi_user_list_without_changing_user_action_contracts() {
        let html = AdminUsersFixture {
            users: &[AdminRow {
                id: "synthetic-id",
                email: "<x>fixture@example.invalid",
                created_at: "2026-12-06T09:00:00Z",
            }],
            user_count: 1,
        }.render().unwrap();

        assert!(html.contains(r#"<div id="admin-users" class="admin-users-scroll" lang="fa" dir="rtl""#));
        assert!(html.contains(r#"role="region" aria-labelledby="admin-users-caption" tabindex="0""#));
        assert!(html.contains(r#"<caption id="admin-users-caption">فهرست کاربران</caption>"#));
        assert!(html.contains("تعداد کاربران فعال: <strong>1</strong>"));
        assert!(html.contains(r#"aria-describedby="admin-user-filter-hint""#));
        assert_eq!(html.matches(r#"id="admin-user-filter-hint""#).count(), 1);
        assert!(html.contains("برای دیدن حساب‌های بدون ایمیل، جست‌وجو را پاک کنید."));
        assert!(html.contains("<span data-console-user-sort-fallback>ایمیل</span>"));
        assert!(html.contains("مرتب‌کردن کاربران همین فهرست بر اساس ایمیل"));
        assert!(html.contains(r#"data-console-user-filter hidden"#));
        assert!(html.contains(r#"type="search" dir="ltr""#));
        assert!(html.contains(r#"data-console-user-filter-status role="status""#));
        assert!(html.contains(r#"<bdi id="console-user-email-1" dir="ltr">&lt;x&gt;fixture@example.invalid</bdi>"#));
        assert_eq!(html.matches(r#"aria-describedby="console-user-email-1""#).count(), 2);
        assert!(html.contains(r#"<bdi dir="ltr">2026-12-06T09:00:00Z</bdi>"#));
        assert!(html.contains(r#"data-console-time datetime="2026-12-06T09:00:00Z""#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/users/synthetic-id""#));
        assert!(html.contains(r#"hx-delete="../../web-api/admin/user/synthetic-id""#));
        assert!(html.contains(r#"hx-confirm="از حذف این کاربر مطمئنید؟&#10;ایمیل: &#x2066;&lt;x&gt;fixture@example.invalid&#x2069;""#));
        assert!(html.contains(r#"hx-target="closest tr""#));
        assert!(html.contains(r#"hx-swap="delete""#));
        assert!(!html.contains("<x>fixture@example.invalid"));
        assert!(!html.contains("کاربری برای نمایش وجود ندارد."));
        assert!(!html.contains("data-console-users-empty-help"));
    }

    #[test]
    fn explains_missing_user_email_in_delete_confirmation() {
        for email in ["", "  \t"] {
            let html = AdminUsersFixture {
                users: &[AdminRow {
                    id: "fixture-no-email",
                    email,
                    created_at: "2026-12-06T09:00:00Z",
                }],
                user_count: 1,
            }.render().unwrap();

            assert!(html.contains(r#"hx-confirm="از حذف این کاربر مطمئنید؟&#10;ایمیلی ثبت نشده است.""#));
            assert!(html.contains(r#"hx-delete="../../web-api/admin/user/fixture-no-email""#));
            assert!(html.contains(r#"<span id="console-user-email-1" data-console-user-email-missing>ایمیلی ثبت نشده است.</span>"#));
            assert_eq!(html.matches(r#"aria-describedby="console-user-email-1""#).count(), 2);
            assert!(!html.contains("&#x2066;"));
        }
    }

    #[test]
    fn explains_missing_user_created_at_in_list_without_changing_actions() {
        let html = AdminUsersFixture {
            users: &[
                AdminRow { id: "fixture-absent", email: "missing@example.invalid", created_at: " " },
                AdminRow { id: "fixture-present", email: "valid@example.invalid", created_at: "2026-12-06T09:00:00Z" },
            ],
            user_count: 2,
        }.render().unwrap();

        assert!(html.contains("زمان ایجاد ثبت نشده"));
        assert_eq!(html.matches("data-console-time").count(), 1);
        assert!(html.contains(r#"datetime="2026-12-06T09:00:00Z""#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/users/fixture-absent""#));
        assert!(html.contains(r#"hx-delete="../../web-api/admin/user/fixture-absent""#));
    }

    #[test]
    fn renders_a_persian_empty_user_list_without_any_row_action() {
        let html = AdminUsersFixture { users: &[], user_count: 0 }.render().unwrap();
        assert!(html.contains("کاربری برای نمایش وجود ندارد."));
        assert!(html.contains("در منوی مدیریت به «ساخت کاربر» بروید."));
        assert!(!html.contains("admin-user-filter-hint"));
        assert!(!html.contains("data-console-user-query"));
        assert!(!html.contains(r#"tabindex="0""#));
        assert!(!html.contains("hx-delete"));
        assert!(!html.contains("hx-get"));
    }

    #[derive(Template)]
    #[template(path = "components/create_user.html")]
    struct CreateUserFixture;

    #[test]
    fn renders_localized_create_user_form_with_unchanged_payload_and_default() {
        let html = CreateUserFixture.render().unwrap();

        assert!(html.contains(r#"<section id="create-user" lang="fa" dir="rtl""#));
        assert!(html.contains(r##"hx-post="../../web-api/admin/user" hx-target="#none""##));
        assert!(html.contains(r#"<label for="create-user-email">ایمیل</label>"#));
        assert!(html.contains(r#"<label for="create-user-password">رمز عبور</label>"#));
        let email = html.split_once(r#"id="create-user-email""#).unwrap().1.split('>').next().unwrap();
        assert!(email.contains(r#"name="email""#) && email.contains(r#"dir="ltr""#));
        let password = html.split_once(r#"id="create-user-password""#).unwrap().1.split('>').next().unwrap();
        assert!(password.contains(r#"type="password""#) && password.contains(r#"name="password""#));
        assert!(password.contains(r#"autocomplete="new-password""#) && password.contains("required"));
        assert!(!password.contains("value="));
        assert!(html.contains(r#"name="require_email_verification""#));
        let (before_true, _) = html.split_once(r#"<option value="true">بله</option>"#).unwrap();
        assert!(before_true.contains(r#"<option value="false">خیر</option>"#));
        assert!(!html.contains("<option selected"));
        assert!(html.contains(r#"type="submit">ساخت کاربر"#));
    }

    mod filters {
        pub fn default<T: std::fmt::Display>(
            input: &Option<T>,
            default_val: &str,
        ) -> askama::Result<String> {
            Ok(input.as_ref().map(ToString::to_string).unwrap_or_else(|| default_val.to_string()))
        }
    }

    #[derive(Template)]
    #[template(path = "components/admin_user_details.html")]
    struct AdminUserDetailsFixture<'a> {
        user: &'a DetailedUser,
        labels: &'a UserAccessLabelsFixture,
        can_manage_access: bool,
        is_access_banned: bool,
        access_status_unknown: bool,
    }

    struct UserAccessLabelsFixture {
        title: &'static str,
        active: &'static str,
        suspended_until: &'static str,
        unknown_status: &'static str,
        duration: &'static str,
        choose_duration: &'static str,
        one_hour: &'static str,
        one_day: &'static str,
        one_week: &'static str,
        thirty_days: &'static str,
        suspend: &'static str,
        restore: &'static str,
        suspend_confirmation: &'static str,
        restore_confirmation: &'static str,
        unsupported: &'static str,
    }

    const USER_ACCESS_LABELS: UserAccessLabelsFixture = UserAccessLabelsFixture {
        title: "دسترسی به حساب",
        active: "ورود به حساب فعال است.",
        suspended_until: "ورود به حساب تا این زمان محدود شده است:",
        unknown_status: "زمان محدودیت ذخیره شده است، اما قابل‌خواندن نیست.",
        duration: "مدت محدودیت",
        choose_duration: "مدت را انتخاب کنید",
        one_hour: "۱ ساعت",
        one_day: "۱ روز",
        one_week: "۷ روز",
        thirty_days: "۳۰ روز",
        suspend: "محدودکردن ورود",
        restore: "بازگرداندن دسترسی",
        suspend_confirmation: "ورود این حساب برای مدت انتخاب‌شده محدود شود؟",
        restore_confirmation: "محدودیت ورود این حساب برداشته شود؟",
        unsupported: "تغییر دسترسی این حساب از این صفحه پشتیبانی نمی‌شود.",
    };

    struct DetailedUser {
        id: &'static str,
        email: &'static str,
        role: &'static str,
        phone: &'static str,
        email_confirmed_at: Option<&'static str>,
        phone_confirmed_at: Option<&'static str>,
        last_sign_in_at: Option<&'static str>,
        created_at: &'static str,
        updated_at: &'static str,
        banned_until: Option<&'static str>,
    }

    #[test]
    fn explains_blank_record_user_dates_and_preserves_a_valid_sign_in_stamp() {
        let html = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "fixture",
                email: "fixture@example.invalid",
                role: "authenticated",
                phone: "",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: Some("2026-12-06T09:00:00Z"),
                created_at: "",
                updated_at: "   ",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: false,
            is_access_banned: false,
            access_status_unknown: false,
        }.render().unwrap();
        assert!(html.contains("زمان ایجاد ثبت نشده"));
        assert!(html.contains("زمان آخرین به‌روزرسانی ثبت نشده"));
        assert_eq!(html.matches("data-console-time").count(), 1);
        assert!(html.contains(r#"datetime="2026-12-06T09:00:00Z""#));
    }

    #[test]
    fn explains_blank_optional_user_dates_without_hiding_a_present_stamp() {
        let html = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "fixture",
                email: "fixture@example.invalid",
                role: "authenticated",
                phone: "",
                email_confirmed_at: Some(""),
                phone_confirmed_at: Some("  "),
                last_sign_in_at: Some("2026-12-06T09:00:00Z"),
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T10:00:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: false,
            is_access_banned: false,
            access_status_unknown: false,
        }.render().unwrap();
        assert!(html.contains("زمان تأیید ایمیل ثبت نشده"));
        assert!(html.contains("زمان تأیید تلفن ثبت نشده"));
        assert!(!html.contains("زمان آخرین ورود ثبت نشده"));
        assert_eq!(html.matches("data-console-time").count(), 3);
        assert!(html.contains(r#"datetime="2026-12-06T09:00:00Z""#));
    }

    #[test]
    fn renders_persian_admin_user_detail_with_unchanged_password_and_invite_controls() {
        let html = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "synthetic-id",
                email: "fixture@example.invalid",
                role: "<x>fixture-role",
                phone: "+0000000",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: Some("2026-12-06T09:00:00Z"),
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: false,
            is_access_banned: false,
            access_status_unknown: false,
        }.render().unwrap();
        assert!(html.contains(r#"<section lang="fa" dir="rtl""#));
        assert!(html.contains("جزئیات کاربر"));
        assert!(html.contains(r##"hx-get="../../web/components/admin/users" hx-target="#sidebar-content" hx-swap="innerHTML""##));
        assert!(html.contains("بازگشت به فهرست کاربران"));
        assert!(html.contains(r#"<bdi dir="auto">&lt;x&gt;fixture-role</bdi>"#));
        assert!(!html.contains("<x>fixture-role"));
        assert!(html.contains("زمان تأیید ایمیل ثبت نشده"));
        assert!(html.contains("زمان تأیید تلفن ثبت نشده"));
        assert!(!html.contains("زمان آخرین ورود ثبت نشده"));
        assert!(html.contains(r#"data-console-time datetime="2026-12-06T09:00:00Z""#));
        assert!(!html.contains(r#"datetime="-""#));
        assert!(html.contains(r##"hx-put="../../web-api/admin/user/synthetic-id" hx-target="#none""##));
        assert!(html.contains(r#"type="password" name="password""#));
        assert!(html.contains(r#"dir="ltr" autocomplete="new-password" placeholder="***""#));
        assert!(html.contains(r#"data-console-required-form="password""#));
        assert!(html.contains(r#"data-console-required-error="admin-new-password-required" required"#));
        assert!(html.contains(r#"aria-describedby="admin-new-password-help""#));
        assert_eq!(html.matches(r#"id="admin-new-password-help""#).count(), 1);
        assert!(html.contains("کاربری است که جزئیاتش در همین صفحه باز است"));
        assert!(html.contains(r#"<textarea id="inviteLink" dir="ltr" readonly aria-describedby="admin-invite-link-help">"#));
        assert_eq!(html.matches(r#"id="admin-invite-link-help""#).count(), 1);
        assert!(html.contains("«کپی پیوند» آن را برای کسی نمی‌فرستد."));
        assert!(html.contains("رمز عبور جدید را وارد کنید."));
        assert!(html.contains(r#"hx-post="../../web-api/admin/user/fixture@example.invalid/generate-link""#));
        assert!(html.contains(r##"hx-target="#inviteLink" hx-trigger="click""##));
        assert!(html.contains(r#"<textarea id="inviteLink" dir="ltr" readonly aria-describedby="admin-invite-link-help"></textarea>"#));
        assert!(html.contains(r#"id="admin-invite-copy-status" role="status""#));
    }

    #[test]
    fn renders_timed_account_suspension_and_manual_restore_controls() {
        let active = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "regular-user",
                email: "member@example.invalid",
                role: "authenticated",
                phone: "",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: true,
            is_access_banned: false,
            access_status_unknown: false,
        }
        .render()
        .unwrap();
        assert!(active.contains(r#"hx-post="../../web-api/admin/user/regular-user/ban""#));
        assert!(active.contains(r#"<option value="1h">۱ ساعت</option>"#));
        assert!(active.contains(r#"<option value="24h">۱ روز</option>"#));
        assert!(active.contains(r#"<option value="168h">۷ روز</option>"#));
        assert!(active.contains(r#"<option value="720h">۳۰ روز</option>"#));

        let banned = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "regular-user",
                email: "member@example.invalid",
                role: "authenticated",
                phone: "",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: Some("2026-12-14T08:30:00Z"),
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: true,
            is_access_banned: true,
            access_status_unknown: false,
        }
        .render()
        .unwrap();
        assert!(banned.contains(r#"hx-post="../../web-api/admin/user/regular-user/unban""#));
        assert!(banned.contains(r#"datetime="2026-12-14T08:30:00Z""#));
        assert!(!banned.contains(r#"/regular-user/ban""#));

        let protected_admin = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "another-admin",
                email: "admin@example.invalid",
                role: "supabase_admin",
                phone: "",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: false,
            is_access_banned: false,
            access_status_unknown: false,
        }
        .render()
        .unwrap();
        assert!(!protected_admin.contains("/another-admin/ban"));
        assert!(!protected_admin.contains("/another-admin/unban"));
        assert!(protected_admin.contains("تغییر دسترسی این حساب از این صفحه پشتیبانی نمی‌شود."));
    }

    fn render_admin_user_role(role: &'static str) -> String {
        render_admin_user_contact(role, "fixture@example.invalid")
    }

    fn render_admin_user_contact(role: &'static str, email: &'static str) -> String {
        AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "fixture",
                email,
                role,
                phone: "",
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: role == "authenticated",
            is_access_banned: false,
            access_status_unknown: false,
        }.render().unwrap()
    }

    #[test]
    fn translates_only_known_auth_roles_without_relabeling_workspace_access() {
        for (role, label) in [
            ("authenticated", "کاربر احرازشده"),
            ("anon", "نقش ناشناس"),
            ("service_role", "نقش سرویس"),
            ("supabase_admin", "نقش مدیر سامانه"),
        ] {
            let html = render_admin_user_role(role);
            assert!(html.contains(label));
            assert!(html.contains(&format!(r#"<bdi dir="ltr">{}</bdi>"#, role)));
            assert!(html.contains("نقش عضویت یا دسترسی کاربر در فضای کاری را نشان نمی‌دهد"));
        }
        let unknown = render_admin_user_role("custom<role>");
        assert!(unknown.contains(r#"<bdi dir="auto">custom&lt;role&gt;</bdi>"#));
        assert!(!unknown.contains("نقش سرویس"));
        assert!(render_admin_user_role(" ").contains("نقشی ثبت نشده است."));
    }

    #[test]
    fn distinguishes_missing_contact_and_sign_in_from_recorded_confirmation() {
        let html = AdminUserDetailsFixture {
            user: &DetailedUser {
                id: "fixture",
                email: "fixture@example.invalid",
                role: "fixture-role",
                phone: " ",
                email_confirmed_at: Some("2026-12-06T12:30:00+03:30"),
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T08:30:00Z",
                banned_until: None,
            },
            labels: &USER_ACCESS_LABELS,
            can_manage_access: false,
            is_access_banned: false,
            access_status_unknown: false,
        }.render().unwrap();

        let missing_email = render_admin_user_contact("authenticated", " ");
        assert!(missing_email.contains("ایمیلی ثبت نشده است."));
        assert!(html.contains(r#"<bdi dir="ltr">fixture@example.invalid</bdi>"#));
        assert!(html.contains("شماره‌ای ثبت نشده"));
        assert!(html.contains("زمان آخرین ورود ثبت نشده"));
        assert!(html.contains("زمان تأیید تلفن ثبت نشده"));
        assert!(!html.contains("زمان تأیید ایمیل ثبت نشده"));
        assert!(html.contains(r#"datetime="2026-12-06T12:30:00+03:30""#));
        assert!(html.contains(r#"<bdi dir="ltr">2026-12-06T12:30:00+03:30</bdi>"#));
        assert_eq!(html.matches("data-console-time").count(), 3);
    }

    #[derive(Template)]
    #[template(path = "components/admin_sso_create.html")]
    struct AdminSsoCreateFixture;

    #[test]
    fn keeps_original_sso_form_fields_and_target_when_localized() {
        let html = AdminSsoCreateFixture.render().unwrap();
        assert!(html.contains(r#"<section lang="fa" dir="rtl""#));
        assert!(html.contains("نوع ورود یکپارچه"));
        assert!(html.contains(r##"hx-post="../../web-api/admin/sso" hx-target="#none""##));
        assert!(html.contains(r#"name="type" class="input" dir="ltr""#));
        assert!(html.contains(r#"<select id="admin-sso-type" name="type" class="input" dir="ltr" aria-describedby="admin-sso-type-help">"#));
        assert!(html.contains(r#"<option value="saml" lang="en">SAML</option>"#));
        assert_eq!(html.matches(r#"id="admin-sso-type-help""#).count(), 1);
        assert!(html.contains(r#"فقط ارائه‌دهندهٔ <bdi lang="en" dir="ltr">SAML</bdi> پشتیبانی می‌شود."#));
        assert!(html.contains(r#"name="metadata_url""#));
        assert!(html.contains(r#"inputmode="url""#));
        assert!(!html.contains(r#"type="url""#));
        assert!(html.contains(r#"type="submit">افزودن ارائه‌دهنده"#));
    }

    #[derive(Template)]
    #[template(path = "components/admin_sso_list.html")]
    struct AdminSsoListFixture<'a> {
        sso_providers: &'a [SsoRow],
    }

    struct SsoRow {
        id: &'static str,
        saml: SsoSaml,
        created_at: &'static str,
    }

    struct SsoSaml {
        entity_id: &'static str,
    }

    #[test]
    fn shows_sso_list_and_empty_state_without_changing_action_routes() {
        let html = AdminSsoListFixture {
            sso_providers: &[SsoRow {
                id: "synthetic-sso",
                saml: SsoSaml { entity_id: "<x>fixture" },
                created_at: "2026-12-06T09:00:00Z",
            }],
        }.render().unwrap();
        assert!(html.contains(r#"<div id="sso-list" lang="fa" dir="rtl""#));
        assert!(html.contains(r#"role="region" aria-labelledby="admin-sso-list-caption" tabindex="0""#));
        assert!(html.contains(r#"<caption id="admin-sso-list-caption">ارائه‌دهندگان ورود یکپارچه</caption>"#));
        assert!(html.contains(r#"<bdi id="console-sso-entity-1" dir="ltr">&lt;x&gt;fixture</bdi>"#));
        assert_eq!(html.matches(r#"aria-describedby="console-sso-entity-1""#).count(), 2);
        assert!(html.contains("data-console-sso-filter hidden"));
        assert!(html.contains(r#"aria-controls="admin-sso-table" aria-describedby="admin-sso-filter-hint""#));
        assert!(html.contains(r#"<small id="admin-sso-filter-hint">جست‌وجو فقط شناسهٔ ارائه‌دهنده را می‌سنجد"#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/sso/synthetic-sso""#));
        assert!(html.contains(r#"hx-delete="../../web-api/admin/sso/synthetic-sso""#));
        assert!(html.contains(r#"hx-confirm="از حذف این ارائه‌دهندهٔ ورود مطمئنید؟&#10;شناسه: &#x2066;&lt;x&gt;fixture&#x2069;""#));
        assert!(html.contains(r#"hx-target="closest tr" hx-swap="delete""#));
        for entity in ["", "  "] {
            let no_entity = AdminSsoListFixture {
                sso_providers: &[SsoRow {
                    id: "fixture-absent",
                    saml: SsoSaml { entity_id: entity },
                    created_at: "2026-12-06T09:00:00Z",
                }],
            }.render().unwrap();
            assert!(no_entity.contains(r#"<span id="console-sso-entity-1" data-console-sso-entity-missing>"#));
            assert_eq!(no_entity.matches(r#"aria-describedby="console-sso-entity-1""#).count(), 2);
            assert!(no_entity.contains(r#"hx-delete="../../web-api/admin/sso/fixture-absent""#));
            assert!(no_entity.contains(r#"hx-confirm="از حذف این ارائه‌دهندهٔ ورود مطمئنید؟&#10;شناسهٔ ثبت: &#x2066;fixture-absent&#x2069;""#));
            assert!(!no_entity.contains("شناسه: &#x2066;"));
            assert!(!no_entity.contains("data-console-sso-empty-help"));
        }
        let empty = AdminSsoListFixture { sso_providers: &[] }.render().unwrap();
        assert!(empty.contains("ارائه‌دهنده‌ای برای نمایش وجود ندارد."));
        assert!(empty.contains("در منوی مدیریت به «افزودن ارائه‌دهندهٔ ورود یکپارچه» بروید."));
        assert!(!empty.contains(r#"tabindex="0""#));
        assert!(!empty.contains("hx-delete"));
        assert!(!empty.contains("data-console-sso-query"));
        assert!(!empty.contains("admin-sso-filter-hint"));
    }

    #[derive(Template)]
    #[template(path = "components/admin_sso_detail.html")]
    struct AdminSsoDetailFixture<'a> {
        sso_provider: &'a DetailedSso,
        mapping_json: &'a str,
    }

    struct DetailedSso {
        id: &'static str,
        saml: DetailedSaml,
        domains: Vec<&'static str>,
        created_at: &'static str,
        updated_at: &'static str,
    }

    struct DetailedSaml {
        entity_id: &'static str,
        metadata_xml: Option<&'static str>,
        attribute_mapping: FixtureAttributeMapping,
    }

    struct FixtureAttributeMapping {
        keys: Option<Vec<&'static str>>,
    }

    #[test]
    fn renders_farsi_sso_details_with_ltr_escaped_metadata_and_no_mutating_controls() {
        let html = AdminSsoDetailFixture {
            sso_provider: &DetailedSso {
                id: "synthetic-id",
                saml: DetailedSaml {
                    entity_id: "synthetic-entity",
                    metadata_xml: Some("<synthetic/>\nline two"),
                    attribute_mapping: FixtureAttributeMapping { keys: Some(vec!["attribute"]) },
                },
                domains: vec!["domain.example.invalid"],
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T09:00:00Z",
            },
            mapping_json: r#"{"attribute":"<example>"}"#,
        }.render().unwrap();
        assert!(html.contains(r#"<section lang="fa" dir="rtl""#));
        assert!(html.contains("جزئیات ورود یکپارچه"));
        assert!(html.contains(r##"hx-get="../../web/components/admin/sso" hx-target="#sidebar-content" hx-swap="innerHTML""##));
        assert!(html.contains("بازگشت به فهرست ورود یکپارچه"));
        assert!(html.contains(r#"aria-describedby="admin-sso-detail-help""#));
        assert!(html.contains(r#"<p id="admin-sso-detail-help">این صفحه فقط برای مشاهدهٔ مشخصات ورود یکپارچه است. «شناسهٔ ثبت» شناسهٔ این ثبت در کنسول است و «شناسهٔ ارائه‌دهنده» شناسه‌ای است که سرویس ورود معرفی می‌کند.</p>"#));
        assert!(html.contains(r#"<bdi dir="ltr">synthetic-entity</bdi>"#));
        assert!(!html.contains("data-admin-sso-entity-empty"));
        assert!(html.contains(r#"<bdi dir="ltr">domain.example.invalid</bdi>"#));
        assert!(html.contains(r#"<pre class="admin-sso-code" dir="ltr" tabindex="0" role="region" aria-labelledby="admin-sso-xml-heading" data-console-code-hint="console-sso-xml-scroll-help">"#));
        assert!(html.contains(r#"<pre class="admin-sso-code" dir="ltr" tabindex="0" role="region" aria-labelledby="admin-sso-attributes-heading" data-console-code-hint="console-sso-mapping-scroll-help">"#));
        assert!(html.contains("<code>&lt;synthetic/&gt;\nline two</code>"));
        assert!(html.contains("&lt;example&gt;"));
        assert!(!html.contains("data-admin-sso-metadata-empty"));
        assert!(!html.contains("data-admin-sso-mapping-empty"));
        assert!(!html.contains("<synthetic/>"));
        assert!(!html.contains("<form"));
        assert!(!html.contains("hx-put"));
        assert!(!html.contains("hx-post"));
        assert!(!html.contains("hx-delete"));
    }

    #[test]
    fn explains_missing_sso_dates_in_details_and_list() {
        let list = AdminSsoListFixture {
            sso_providers: &[SsoRow {
                id: "fixture-sso",
                saml: SsoSaml { entity_id: "fixture-issuer" },
                created_at: "  ",
            }],
        }.render().unwrap();
        let detail = AdminSsoDetailFixture {
            sso_provider: &DetailedSso {
                id: "fixture-sso",
                saml: DetailedSaml {
                    entity_id: "fixture-issuer",
                    metadata_xml: None,
                    attribute_mapping: FixtureAttributeMapping { keys: None },
                },
                domains: vec![],
                created_at: "",
                updated_at: "2026-12-06T09:00:00Z",
            },
            mapping_json: "{}",
        }.render().unwrap();

        assert!(list.contains("زمان ایجاد ثبت نشده"));
        assert!(!list.contains("data-console-time"));
        assert!(detail.contains("زمان ایجاد ثبت نشده"));
        assert_eq!(detail.matches("data-console-time").count(), 1);
        assert!(detail.contains(r#"datetime="2026-12-06T09:00:00Z""#));
    }

    fn render_sso_without_entries(xml: Option<&'static str>, mapping_json: &str) -> String {
        render_sso_without_entries_for_entity(xml, mapping_json, "synthetic-entity")
    }

    fn render_sso_without_entries_for_entity(
        xml: Option<&'static str>,
        mapping_json: &str,
        entity_id: &'static str,
    ) -> String {
        AdminSsoDetailFixture {
            sso_provider: &DetailedSso {
                id: "synthetic-id",
                saml: DetailedSaml {
                    entity_id,
                    metadata_xml: xml,
                    attribute_mapping: FixtureAttributeMapping { keys: None },
                },
                domains: vec![],
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T09:00:00Z",
            },
            mapping_json,
        }.render().unwrap()
    }

    #[test]
    fn explains_blank_sso_entity_without_replacing_present_identifiers() {
        for entity in ["", "  "] {
            let html = render_sso_without_entries_for_entity(None, "", entity);
            assert!(html.contains("شناسهٔ ارائه‌دهنده ثبت نشده است."));
            assert!(html.contains(r#"<bdi dir="ltr">synthetic-id</bdi>"#));
            assert!(!html.contains("hx-delete"));
        }
        let html = render_sso_without_entries_for_entity(None, "", "<fixture>");
        assert!(html.contains(r#"<bdi dir="ltr">&lt;fixture&gt;</bdi>"#));
        assert!(!html.contains("data-admin-sso-entity-empty"));
    }

    #[test]
    fn distinguishes_unavailable_sso_xml_from_empty_custom_mapping_and_preserves_raw_json() {
        for xml in [None, Some("  ")] {
            let html = render_sso_without_entries(xml, r#"{"keys": null}"#);
            assert!(html.contains("دامنه‌ای ثبت نشده است."));
            assert!(html.contains("فرادادهٔ XML برای نمایش در دسترس نیست."));
            assert!(html.contains("نگاشت سفارشی ثبت نشده است."));
            assert_eq!(html.matches("admin-sso-code").count(), 1);
            assert!(html.contains(": null}</code>"));
        }
        let unavailable = render_sso_without_entries(None, "");
        assert!(unavailable.contains("نمایش دادهٔ خام نگاشت در دسترس نیست."));
        assert!(!unavailable.contains("admin-sso-code"));
    }

    #[derive(Template)]
    #[template(path = "components/user_details.html")]
    struct ConsoleSelfProfileFixture<'a> {
        user: &'a DetailedUser,
    }

    fn render_self_profile(role: &'static str) -> String {
        render_self_profile_with_contact(role, "fixture-profile@example.invalid", "+0000")
    }

    fn render_self_profile_with_contact(role: &'static str, email: &'static str, phone: &'static str) -> String {
        ConsoleSelfProfileFixture {
            user: &DetailedUser {
                id: "fixture",
                email,
                role,
                phone,
                email_confirmed_at: None,
                phone_confirmed_at: None,
                last_sign_in_at: None,
                created_at: "2026-12-06T12:00:00Z",
                updated_at: "2026-12-06T12:15:00Z",
                banned_until: None,
            },
        }.render().unwrap()
    }

    #[test]
    fn keeps_the_self_profile_read_only_with_one_value_and_both_locale_labels() {
        let html = render_self_profile("<example>");
        assert_eq!(html.matches("data-console-time").count(), 2);
        assert!(html.contains(r#"datetime="2026-12-06T12:15:00Z""#));
        assert_eq!(html.matches("زمانی ثبت نشده است.").count(), 3);
        assert!(html.contains(r#"<span class="console-profile-fa" lang="fa">ایمیل</span>"#));
        assert!(html.contains(r#"<span class="console-profile-en" lang="en">Email</span>"#));
        assert!(html.contains(r#"<bdi dir="ltr">fixture-profile@example.invalid</bdi>"#));
        assert_eq!(html.matches("fixture-profile@example.invalid").count(), 1);
        assert!(html.contains(r#"<bdi dir="auto">&lt;example&gt;</bdi>"#));
        assert!(html.contains(r#"<bdi dir="ltr">-</bdi>"#));
        assert!(!html.contains("<form"));
        assert!(!html.contains("hx-"));

        let css = include_str!("../../assets/base.css");
        assert!(css.contains(".console-profile-fa,\nhtml:lang(fa) .console-profile-en {\n  display: none;"));
        assert!(css.contains("html:lang(fa) .console-profile-fa {\n  display: inline;"));
    }

    #[test]
    fn explains_blank_self_profile_dates_in_both_shell_languages() {
        let html = ConsoleSelfProfileFixture {
            user: &DetailedUser {
                id: "fixture",
                email: "fixture@example.invalid",
                role: "authenticated",
                phone: "",
                email_confirmed_at: Some(""),
                phone_confirmed_at: Some("  "),
                last_sign_in_at: Some("2026-12-06T09:00:00Z"),
                created_at: "2026-12-06T08:00:00Z",
                updated_at: "2026-12-06T10:00:00Z",
                banned_until: None,
            },
        }.render().unwrap();
        assert_eq!(html.matches("زمانی ثبت نشده است.").count(), 2);
        assert_eq!(html.matches(r#"<bdi dir="ltr">-</bdi>"#).count(), 2);
        assert_eq!(html.matches("data-console-time").count(), 3);
        assert!(html.contains(r#"datetime="2026-12-06T09:00:00Z""#));
    }

    #[test]
    fn explains_missing_contact_values_without_replacing_nonempty_values() {
        let missing = render_self_profile_with_contact("authenticated", "", "  ");
        assert!(missing.contains("ایمیلی ثبت نشده است."));
        assert!(missing.contains("شمارهٔ تلفنی ثبت نشده است."));
        let present = render_self_profile("authenticated");
        assert!(!present.contains("ایمیلی ثبت نشده است."));
        assert!(!present.contains("شمارهٔ تلفنی ثبت نشده است."));
        assert!(present.contains(r#"<bdi dir="ltr">+0000</bdi>"#));
    }

    #[test]
    fn explains_known_self_profile_roles_without_replacing_the_raw_value() {
        let known = render_self_profile("authenticated");
        assert!(known.contains("نقش احراز هویت"));
        assert!(known.contains("کاربر احرازشده"));
        assert_eq!(known.matches(r#"<bdi dir="auto">authenticated</bdi>"#).count(), 1);
        assert!(known.contains("دسترسی شما به فضای کاری را نشان نمی‌دهد"));

        let admin = render_self_profile("supabase_admin");
        assert!(admin.contains(r#"<span class="console-profile-fa" lang="fa">نقش مدیر سامانه؛ </span>"#));
        assert!(admin.contains(r#"<bdi dir="auto">supabase_admin</bdi>"#));

        let unknown = render_self_profile("custom");
        assert!(!unknown.contains("کاربر احرازشده"));
        assert!(unknown.contains(r#"<bdi dir="auto">custom</bdi>"#));
        let blank = render_self_profile("");
        assert!(blank.contains("نقشی ثبت نشده است"));
        assert!(!blank.contains("دسترسی شما به فضای کاری را نشان نمی‌دهد"));
    }

    #[test]
    fn console_styles_are_scoped_and_have_directional_layout_and_focus() {
        let css = include_str!("../../assets/console.css");
        let base_css = include_str!("../../assets/base.css");
        assert!(css.contains("border-inline-end"));
        assert!(css.contains("text-align: start"));
        assert!(css.contains(":focus-visible"));
        assert!(css.contains("@media (max-width: 760px)"));
        assert!(css.contains("@media (max-width: 480px)"));
        assert!(css.contains("flex-direction: column"));
        assert_eq!(base_css.matches("@font-face").count(), 4);
        assert!(base_css.contains("./fonts/peyda/Peyda-Regular.ttf"));
        assert!(base_css.contains("./fonts/peyda/Peyda-Medium.ttf"));
        assert!(base_css.contains("./fonts/peyda/Peyda-SemiBold.ttf"));
        assert!(base_css.contains("./fonts/peyda/Peyda-Bold.ttf"));
        assert!(base_css.contains("font-family: var(--app-font-family)"));
        assert!(!css.contains("@font-face"));
        assert!(css.contains("--console-background: #ffffff"));
        assert!(css.contains("--console-background: #21232a"));
        assert!(css.contains("prefers-color-scheme: dark"));
        assert!(css.contains(".admin-commerce-forms"));
        assert!(css.contains("grid-template-columns: repeat(auto-fit"));

        let html = UserFixturePage {
            user: &UserFixture { email: "synthetic@example.invalid" },
            is_admin: false,
            path_prefix: "/console-test",
            web_console: &WEB_CONSOLE_LABELS,
        }.render().unwrap();
        assert!(html.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(html.contains("ابزارها"));
        assert!(html.contains("تغییر رمز عبور"));
        assert!(html.contains("دعوت‌ها و فضاهای کاری"));
        assert!(html.contains("سهمیهٔ کاربر"));
        assert!(html.contains("مصرف فضاهای کاری"));
        assert!(html.contains("بارگیری هم‌بافت"));
        assert!(html.contains("https://hambaft.ir/download"));
        assert!(html.contains(r#"data-console-brand="hambaft""#));
        assert!(html.contains("حذف حساب"));
        assert!(!html.contains("appflowy.io/download"));
        assert!(!html.contains("console.css"));
    }

    #[test]
    fn redirect_and_app_return_pages_use_persian_rtl_copy_and_shared_font_assets() {
        let redirect = RedirectFixture {
            redirect_url: "/console/web/home?first=1&second=2",
            path_prefix: "/console",
            web_console: &WEB_CONSOLE_LABELS,
        }
        .render()
        .unwrap();
        assert!(redirect.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(redirect.contains("در حال انتقال…"));
        assert!(redirect.contains("اگر به‌طور خودکار منتقل نشدید"));
        assert!(redirect.contains(r#"href="/console/web/home?first=1&amp;second=2"#));
        assert!(redirect.contains(r#"href="/console/assets/base.css""#));
        assert!(!redirect.contains("Redirecting"));

        let open_app = OpenAppFlowyOrDownloadFixture {
            path_prefix: "/console",
            web_console: &WEB_CONSOLE_LABELS,
        }
        .render()
        .unwrap();
        assert!(open_app.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(open_app.contains("اگر برنامه باز نشد"));
        assert!(open_app.contains("بارگیری هم‌بافت"));
        assert!(open_app.contains("id=\"open-appflowy\""));
        assert!(open_app.contains("id=\"download-link\""));
        assert!(!open_app.contains("Opening Hambaft"));

        let payment_return = PaymentSuccessRedirectFixture {
            path_prefix: "/console",
            web_console: &WEB_CONSOLE_LABELS,
        }
        .render()
        .unwrap();
        assert!(payment_return.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(payment_return.contains("در حال بازگشت به هم‌بافت…"));
        assert!(payment_return.contains("appflowy-flutter://payment-success/"));

        let login_callback = LoginCallbackFixture {
            path_prefix: "/console",
            web_console: &WEB_CONSOLE_LABELS,
        }
        .render()
        .unwrap();
        assert!(login_callback.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(login_callback.contains("در حال تکمیل ورود…"));
        assert!(login_callback.contains("/login-callback-query"));
    }
}
