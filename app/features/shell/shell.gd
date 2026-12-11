# Khung app: thanh trên (logo, BandLab, mạng, tài khoản, khoá), menu bên (dựng từ manifest module), vùng nội dung.
extends RefCounted

const CORE_MENU := [
	{route = "home", label = "menu.home", icon = "home", order = 0, section = "main"},
	{route = "store", label = "menu.store", icon = "bag", order = 900, section = "settings"},
	{route = "settings", label = "menu.settings", icon = "gear", order = 910, section = "settings"},
]

static func menu_items() -> Array:
	var items: Array = CORE_MENU.duplicate(true)
	var order: Dictionary = Session.app_config().get("menuOrder", {})
	for m in Modules.loaded:
		if m.routes.is_empty():
			continue
		var id := str(m.manifest.id)
		var o: Variant = order.get(id)
		if o != null and float(o) < 0:
			continue # chủ ẩn trong config.txt
		for e in m.manifest.menu:
			items.append({route = "%s/%s" % [id, e.get("route", "home")], label = e.label, icon = m.manifest.icon, order = float(o) if o != null else float(e.order), section = e.section})
	items.sort_custom(func(a, b): return a.order < b.order)
	return items

## Dựng khung; trả hàm dọn dẹp.
static func render(root: Control) -> Callable:
	Ui.clear(root)
	var brand := str(Session.app_config().get("brandName", "KamiAIO"))
	var layout := Ui.col([], 0)
	layout.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(layout)

	# ---- thanh trên ----
	var top := PanelContainer.new()
	top.theme_type_variation = "TopBar"
	top.theme = Ui.ink
	top.custom_minimum_size.y = 72
	var logo: Control = Ui.image("res://assets/ui/brand/logo-wide.png", 2.0) if brand == "KamiAIO" else Ui.raw(brand, "H2")
	logo.tooltip_text = brand
	var bl_dot := Ui.dot(false)
	var bl_btn := Ui.button({label = "shell.bandlab", icon = "plug", variant = "white", size = "sm", title = "shell.bandlabHint", name = "bandlab", on_click = func() -> void:
		var r := await Api.post("/api/bandlab/open", {})
		if not r.ok:
			Ui.toast(r.key, "error")})
	var net_dot := Ui.dot(true)
	var net_label := Ui.text("shell.online", {}, "Small")
	var user_label := Ui.raw(Session.user_name(), "Small")
	var lock := Ui.button({icon = "lock", variant = "white", size = "sm", title = "shell.lock", name = "lock", on_click = func() -> void:
		Sfx.play("lock")
		await Api.post("/api/auth/lock", {})
		await Session.refresh()})
	top.add_child(Ui.row([logo, Ui.spacer(), Ui.row([bl_dot, bl_btn], 6), Ui.row([net_dot, net_label], 6), Ui.row([Ui.icon("user"), user_label], 6), lock], 14))
	layout.add_child(top)

	# ---- thân ----
	var body := Ui.row([], 0)
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	layout.add_child(body)
	var side_scroll := ScrollContainer.new()
	side_scroll.custom_minimum_size.x = 236
	side_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var side_m := MarginContainer.new()
	side_m.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for k in ["margin_left", "margin_right"]:
		side_m.add_theme_constant_override(k, 10)
	side_m.add_theme_constant_override("margin_top", 14)
	side_scroll.add_child(side_m)
	var side := Ui.col([], 4)
	side.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	side_m.add_child(side)
	body.add_child(side_scroll)
	var line := ColorRect.new()
	line.color = Color(1, 1, 1, 0.05)
	line.custom_minimum_size.x = 2
	body.add_child(line)
	var content := Control.new()
	content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	content.size_flags_vertical = Control.SIZE_EXPAND_FILL
	content.name = "content"
	body.add_child(content)

	var state := {cleanup = null}

	var draw_menu := func() -> void:
		Ui.clear(side)
		var section := ""
		var active := Router.route
		for it in menu_items():
			if it.section != section:
				section = it.section
				var st := Ui.text("menu.section." + section, {}, "SmallMuted")
				st.text = st.text.to_upper()
				var mm := MarginContainer.new()
				mm.add_theme_constant_override("margin_left", 8)
				mm.add_theme_constant_override("margin_top", 10)
				mm.add_child(st)
				side.add_child(mm)
			var r: String = it.route
			var is_active: bool = active == r or (r.contains("/") and active.begins_with(r.split("/")[0] + "/"))
			var b := Button.new()
			b.theme_type_variation = "SideItemActive" if is_active else "SideItem"
			b.text = I18n.t(it.label)
			b.alignment = HORIZONTAL_ALIGNMENT_LEFT
			b.custom_minimum_size.y = 44
			b.icon = _icon_tex(it.icon)
			b.name = "menu_" + r.replace("/", "_")
			b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
			b.mouse_entered.connect(func() -> void: Sfx.play("highlight"))
			b.pressed.connect(func() -> void:
				Sfx.play("clicked-in")
				Router.go(r))
			side.add_child(b)

	var render_route := func(_r: String = "", _p: Dictionary = {}) -> void:
		if state.cleanup is Callable and (state.cleanup as Callable).is_valid():
			(state.cleanup as Callable).call()
		state.cleanup = null
		Ui.clear(content)
		var page: Array = Ui.scroll_page()
		(page[0] as Control).set_anchors_preset(Control.PRESET_FULL_RECT)
		content.add_child(page[0])
		var render: Callable = Router.routes.get(Router.route, Router.routes.get("home"))
		state.cleanup = render.call(page[1], Router.params)
		draw_menu.call()

	var draw_status := func(s: Dictionary) -> void:
		var on := bool(s.get("online", false))
		Ui.set_dot(net_dot, on)
		net_label.text = I18n.t("shell.online" if on else "shell.offline")
	var draw_bandlab := func(_l: Array = []) -> void:
		Ui.set_dot(bl_dot, Hub.connector_names().has("bandlab"))

	Router.register("home", func(page: Control, _p: Dictionary) -> Variant:
		_render_home(page)
		return null)
	Router.changed.connect(render_route)
	Modules.modules_changed.connect(render_route)
	Session.changed.connect(draw_status)
	Hub.sources_changed.connect(draw_bandlab)
	draw_status.call(Session.status)
	draw_bandlab.call()
	render_route.call()
	return func() -> void:
		if state.cleanup is Callable and (state.cleanup as Callable).is_valid():
			(state.cleanup as Callable).call()
		Router.changed.disconnect(render_route)
		Modules.modules_changed.disconnect(render_route)
		Session.changed.disconnect(draw_status)
		Hub.sources_changed.disconnect(draw_bandlab)

static func _icon_tex(name: String) -> Texture2D:
	var img := Ui.icon_texture(name).get_image()
	if img.is_compressed():
		img.decompress()
	img.resize(img.get_width() * 2, img.get_height() * 2, Image.INTERPOLATE_NEAREST)
	return ImageTexture.create_from_image(img)

## Trang chủ: lời chào, thông báo của chủ, thẻ cho từng module.
static func _render_home(page: Control) -> void:
	page.add_child(Ui.page_head([Ui.text("home.hello", {name = Session.user_name()}, "H1")]))
	var ann := str(Session.app_config().get("announcement", ""))
	if ann != "":
		page.add_child(Ui.panel([Ui.wrapl(Ui.raw(ann))], "note"))
	var grid := Ui.grid(300)
	for m in Modules.loaded:
		var id := str(m.manifest.id)
		var usable: bool = not m.routes.is_empty()
		var first_route := str(m.manifest.menu[0].get("route", "home")) if m.manifest.menu.size() else "home"
		var state_key := "home.locked" if not m.allowed else ("home.disabled" if not m.enabled else str(m.error))
		var desc := Ui.para(str(m.manifest.description), {}, "Small")
		desc.add_theme_color_override("font_color", Color("#7a5248"))
		var tile := PanelContainer.new()
		tile.theme_type_variation = "Slot"
		tile.custom_minimum_size = Vector2(64, 64)
		var ic := Ui.icon(str(m.manifest.icon), 3)
		ic.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		tile.add_child(ic)
		var body: Array = [Ui.row([tile, desc])]
		if state_key != "":
			body.append(Ui.wrapl(Ui.text(state_key, {}, "BadgeRed")))
		body.append(Ui.button({label = "home.open" if usable else "home.manage", variant = "wood" if usable else "white", name = "open_" + id,
			on_click = func() -> void: Router.go("%s/%s" % [id, first_route] if usable else "store")}))
		grid.add_child(Ui.card([Ui.icon(str(m.manifest.icon)), Ui.text(str(m.manifest.name))], body, "wood" if m.allowed else "red"))
	var more_desc := Ui.para("home.moreDesc", {}, "Small")
	more_desc.add_theme_color_override("font_color", Color("#7a5248"))
	var more_tile := PanelContainer.new()
	more_tile.theme_type_variation = "Slot"
	more_tile.custom_minimum_size = Vector2(64, 64)
	more_tile.add_child(Ui.icon("big-plus", 3))
	grid.add_child(Ui.card([Ui.icon("bag"), Ui.text("home.moreTitle")], [Ui.row([more_tile, more_desc]), Ui.button({label = "menu.store", variant = "white", on_click = func() -> void: Router.go("store")})]))
	page.add_child(grid)
