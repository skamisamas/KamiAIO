# E2E "Live" (0.7.0): báo bản mới khi mở app (toast có nút), Cài đặt → Cập nhật (kiểm → tải, agent kiểm sha256 → cài,
# hỏi xác nhận; agent chạy thử KAMI_UPDATE_DRY_RUN), Quyền riêng tư & điều khoản, cửa sổ 455 px. Chế độ "insecure": host
# http:// lạ → màn offline báo máy chủ không an toàn. Chạy qua tests/e2e/live.ts. Ảnh: tests/e2e/out/8*.png
extends "driver.gd"

var lang := "en"
var mode := ""

func _ready() -> void:
	setup()
	lang = OS.get_environment("KAMI_E2E_LANG") if OS.get_environment("KAMI_E2E_LANG") != "" else "en"
	mode = OS.get_environment("KAMI_E2E_MODE")
	if mode == "insecure":
		await insecure()
	else:
		await run()
	finish()

func p(n: String) -> String:
	return "%s%s" % [n, "-vi" if lang == "vi" else ""]

func t(en: String, vi: String) -> String:
	return vi if lang == "vi" else en

func insecure() -> void:
	await click("setup_start")
	check(await wait_text("not secure", 15.0), "insecure host refused with a clear message")
	await wait(0.4)
	await shot("87-host-insecure")

func scroll_to(n: String) -> void:
	var scroll := find("content").get_child(0) as ScrollContainer
	var target := find(n) as Control
	if scroll and target:
		await frames(3)
		scroll.ensure_control_visible(target)
		await frames(3)

func run() -> void:
	await wait_for("setup_start")
	await click("setup_start")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", "live@example.com")
	await type_in("auth_username", "kami_live")
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await click("createAccount")
	await wait_for("menu_home")
	# ---- báo bản mới ngay khi mở ----
	var act := await wait_for("toast_action", 15.0)
	check(act != null, "startup toast offers the new version")
	check(await wait_text("9.9.9", 2.0), "toast names the new version")
	await wait(0.4)
	await shot(p("80-update-toast"))
	await click("toast_action")
	await wait(0.6)
	check(Router.route == "settings", "toast button opens Settings")
	# ---- Cài đặt → Cập nhật ----
	await wait_for("update_box")
	await scroll_to("update_box")
	if find("update_download") == null:
		await click("update_check")
	check(await wait_for("update_download", 10.0) != null, "update shows a download button")
	check(await wait_text(t("Version 9.9.9 is ready", "Đã có bản 9.9.9"), 5.0), "update names the version and size")
	check(await wait_text("Faster karaoke", 3.0), "release notes shown")
	await scroll_to("update_box")
	await shot(p("81-update-available"))
	await click("update_download")
	check(await wait_for("update_install", 20.0) != null, "download finished and was checked (install button)")
	check(await wait_text(t("downloaded and checked", "Đã tải và kiểm tra"), 3.0), "toast says the file was checked")
	await scroll_to("update_box")
	await shot(p("82-update-downloaded"))
	await click("update_install")
	check(await wait_for("common_ok", 5.0) != null, "install asks for confirmation first")
	await wait(0.3)
	await shot(p("83-update-confirm"))
	await click("common_ok")
	check(await wait_text(t("Installing 9.9.9", "Đang cài 9.9.9"), 8.0), "installer started after confirming")
	await wait(0.5)
	# ---- quyền riêng tư & điều khoản ----
	await scroll_to("settings_legal")
	await click("settings_legal")
	check(await wait_for("legal_terms", 5.0) != null, "privacy & terms window opens")
	check(await wait_text(t("What the KamiAIO server stores", "Máy chủ KamiAIO lưu gì"), 3.0), "privacy text shown")
	await wait(0.4)
	await shot(p("84-legal-privacy"))
	await click("legal_terms")
	await wait(0.4)
	await shot(p("85-legal-terms"))
	await click("close")
	await wait(0.4)
	# ---- cửa sổ hẹp ----
	get_window().size = Vector2i(455, 800)
	await wait(0.8)
	Router.go("settings")
	await wait(0.8)
	await scroll_to("update_box")
	check_no_h_overflow("settings/update @455 " + lang)
	await shot(p("86-compact-update"))
	await click("settings_legal")
	await wait(0.6)
	var m := find("modal") as Control
	check(m != null and m.get_global_rect().end.x <= 455 + 1, "legal window fits in 455 px")
	await shot(p("86b-compact-legal"))
	await click("close")
	get_window().size = Vector2i(1366, 800)
