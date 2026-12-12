# Kho module: cài / cập nhật / gỡ / bật tắt / mua (SePay VietQR). Giá và quyền do máy chủ quyết.
extends RefCounted

const Version := preload("res://shared/version.gd")
const Pay := preload("pay.gd")
const Plan := preload("plan.gd")

static func register() -> void:
	Router.register("store", func(page: Control, _p: Dictionary) -> Variant:
		_render(page)
		return null)
	Plan.register()

static func money(n: float) -> String:
	return Pay.money(n)

static func _render(page: Control) -> void:
	var grid := Ui.grid(250)
	var ref := {}  # lambda tự gọi lại chính nó: phải qua Dictionary
	var load_fn := func() -> void:
		# trang đã bị vẽ lại / rời đi (vd. đóng hộp thanh toán sau khi đổi trang)
		if not is_instance_valid(grid):
			return
		Ui.clear(grid)
		grid.add_child(Ui.text("common.loading"))
		var r := await Api.request("GET", "/api/store")
		if not is_instance_valid(grid):
			return
		Ui.clear(grid)
		if not r.ok:
			grid.add_child(Ui.empty(r.key, "wifi-off"))
			return
		var items: Array = r.data.get("modules", [])
		if items.is_empty():
			grid.add_child(Ui.empty("store.empty", "bag"))
		for it in items:
			if str(it.get("kind", "module")) != "kamiapp":
				grid.add_child(_card(it, ref.load))
	ref.load = load_fn
	page.add_child(Ui.page_head([Ui.icon("bag", 3), Ui.text("store.title", {}, "H1"), Ui.button({icon = "sync", variant = "white", size = "sm", title = "store.refresh", on_click = load_fn})]))
	page.add_child(Ui.para("store.intro", {}, "Muted"))
	# 0.8.0: gói BandLab + Pro / Ultra (sắp ra mắt) ở đầu kho
	page.add_child(Plan.store_strip())
	page.add_child(Ui.text("store.modules", {}, "H2"))
	page.add_child(grid)
	# 0.8.0: KamiApp — ứng dụng riêng nối vào KamiAIO (chưa mở)
	page.add_child(Ui.text("store.kamiapp", {}, "H2"))
	var kgrid := Ui.grid(250)
	kgrid.add_child(Plan.soon_card("store.kamiappTitle", "store.kamiappDesc", "window", "soon_kamiapp"))
	page.add_child(kgrid)
	load_fn.call()

static func _card(it: Dictionary, reload: Callable) -> Control:
	var id := str(it.id)
	var lm: Variant = Modules.get_module(id)
	var installed: Variant = it.get("installed")
	var has_update: bool = installed != null and Version.compare(str(it.version), str(installed)) > 0
	var actions := Ui.flow([], 8)
	var in_plan: bool = it.get("plan") != null and str(it.get("plan")) != ""
	if not it.owned:
		if in_plan:
			actions.add_child(Ui.button({label = "store.seePlan", variant = "wood", icon = "star", name = "plan_" + id, on_click = func() -> void: Router.go("plan")}))
		if float(it.price) > 0:
			actions.add_child(Ui.button({label = "store.buy", params = {price = money(float(it.price))}, variant = "red", icon = "coin", name = "buy_" + id, on_click = func() -> void: _buy(it, reload)}))
	elif installed == null:
		actions.add_child(Ui.button({label = "store.install", icon = "download", name = "install_" + id, on_click = func() -> void: _install(id, reload)}))
	else:
		if has_update:
			actions.add_child(Ui.button({label = "store.update", params = {v = it.version}, icon = "download", on_click = func() -> void: _install(id, reload)}))
		if lm != null:
			actions.add_child(Ui.button({label = "store.disable" if lm.enabled else "store.enable", variant = "white", size = "sm", on_click = func() -> void:
				await Api.post("/api/modules/%s/%s" % [id, "disable" if lm.enabled else "enable"], {})
				await Modules.load_all()
				reload.call()}))
			if lm.source == "installed":
				actions.add_child(Ui.button({icon = "trash", variant = "white", size = "sm", title = "store.uninstall", on_click = func() -> void:
					await Api.post("/api/modules/%s/uninstall" % id, {})
					await Modules.load_all()
					reload.call()}))
	var badges := Ui.flow([Ui.raw("v" + str(it.version), "Badge")], 6)
	if in_plan:
		badges.add_child(Ui.text("store.inPlan", {}, "BadgeOk" if it.owned else "BadgeGold"))
	if it.get("bought", false):
		badges.add_child(Ui.text("store.owned", {}, "BadgeOk"))
	elif it.paid and not in_plan:
		badges.add_child(Ui.text("store.owned" if it.owned else "store.paid", {}, "BadgeOk" if it.owned else "BadgeGold"))
	elif not it.paid and not in_plan:
		badges.add_child(Ui.text("store.free", {}, "BadgeOk"))
	if installed != null:
		badges.add_child(Ui.text("store.installedV", {v = installed}, "Badge"))
	for b in badges.get_children():
		(b as Control).size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var desc := Ui.para(str(it.description), {}, "Small")
	desc.add_theme_color_override("font_color", Color("#7a5248"))
	return Ui.card([Ui.icon(str(it.icon)), Ui.text(str(it.name))], [desc, badges, actions], "wood" if it.owned else "red")

static func _install(id: String, reload: Callable) -> void:
	var r := await Api.post("/api/modules/%s/install" % id, {})
	if r.ok:
		Ui.toast("store.installed", "ok")
		# chữ của module mới cài (menu, trang) nằm trong lang/ của nó → nạp lại ngôn ngữ
		await Session.load_lang(I18n.code)
		await Modules.load_all()
	else:
		Ui.toast(r.key, "error")
	reload.call()

static func _buy(it: Dictionary, reload: Callable) -> void:
	var r := await Api.post("/api/store/order", {moduleId = it.id})
	if not r.ok:
		Ui.toast(r.key, "error")
		return
	var order: Dictionary = r.data
	var on_paid := func() -> void: await _install(str(it.id), func() -> void: pass)
	Pay.open(order, "pay.intro", {name = I18n.t(str(it.name)), price = money(float(order.get("amount", 0)))}, on_paid, reload)
