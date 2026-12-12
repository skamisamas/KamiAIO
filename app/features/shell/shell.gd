# Khung app: thanh trên (logo, BandLab, mạng, tài khoản, khoá), menu bên (dựng từ manifest module), vùng nội dung.
# Cửa sổ hẹp (< COMPACT px, vd. bố cục KamiAIO 1/3 màn hình): menu bên chỉ còn icon, thanh trên rút gọn.
extends RefCounted

const COMPACT := 1000

const CORE_MENU := [
	{route = "home", label = "menu.home", icon = "home", order = 0, section = "main"},
	{route = "plan", label = "menu.plan", icon = "star", order = 890, section = "settings"},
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

## Dựng khung; trả hàm dọn dẹp. extras: nút thêm cho thanh trên (main.gd ghép từ feature khác).
static func render(root: Control, extras: Array = []) -> Callable:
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
	var logo_small: Control = Ui.image("res://assets/ui/brand/k.png", 1.0) if brand == "KamiAIO" else Ui.raw(brand.left(2), "H2")
	logo_small.tooltip_text = brand
	logo_small.visible = false
	var bl_dot := Ui.dot(false)
	var bl_btn := Ui.button({label = "shell.bandlab", icon = "plug", variant = "white", size = "sm", title = "shell.bandlabHint", name = "bandlab", on_click = func() -> void:
		var r := await Studio.open_bandlab()
		if not r.ok:
			Ui.toast(r.key, "error")})
	var extra_nodes: Array = []
	for e in extras:
		extra_nodes.append((e as Callable).call())
	var net_dot := Ui.dot(true)
	var net_label := Ui.text("shell.online", {}, "Small")
	var user_label := Ui.raw(Session.user_name(), "Small")
	var lock := Ui.button({icon = "lock", variant = "white", size = "sm", title = "shell.lock", name = "lock", on_click = func() -> void:
		Sfx.play("lock")
		await Api.post("/api/auth/lock", {})
		await Session.refresh()})
	var user_box := Ui.row([Ui.icon("user"), user_label], 6)
	top.add_child(Ui.row([logo, logo_small, Ui.spacer()] + extra_nodes + [Ui.row([bl_dot, bl_btn], 6), Ui.row([net_dot, net_label], 6), user_box, lock], 14))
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

	var state := {cleanup = null, compact = false}

	var draw_menu := func() -> void:
		Ui.clear(side)
		var section := ""
		var active := Router.route
		for it in menu_items():
			if it.section != section and state.compact:
				section = it.section
				if side.get_child_count():
					var gap := Control.new()
					gap.custom_minimum_size.y = 10
					side.add_child(gap)
			elif it.section != section:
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
			b.text = "" if state.compact else I18n.t(it.label)
			b.tooltip_text = I18n.t(it.label)
			b.alignment = HORIZONTAL_ALIGNMENT_CENTER if state.compact else HORIZONTAL_ALIGNMENT_LEFT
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
		var page: Array = Ui.scroll_page(Vector4(8, 14, 8, 40) if state.compact else Vector4(26, 22, 26, 40))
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

	# cửa sổ hẹp → gọn
	var buttons: Array = [bl_btn] + extra_nodes.filter(func(n: Variant) -> bool: return n is Button)
	var set_compact := func() -> void:
		var c: bool = root.get_viewport_rect().size.x < COMPACT
		if c == state.compact:
			return
		state.compact = c
		side_scroll.custom_minimum_size.x = 56 if c else 236
		for k in ["margin_left", "margin_right"]:
			side_m.add_theme_constant_override(k, 4 if c else 10)
		logo.visible = not c
		logo_small.visible = c
		net_label.visible = not c
		user_box.visible = not c
		for b in buttons:
			var btn := b as Button
			if not btn.has_meta("full"):
				btn.set_meta("full", btn.text)
			btn.text = "" if c else str(btn.get_meta("full"))
		if state.get("ready", false):
			render_route.call()
	root.get_viewport().size_changed.connect(set_compact)
	set_compact.call()

	Router.register("home", func(page: Control, _p: Dictionary) -> Variant:
		_render_home(page)
		return null)
	Router.changed.connect(render_route)
	Modules.modules_changed.connect(render_route)
	Session.changed.connect(draw_status)
	Hub.sources_changed.connect(draw_bandlab)
	draw_status.call(Session.status)
	draw_bandlab.call()
	state.ready = true
	render_route.call()
	return func() -> void:
		if state.cleanup is Callable and (state.cleanup as Callable).is_valid():
			(state.cleanup as Callable).call()
		Router.changed.disconnect(render_route)
		Modules.modules_changed.disconnect(render_route)
		Session.changed.disconnect(draw_status)
		Hub.sources_changed.disconnect(draw_bandlab)
		if root.get_viewport().size_changed.is_connected(set_compact):
			root.get_viewport().size_changed.disconnect(set_compact)

static var _icons := {}

## Icon menu phóng ×2 (giữ cache: menu vẽ lại mỗi lần đổi trang / ngôn ngữ / bề rộng).
static func _icon_tex(name: String) -> Texture2D:
	if _icons.has(name):
		return _icons[name]
	var img := Ui.icon_texture(name).get_image()
	if img.is_compressed():
		img.decompress()
	img.resize(img.get_width() * 2, img.get_height() * 2, Image.INTERPOLATE_NEAREST)
	_icons[name] = ImageTexture.create_from_image(img)
	return _icons[name]

## Trang chủ: lời chào, thông báo của chủ, thẻ cho từng module.
static func _render_home(page: Control) -> void:
	page.add_child(Ui.page_head([Ui.text("home.hello", {name = Session.user_name()}, "H1")]))
	var sus := float(Session.status.get("suspendedUntil", 0))
	if sus > 0:
		page.add_child(Ui.panel([Ui.wrapl(Ui.text("home.suspended"))], "note"))
	var ann := str(Session.app_config().get("announcement", ""))
	if ann != "":
		page.add_child(Ui.panel([Ui.wrapl(Ui.raw(ann))], "note"))
	var grid := Ui.grid(300)
	for m in Modules.loaded:
		var id := str(m.manifest.id)
		var usable: bool = not m.routes.is_empty()
		var first_route := str(m.manifest.menu[0].get("route", "home")) if m.manifest.menu.size() else "home"
		# 0.8.0: module của gói thuê bao bị khoá = gói hết hạn → nút Gia hạn (dữ liệu vẫn còn)
		var in_plan: bool = str(m.manifest.get("plan", "")) != ""
		var state_key := ("home.planLocked" if in_plan else "home.locked") if not m.allowed else ("home.disabled" if not m.enabled else str(m.error))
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
		var target := "%s/%s" % [id, first_route] if usable else ("plan" if in_plan and not m.allowed else "store")
		body.append(Ui.button({label = "home.open" if usable else ("home.renew" if target == "plan" else "home.manage"), variant = "wood" if usable else ("red" if target == "plan" else "white"), name = "open_" + id,
			on_click = func() -> void: Router.go(target)}))
		grid.add_child(Ui.card([Ui.icon(str(m.manifest.icon)), Ui.text(str(m.manifest.name))], body, "wood" if m.allowed else "red"))
	var more_desc := Ui.para("home.moreDesc", {}, "Small")
	more_desc.add_theme_color_override("font_color", Color("#7a5248"))
	var more_tile := PanelContainer.new()
	more_tile.theme_type_variation = "Slot"
	more_tile.custom_minimum_size = Vector2(64, 64)
	more_tile.add_child(Ui.icon("big-plus", 3))
	grid.add_child(Ui.card([Ui.icon("bag"), Ui.text("home.moreTitle")], [Ui.row([more_tile, more_desc]), Ui.button({label = "menu.store", variant = "white", on_click = func() -> void: Router.go("store")})]))
	page.add_child(grid)
