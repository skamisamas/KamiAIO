# Gói của tôi (0.8.0): dùng thử, còn bao lâu, gia hạn 1 / 3 / 6 tháng, Pro / Ultra "Sắp ra mắt", xác minh email.
# Giá, hạn, quyền đều do máy chủ quyết; app chỉ hiện. "Còn N ngày" tính theo giờ máy chủ (now trong /api/plan).
extends RefCounted

const Pay := preload("pay.gd")
const DAY := 86400000.0

## owned + gói + khoá đã thấy lần trước (đổi → nạp lại module, vẽ lại trang)
static var _seen := ""

static func register() -> void:
	Router.register("plan", func(page: Control, _p: Dictionary) -> Variant:
		_render(page)
		return null)
	Session.changed.connect(_on_status)
	# app để mở nhiều ngày: vẫn báo trước 3 / 1 ngày (mỗi mốc một lần)
	var timer := Timer.new()
	timer.wait_time = 3600.0
	timer.autostart = true
	timer.timeout.connect(func() -> void:
		if Session.status.get("loggedIn", false) and Session.status.get("unlocked", false):
			check_warn())
	Router.add_child(timer)

static func _on_status(s: Dictionary) -> void:
	if not s.get("loggedIn", false) or not s.get("unlocked", false):
		_seen = ""
		return
	var key := JSON.stringify([s.get("owned", []), s.get("plans", []), s.get("suspendedUntil", 0)])
	if key == _seen:
		return
	var first := _seen == ""
	_seen = key
	if not first:
		# gói vừa hết hạn / vừa gia hạn: khoá hoặc mở module ngay, không cần mở lại app
		await Modules.load_all()
		Router.restart()
	check_warn()

static func _main(d: Dictionary) -> Dictionary:
	for p in d.get("mine", []):
		if str(p.get("id", "")) == str(d.get("scope", "")):
			return p
	return {}

## Báo trước 3 ngày / 1 ngày và khi vừa hết hạn — mỗi mốc một lần (nhớ trong Prefs).
static func check_warn() -> void:
	var r := await Api.request("GET", "/api/plan")
	if not r.ok:
		return
	var d: Dictionary = r.data
	var main := _main(d)
	if main.is_empty():
		return
	var exp := float(main.get("expiresAt", 0))
	var tag := ""
	if exp <= float(d.get("now", 0)):
		tag = "x"
	elif int(d.get("warn", 0)) > 0:
		tag = str(int(d.warn))
	if tag == "":
		return
	var pref := "%d:%s" % [int(exp), tag]
	if Prefs.get_value("plan_warned", "") == pref:
		return
	Prefs.set_value("plan_warned", pref)
	var key := "plan.toastExpired" if tag == "x" else "plan.toastWarn"
	Ui.toast(key, "error" if tag == "x" else "info", {days = int(tag) if tag != "x" else 0, date = Pay.date(exp)},
		{label = "plan.renewNow", group = "plan_toast", on_click = func() -> void: Router.go("plan")})

static func _render(page: Control) -> void:
	var holder := Ui.col([], 18)
	var ref := {}
	var load_fn := func() -> void:
		# trang đã bị vẽ lại / rời đi (vd. đóng hộp thanh toán sau khi đổi trang)
		if not is_instance_valid(holder):
			return
		Ui.clear(holder)
		holder.add_child(Ui.text("common.loading"))
		var r := await Api.request("GET", "/api/plan")
		if not is_instance_valid(holder):
			return
		Ui.clear(holder)
		if not r.ok:
			holder.add_child(Ui.empty(r.key, "wifi-off"))
			return
		_fill(holder, r.data, ref.load)
	ref.load = load_fn
	page.add_child(Ui.page_head([Ui.icon("star", 3), Ui.text("plan.title", {}, "H1"),
		Ui.button({icon = "sync", variant = "white", size = "sm", title = "store.refresh", on_click = load_fn})]))
	page.add_child(holder)
	load_fn.call()

static func _fill(holder: Control, d: Dictionary, reload: Callable) -> void:
	var main := _main(d)
	var now := float(d.get("now", 0))
	var active := not main.is_empty() and float(main.get("expiresAt", 0)) > now
	holder.add_child(_status_card(d, main, now, active, reload))
	# gia hạn / mua
	holder.add_child(Ui.text("plan.renewTitle" if not main.is_empty() else "plan.buyTitle", {}, "H2"))
	var grid := Ui.grid(220)
	for o in d.get("options", []):
		grid.add_child(_option_card(o, not main.is_empty(), reload))
	if d.get("options", []).is_empty():
		grid.add_child(Ui.empty("plan.noOptions", "coin"))
	holder.add_child(grid)
	# module có trong gói
	var names := Ui.flow([], 6)
	var nm: Dictionary = d.get("planModuleNames", {})
	for id in d.get("planModules", []):
		names.add_child(Ui.raw(str(nm.get(id, id)), "Badge"))
	holder.add_child(Ui.panel([Ui.para("plan.includes"), names, Ui.para("plan.notes", {}, "SmallMuted")], "wood"))
	# Pro / Ultra: chưa bán
	holder.add_child(Ui.text("plan.tiersTitle", {}, "H2"))
	var tg := Ui.grid(220)
	for t in d.get("tiers", []):
		var id := str(t.get("id", ""))
		tg.add_child(soon_card("plan.tier.%s" % id, "plan.tier.%sDesc" % id, "big-bolt" if id == "pro" else "star", "soon_" + id))
	holder.add_child(tg)

static func _status_card(d: Dictionary, main: Dictionary, now: float, active: bool, reload: Callable) -> Control:
	var lines: Array = []
	var sus := float(Session.status.get("suspendedUntil", 0))
	if sus > 0:
		lines.append(Ui.wrapl(Ui.text("plan.suspended", {date = Pay.date(sus)}, "BadgeRed")))
	if main.is_empty():
		lines.append(Ui.para("plan.none", {days = int(d.get("trialDays", 0))}))
	else:
		var exp := float(main.get("expiresAt", 0))
		var trial: bool = str(main.get("source", "")) == "trial"
		if active:
			var days := int(ceil((exp - now) / DAY))
			lines.append(Ui.flow([Ui.text("plan.trialBadge" if trial else "plan.activeBadge", {}, "BadgeOk")], 6))
			lines.append(Ui.para("plan.left", {days = days, date = Pay.date(exp)}, "Big"))
			if int(d.get("warn", 0)) > 0:
				lines.append(Ui.wrapl(Ui.text("plan.warn", {days = days}, "BadgeRed")))
		else:
			lines.append(Ui.flow([Ui.text("plan.expiredBadge", {}, "BadgeRed")], 6))
			lines.append(Ui.para("plan.expired", {date = Pay.date(exp)}, "Big"))
			lines.append(Ui.para("plan.dataKept", {}, "Small"))
	var trial_info: Dictionary = d.get("trial", {})
	if trial_info.get("eligible", false):
		lines.append(Ui.button({label = "plan.startTrial", params = {days = int(d.get("trialDays", 0))}, icon = "star", variant = "red", name = "plan_trial",
			on_click = func() -> void:
				var r := await Api.post("/api/plan/trial", {})
				if r.ok:
					Ui.toast("plan.trialStarted", "ok")
					await Session.refresh()
					await Modules.load_all()
				else:
					Ui.toast(r.key, "error")
				reload.call()}))
	elif trial_info.get("needEmail", false):
		lines.append(_email_box(reload))
	return Ui.card([Ui.icon("star"), Ui.text("plan.bandlab")], lines, "wood" if active else "red")

static func _option_card(o: Dictionary, renew: bool, reload: Callable) -> Control:
	var badges := Ui.flow([], 6)
	if int(o.get("saving", 0)) > 0:
		badges.add_child(Ui.text("plan.save", {pct = int(o.saving)}, "BadgeGold"))
	var body: Array = [
		Ui.text("plan.perMonth", {price = Pay.money(float(o.get("perMonth", 0)))}, "Big"),
		Ui.text("plan.total", {price = Pay.money(float(o.get("price", 0)))}, "Small"),
		badges,
		Ui.button({label = "plan.renew" if renew else "plan.buy", variant = "red", icon = "coin", name = "plan_buy_" + str(o.get("id", "")),
			on_click = func() -> void: _buy(o, reload)}),
	]
	return Ui.card([Ui.icon("star"), Ui.text("plan.months", {n = int(o.get("months", 1))})], body)

static func _buy(o: Dictionary, reload: Callable) -> void:
	var r := await Api.post("/api/plan/order", {planId = o.get("id", "")})
	if not r.ok:
		Ui.toast(r.key, "error")
		return
	var on_paid := func() -> void:
		Ui.toast("plan.renewed", "ok")
		await Modules.load_all()
	Pay.open(r.data, "plan.payIntro", {n = int(o.get("months", 1)), price = Pay.money(float(r.data.get("amount", 0)))}, on_paid, reload)

static func _email_box(reload: Callable) -> Control:
	var code := Ui.field({label = "plan.code", numeric = true, max_length = 6, name = "plan_code"})
	var box := Ui.col([Ui.para("plan.verifyIntro", {email = str((Session.status.get("user", {}) as Dictionary).get("email", ""))}, "Small"), code], 8)
	var verify := func() -> void:
		var r := await Api.post("/api/auth/verify-email", {code = code.value()})
		if not r.ok:
			code.set_error(r.key)
			return
		var t := await Api.post("/api/plan/trial", {})
		if t.ok:
			Ui.toast("plan.trialStarted", "ok")
			await Session.refresh()
			await Modules.load_all()
		reload.call()
	box.add_child(Ui.flow([
		Ui.button({label = "plan.verify", icon = "tick", name = "plan_verify", on_click = verify}),
		Ui.button({label = "plan.resend", variant = "white", size = "sm", name = "plan_resend", on_click = func() -> void:
			var r := await Api.post("/api/auth/send-code", {})
			Ui.toast("plan.codeSent" if r.ok else r.key, "ok" if r.ok else "error")}),
	], 8))
	return box

## Thẻ "Sắp ra mắt" (Pro, Ultra, KamiApp): nút tắt, không mua được.
static func soon_card(title_key: String, desc_key: String, ic: String, name: String) -> Control:
	var desc := Ui.para(desc_key, {}, "Small")
	desc.add_theme_color_override("font_color", Color("#7a5248"))
	var btn := Ui.button({label = "plan.comingSoon", variant = "white", disabled = true, name = name})
	return Ui.card([Ui.icon(ic), Ui.text(title_key)], [desc, Ui.flow([Ui.text("plan.comingSoon", {}, "BadgeGold")], 6), btn])

## Dải đầu trang Kho: thẻ gói BandLab (mở trang Gói của tôi) + Pro / Ultra sắp ra mắt.
static func store_strip() -> Control:
	var grid := Ui.grid(220)
	var desc := Ui.para("plan.storeDesc", {}, "Small")
	desc.add_theme_color_override("font_color", Color("#7a5248"))
	grid.add_child(Ui.card([Ui.icon("star"), Ui.text("plan.bandlab")], [desc,
		Ui.button({label = "plan.open", icon = "star", name = "store_plan", on_click = func() -> void: Router.go("plan")})]))
	grid.add_child(soon_card("plan.tier.pro", "plan.tier.proDesc", "big-bolt", "store_soon_pro"))
	grid.add_child(soon_card("plan.tier.ultra", "plan.tier.ultraDesc", "star", "store_soon_ultra"))
	return grid
