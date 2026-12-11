# Kho module: cài / cập nhật / gỡ / bật tắt / mua (SePay VietQR). Giá và quyền do máy chủ quyết.
extends RefCounted

const Version := preload("res://shared/version.gd")

static func register() -> void:
	Router.register("store", func(page: Control, _p: Dictionary) -> Variant:
		_render(page)
		return null)

static func money(n: float) -> String:
	var s := str(int(n))
	var out := ""
	var c := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		c += 1
		if c % 3 == 0 and i > 0:
			out = "." + out
	return out + "đ"

static func _render(page: Control) -> void:
	var grid := Ui.grid(250)
	var ref := {}  # lambda tự gọi lại chính nó: phải qua Dictionary
	var load_fn := func() -> void:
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
			grid.add_child(_card(it, ref.load))
	ref.load = load_fn
	page.add_child(Ui.page_head([Ui.icon("bag", 3), Ui.text("store.title", {}, "H1"), Ui.button({icon = "sync", variant = "white", size = "sm", title = "store.refresh", on_click = load_fn})]))
	page.add_child(Ui.para("store.intro", {}, "Muted"))
	page.add_child(grid)
	load_fn.call()

static func _card(it: Dictionary, reload: Callable) -> Control:
	var id := str(it.id)
	var lm: Variant = Modules.get_module(id)
	var installed: Variant = it.get("installed")
	var has_update: bool = installed != null and Version.compare(str(it.version), str(installed)) > 0
	var actions := Ui.row([], 8)
	if not it.owned:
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
	var badges := Ui.row([Ui.raw("v" + str(it.version), "Badge")], 6)
	if it.paid:
		badges.add_child(Ui.text("store.owned" if it.owned else "store.paid", {}, "BadgeOk" if it.owned else "BadgeGold"))
	else:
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
	var status := Ui.para("pay.waiting", {}, "Small")
	var qr := TextureRect.new()
	qr.custom_minimum_size = Vector2(260, 260)
	qr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	qr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	qr.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var info := Ui.col([
		Ui.row([Ui.text("pay.bank", {}, "Small"), Ui.raw(": " + str(order.get("bank", "")), "Small")], 4),
		Ui.row([Ui.text("pay.account", {}, "Small"), Ui.raw(": %s %s" % [order.get("accountNumber", ""), order.get("accountName", "")], "Small")], 4),
		Ui.row([Ui.text("pay.amount", {}, "Small"), Ui.raw(": " + money(float(order.get("amount", 0))), "Small")], 4),
		Ui.row([Ui.text("pay.content", {}, "Small"), Ui.selectable(str(order.get("content", "")))], 4),
	], 4)
	var state := {open = true}
	var m := Ui.modal({title = "pay.title", body = [Ui.para("pay.intro", {name = I18n.t(str(it.name)), price = money(float(order.get("amount", 0)))}), qr, info, Ui.para("pay.note", {}, "SmallMuted"), status],
		actions = [{label = "common.close", variant = "white"}], on_close = func() -> void:
			state.open = false
			reload.call()})
	if str(order.get("qrUrl", "")) != "":
		_load_qr(qr, str(order.qrUrl))
	while state.open:
		await m.get_tree().create_timer(4.0).timeout
		if not state.open:
			break
		var o := await Api.request("GET", "/api/store/order/" + str(order.code))
		if o.ok and o.data.get("status") == "paid":
			status.text = I18n.t("pay.done")
			Sfx.play("purchase")
			Ui.toast("pay.done", "ok")
			await Session.refresh()
			await _install(str(it.id), func() -> void: pass)
			m.close()
			break
		elif o.ok and o.data.get("status") == "expired":
			status.text = I18n.t("pay.expired")

static func _load_qr(target: TextureRect, url: String) -> void:
	var req := HTTPRequest.new()
	target.add_child(req)
	if req.request(url) != OK:
		return
	var res: Array = await req.request_completed
	req.queue_free()
	if res[1] != 200:
		return
	var img := Image.new()
	var bytes: PackedByteArray = res[3]
	if img.load_png_from_buffer(bytes) != OK and img.load_jpg_from_buffer(bytes) != OK:
		return
	target.texture = ImageTexture.create_from_image(img)
