#[cfg(test)]
mod tests {
    use askama::Template;

    #[derive(Template)]
    #[template(path = "pages/admin_home.html")]
    struct AdminFixture<'a> {
        user: &'a UserFixture,
        path_prefix: &'a str,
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
    }

    #[test]
    fn preserves_admin_controls_and_renders_the_rtl_shell_from_real_templates() {
        let html = AdminFixture {
            user: &UserFixture { email: "<b>synthetic@example.invalid</b>" },
            path_prefix: "/console-test",
        }.render().unwrap();

        assert!(html.contains(r#"<html lang="fa" dir="rtl">"#));
        assert!(html.contains(r#"href="/console-test/assets/console.css""#));
        assert!(html.contains("کنسول مدیریت هم‌بافت"));
        assert!(html.contains("فهرست کاربران"));
        assert!(html.contains(r##"hx-target="#sidebar-content""##));
        assert!(html.contains(r#"hx-get="../../web/components/admin/users""#));
        assert!(html.contains(r#"hx-post="../../web-api/logout""#));
        assert!(html.contains(r#"<bdi dir="ltr">&lt;b&gt;synthetic@example.invalid&lt;/b&gt;</bdi>"#));
        assert!(!html.contains("<b>synthetic@example.invalid</b>"));
        assert!(html.contains(r#"href="/pgadmin""#));
        assert!(html.contains(r#"href="/minio""#));
    }

    #[derive(Template)]
    #[template(path = "components/admin_users.html")]
    struct AdminUsersFixture<'a> {
        users: &'a [AdminRow],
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
        }.render().unwrap();

        assert!(html.contains(r#"<div id="admin-users" class="admin-users-scroll" lang="fa" dir="rtl">"#));
        assert!(html.contains(r#"<th scope="col">ایمیل</th>"#));
        assert!(html.contains(r#"<bdi dir="ltr">&lt;x&gt;fixture@example.invalid</bdi>"#));
        assert!(html.contains(r#"<bdi dir="ltr">2026-12-06T09:00:00Z</bdi>"#));
        assert!(html.contains(r#"hx-get="../../web/components/admin/users/synthetic-id""#));
        assert!(html.contains(r#"hx-delete="../../web-api/admin/user/synthetic-id""#));
        assert!(html.contains(r#"hx-confirm="از حذف این کاربر مطمئنید؟""#));
        assert!(html.contains(r#"hx-target="closest tr""#));
        assert!(html.contains(r#"hx-swap="delete""#));
        assert!(!html.contains("<x>fixture@example.invalid"));
        assert!(!html.contains("کاربری برای نمایش وجود ندارد."));
    }

    #[test]
    fn renders_a_persian_empty_user_list_without_any_row_action() {
        let html = AdminUsersFixture { users: &[] }.render().unwrap();
        assert!(html.contains("کاربری برای نمایش وجود ندارد."));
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

    #[test]
    fn console_styles_are_scoped_and_have_directional_layout_and_focus() {
        let css = include_str!("../assets/console.css");
        assert!(css.contains("border-inline-end"));
        assert!(css.contains("text-align: start"));
        assert!(css.contains(":focus-visible"));
        assert!(css.contains("@media (max-width: 640px)"));
        assert!(!css.contains("@font-face"));

        let html = UserFixturePage {
            user: &UserFixture { email: "synthetic@example.invalid" },
            is_admin: false,
            path_prefix: "/console-test",
        }.render().unwrap();
        assert!(html.contains(r#"<html lang="en" dir="ltr">"#));
        assert!(!html.contains("console.css"));
    }
}
