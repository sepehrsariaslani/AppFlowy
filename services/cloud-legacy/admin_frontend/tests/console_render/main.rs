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
