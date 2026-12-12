# E2E "Membership" (0.8.0): đăng ký → dùng thử 7 ngày (module của gói mở) → tua giờ host thử (KAMI_FAKE_NOW_FILE) →
# báo còn 1 ngày → hết hạn: trang chủ khoá + nút Gia hạn → mua 1 tháng (webhook SePay giả gửi thẳng host thử) → mở lại;
# Kho có Pro / Ultra / KamiApp "Sắp ra mắt"; tài khoản thứ 3 cùng IP bị từ chối; admin khoá rồi gỡ khoá. Cửa sổ 455 px.
# Chạy qua tests/e2e/membership.ts. Ảnh: tests/e2e/out/9*.png
extends "driver.gd"

const DAY := 86400000
var lang := "en"
var host := ""

func _ready() -> void:
	setup()
	lang = OS.get_environment("KAMI_E2E_LANG") if OS.get_environment("KAMI_E2E_LANG") != "" else "en"
	await run()
	finish()

func p(n: String) -> String:
	return "%s%s" % [n, "-vi" if lang == "vi" else ""]

func t(en: String, vi: String) -> String:
	return vi if lang == "vi" else en

func set_time(ms: int) -> void:
	var f := FileAccess.open(OS.get_environment("KAMI_FAKE_NOW_FILE"), FileAccess.WRITE)
	f.store_string(str(ms))
	f.close()

## Gọi thẳng host thử (webhook giả, API quản trị). {status, data}
func host_call(method: String, path: String, body: Variant, headers: PackedStringArray) -> Dictionary:
	if host == "":
		host = FileAccess.get_file_as_string(OS.get_environment("KAMI_E2E_HOST_FILE")).strip_edges()
	var r := HTTPRequest.new()
	add_child(r)
	var h := PackedStringArray(["Content-Type: application/json"]) + headers
	r.request(host + path, h, HTTPClient.METHOD_POST if method == "POST" else HTTPClient.METHOD_GET, JSON.stringify(body) if body != null else "")
	var res: Array = await r.request_completed
	r.queue_free()
	var d: Variant = JSON.parse_string((res[3] as PackedByteArray).get_string_from_utf8())
	return {status = res[1], data = d if d is Dictionary else {}}

func admin(path: String, body: Dictionary) -> Dictionary:
	return await host_call("POST", path, body, PackedStringArray(["x-admin-key: " + OS.get_environment("KAMI_E2E_ADMIN_KEY")]))

## Chờ trạng thái agent (heartbeat của host thử 5 giây) thoả điều kiện.
func wait_status(cond: Callable, sec := 25.0) -> bool:
	var end := Time.get_ticks_msec() + int(sec * 1000)
	while Time.get_ticks_msec() < end:
		var st := await Session.refresh()
		if cond.call(st):
			return true
		await wait(0.5)
	return false

func scroll_to(n: String) -> void:
	var scroll := find("content").get_child(0) as ScrollContainer
	var target := find(n) as Control
	if scroll and target:
		await frames(3)
		scroll.ensure_control_visible(target)
		await frames(3)

func register(email: String, user: String) -> void:
	await wait_for("auth_createAccount")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", email)
	await type_in("auth_username", user)
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await click("createAccount")

func login(user: String) -> void:
	await wait_for("auth_login")
	await type_in("auth_login", user)
	await type_in("auth_password", "demo1234")
	await click("signIn")

func logout() -> void:
	await Api.post("/api/auth/logout", {})
	await main.decide(true)
	await wait(0.5)

func run() -> void:
	set_time(0)
	await wait_for("setup_start")
	await click("setup_start")
	await register("plan@example.com", "kami_plan")
	await wait_for("menu_home")
	await wait(1.0)
	var st := Session.status
	check(str(st.get("plans", [{}])[0].get("source", "")) == "trial", "new account from the app gets the free trial")
	# ---- Kho: gói BandLab, Pro / Ultra / KamiApp "Sắp ra mắt"; module của gói cài được nhờ dùng thử ----
	Router.go("store")
	await wait_for("store_plan")
	check(find("store_soon_pro") != null and (find("store_soon_pro") as Button).disabled, "Pro is shown as coming soon (disabled)")
	check(find("store_soon_ultra") != null and (find("store_soon_ultra") as Button).disabled, "Ultra is shown as coming soon (disabled)")
	check(find("soon_kamiapp") != null, "KamiApp section shows a coming-soon card")
	check(await wait_text(t("In the BandLab plan", "Trong gói BandLab"), 10.0), "plan modules are labelled")
	await wait(0.5)
	await shot(p("90-store-plan"))
	await click("install_audio-tools")
	check(await wait_text(t("Installed v", "Đã cài v"), 30.0), "plan module installs during the trial")
	await Modules.load_all()
	check(Modules.get_module("audio-tools") != null and Modules.get_module("audio-tools").allowed, "plan module is open during the trial")
	# cài xong kho vẽ lại (nạp lại chữ + module) → chờ trang mới rồi mới cuộn
	await wait(1.5)
	await wait_for("soon_kamiapp")
	await scroll_to("soon_kamiapp")
	await shot(p("90b-store-kamiapp"))
	# ---- Gói của tôi: dùng thử còn 7 ngày ----
	Router.go("plan")
	await wait_for("plan_buy_m1")
	check(await wait_text(t("7 days left", "Còn 7 ngày"), 5.0), "trial shows 7 days left")
	check(await wait_text(t("Save 25%", "Tiết kiệm 25%"), 3.0), "6-month option shows the saving")
	await wait(0.4)
	await shot(p("91-plan-trial"))
	# ---- tua tới còn < 1 ngày → toast báo trước ----
	set_time(6 * DAY + 3600000)
	Router.go("home")
	Prefs.set_value("plan_warned", "")
	await wait(6.0)
	(load("res://features/store/plan.gd") as GDScript).call("check_warn")
	check(await wait_text(t("ends in 1 day", "còn 1 ngày"), 10.0), "warning 1 day before the end")
	await wait(0.4)
	await shot(p("92-plan-warn"))
	# ---- hết hạn: module khoá, dữ liệu còn, nút Gia hạn ----
	set_time(8 * DAY)
	check(await wait_status(func(s: Dictionary) -> bool: return not (s.get("owned", []) as Array).has("audio-tools")), "plan modules lock when the plan ends")
	await wait(2.0)
	Router.go("home")
	await wait_for("open_audio-tools")
	check(await wait_text(t("Plan ended", "Gói đã hết hạn"), 10.0), "home card says the plan ended")
	check((find("open_audio-tools") as Button).text == t("Renew", "Gia hạn"), "locked plan module offers Renew")
	await wait(0.4)
	await shot(p("93-plan-expired-home"))
	await click("open_audio-tools")
	await wait_for("plan_buy_m1")
	check(Router.route == "plan", "Renew opens My plan")
	check(await wait_text(t("data is kept", "vẫn còn nguyên"), 5.0), "expired plan says data is kept")
	await wait(0.4)
	await shot(p("94-plan-renew"))
	# ---- 455 px ----
	get_window().size = Vector2i(455, 800)
	await wait(1.0)
	check_no_h_overflow("plan @455 " + lang)
	await shot(p("94b-plan-455"))
	get_window().size = Vector2i(1366, 800)
	await wait(0.8)
	# ---- mua 1 tháng: webhook SePay giả ----
	await click("plan_buy_m1")
	var modal := await wait_for("pay_modal", 10.0)
	check(modal != null, "payment window opens")
	await wait(0.5)
	await shot(p("95-plan-pay"))
	var code := ""
	for le in modal.find_children("*", "LineEdit", true, false):
		if (le as LineEdit).text.begins_with("KAMI"):
			code = (le as LineEdit).text
	check(code != "", "payment note has the order code")
	var hook := await host_call("POST", "/api/pay/sepay-webhook", {id = "e2e-" + lang, transferType = "in", transferAmount = 20000, content = "CK " + code}, PackedStringArray(["Authorization: Apikey e2e-webhook-key"]))
	check(hook.status == 200, "fake SePay webhook accepted")
	check(await wait_text(t("Payment received", "Đã nhận"), 15.0), "app sees the payment")
	check(await wait_status(func(s: Dictionary) -> bool: return (s.get("owned", []) as Array).has("audio-tools")), "plan modules open again after paying")
	await wait(2.0)
	Router.go("plan")
	check(await wait_text(t("30 days left", "Còn 30 ngày"), 10.0), "1 month added from today (plan had ended)")
	await wait(0.5)
	await shot(p("96-plan-renewed"))
	check(Modules.get_module("audio-tools") != null and Modules.get_module("audio-tools").allowed, "audio tools usable again")
	# ---- tài khoản thứ 3 cùng IP bị từ chối ----
	await logout()
	await register("second@example.com", "kami_second")
	await wait_for("menu_home")
	await logout()
	await register("third@example.com", "kami_third")
	check(await wait_text(t("from this network", "từ mạng của bạn"), 10.0), "third account from the same IP is refused (generic message)")
	await wait(0.4)
	await shot(p("97-ip-limit"))
	# ---- admin khoá → đăng nhập báo tạm khoá → admin gỡ → đăng nhập được ----
	var b := await admin("/api/admin/user/ban", {username = "kami_second", days = 3, reason = "e2e"})
	check(b.status == 200, "admin can suspend an account")
	await click("auth_signIn")
	await login("kami_second")
	check(await wait_text(t("suspended", "tạm khoá"), 10.0), "suspended account is told clearly")
	await wait(0.4)
	await shot(p("99-suspended"))
	var u := await admin("/api/admin/user/unban", {username = "kami_second"})
	check(u.status == 200, "admin lifts the suspension")
	await click("signIn")
	await wait_for("pin_2", 15.0)
	for k in "258014":
		await click("pin_" + k)
	check(await wait_for("menu_home", 15.0) != null, "account works again after unban")
