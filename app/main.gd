# KamiAIO — điểm vào app. Khởi động agent → ngôn ngữ → cài đặt lần đầu → mạng → đăng nhập → PIN → khung app.
extends Control

const Look := preload("res://core/look.gd")
const Screen := preload("res://core/screen.gd")
const Setup := preload("res://features/setup/setup.gd")
const Auth := preload("res://features/auth/auth.gd")
const Shell := preload("res://features/shell/shell.gd")
const Store := preload("res://features/store/store.gd")
const Settings := preload("res://features/settings/settings.gd")
const Layouts := preload("res://features/studio/layouts.gd")
const StudioKeys := preload("res://features/studio/keys.gd")
const Layout := preload("res://shared/layout.gd")
const Palette := preload("res://features/comfort/palette.gd")
const Shortcuts := preload("res://features/comfort/shortcuts.gd")
const Tour := preload("res://features/comfort/tour.gd")
const Drop := preload("res://features/comfort/drop.gd")
const Update := preload("res://features/settings/update.gd")

var stage := ""
var shell_cleanup: Variant = null
var screen: Control

func _ready() -> void:
	if Desk.secondary:
		return # đã có KamiAIO đang chạy: bản này chỉ chuyển file sang rồi thoát
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = Ui.cream
	# nhỏ nhất vừa bố cục KamiAIO 1/3 màn hình (khung app tự gọn khi hẹp)
	get_window().min_size = Vector2i(420, 360)
	get_window().title = "KamiAIO"
	var bg := TextureRect.new()
	var grad := Gradient.new()
	grad.set_color(0, Color("#4a3036"))
	grad.set_color(1, Look.BG)
	var gt := GradientTexture2D.new()
	gt.gradient = grad
	gt.fill = GradientTexture2D.FILL_RADIAL
	gt.fill_from = Vector2(0.5, -0.2)
	gt.fill_to = Vector2(0.5, 0.8)
	gt.width = 256
	gt.height = 256
	bg.texture = gt
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_SCALE
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	screen = Control.new()
	screen.set_anchors_preset(Control.PRESET_FULL_RECT)
	screen.name = "screen"
	add_child(screen)
	_set_cursor()
	_boot()

func _set_cursor() -> void:
	var c: Texture2D = load("res://assets/ui/cursor/cursor.png")
	var d: Texture2D = load("res://assets/ui/cursor/cursor-down.png")
	Input.set_custom_mouse_cursor(c, Input.CURSOR_ARROW, Vector2(2, 2))
	Input.set_custom_mouse_cursor(d, Input.CURSOR_POINTING_HAND, Vector2(2, 2))

func _boot() -> void:
	var splash := Screen.center_screen(screen, [Ui.raw("Starting KamiAIO…")], 360)
	(splash.get_child(0) as Label).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if not await Agent.start():
		_offline("err.agentStart", false)
		return
	var st := await Session.refresh()
	await Session.load_lang(str(st.get("lang", "en")))
	Store.register()
	Settings.register()
	Hub.connect_agent()
	add_child(StudioKeys.new())
	_comfort()
	Session.start_polling()
	Session.changed.connect(_on_status)
	await decide(true)
	var e2e := OS.get_environment("KAMI_E2E")
	if e2e != "":
		var s: GDScript = load(e2e)
		var driver: Node = s.new()
		driver.set_meta("main", self)
		add_child(driver)

func _on_status(s: Dictionary) -> void:
	var want := "offline" if not s.get("online", false) else ("auth" if not s.get("loggedIn", false) else ("pin" if not s.get("unlocked", false) else "app"))
	if stage == "app" and want != "app":
		decide()
	elif stage == "offline" and s.get("online", false):
		decide()
	elif stage == "pin" and want == "auth":
		decide()

func _offline(key: String, retry := true) -> void:
	var children: Array = [Ui.icon("wifi-off", 6), Ui.text("offline.title", {}, "H1"), Ui.para(key)]
	if retry:
		children.append(Ui.button({label = "offline.retry", icon = "sync", on_click = func() -> void: decide(true)}))
	var box := Screen.center_screen(screen, children, 460)
	for c in box.get_children():
		# chữ tự xuống dòng phải chiếm cả bề ngang, nếu co lại thì mỗi dòng chỉ còn một từ
		var wraps := c is Label and (c as Label).autowrap_mode != TextServer.AUTOWRAP_OFF
		c.size_flags_horizontal = Control.SIZE_FILL if wraps else Control.SIZE_SHRINK_CENTER
		if c is Label:
			(c as Label).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

func decide(force := false) -> void:
	var st := await Session.refresh()
	if st.is_empty():
		if stage != "agent-down":
			_leave_shell()
			stage = "agent-down"
			_offline("offline.agentDown")
		return
	var setup: Dictionary = await Api.get_json("/api/setup")
	var next := "setup" if setup.get("firstRun", false) else ("offline" if not st.get("online", false) else ("auth" if not st.get("loggedIn", false) else ("pin" if not st.get("unlocked", false) else "app")))
	if next == stage and not force:
		return
	_leave_shell()
	stage = next
	get_window().title = str(Session.app_config().get("brandName", "KamiAIO"))
	match next:
		"setup":
			Setup.render(screen, func() -> void: decide(true))
		"offline":
			var he := str(st.get("hostError", "")) if st.get("hostError") != null else ""
			_offline(he if he != "" else "offline.body")
		"auth":
			Auth.render_auth(screen, func() -> void: decide(true))
		"pin":
			Auth.render_pin(screen, func() -> void: decide(true), Session.user_name())
		"app":
			await Modules.load_all()
			shell_cleanup = Shell.render(screen, [func() -> Control: return Layouts.menu_button()])
			_after_shell.call_deferred()

func _leave_shell() -> void:
	if shell_cleanup is Callable:
		(shell_cleanup as Callable).call()
	shell_cleanup = null

# ---------------- 0.6.0 "Comfort": phím tắt, Ctrl+K, tour, file thả vào, lỗi có nút "Mở log" ----------------

func _comfort() -> void:
	Ui.on_open_logs = open_logs
	var keys := Shortcuts.new()
	keys.in_app = func() -> bool: return stage == "app"
	keys.actions = {
		palette = open_palette,
		menu = func(n: int) -> void:
			var items := Shell.menu_items()
			if n < items.size():
				Router.go(str(items[n].route)),
		settings = func() -> void: Router.go("settings"),
		lock = lock,
		help = Shortcuts.show_help,
	}
	add_child(keys)
	Desk.request.connect(_on_request)
	Desk.files_opened.connect(func(files: PackedStringArray) -> void:
		if stage == "app":
			Drop.choose(files)
		else:
			Desk.pending.append_array(files))

func _on_request(what: String) -> void:
	if what == "tour":
		start_tour()
	elif what == "shortcuts":
		Shortcuts.show_help()
	elif what == "palette":
		open_palette()

var booted := false

func _after_shell() -> void:
	if stage != "app":
		return
	if not booted:
		booted = true
		print("[boot] app ready in %d ms" % Time.get_ticks_msec())
	var p := Desk.take_pending()
	if p.size():
		Drop.choose(p)
	var e2e := OS.get_environment("KAMI_E2E") != ""
	if not bool(Prefs.get_value("tour_done", false)) and (not e2e or OS.get_environment("KAMI_E2E_TOUR") == "1"):
		start_tour()
	if not update_checked and (not e2e or OS.get_environment("KAMI_E2E_UPDATE") == "1"):
		update_checked = true
		_check_update()

var update_checked := false

## Mở app: có bản mới thì báo một lần (không tự tải, không tự cài).
func _check_update() -> void:
	var r := await Update.check()
	if r.ok and Update.newer():
		Ui.toast("update.toast", "info", {v = Update.latest_version()}, {label = "update.view", on_click = func() -> void: Router.go("settings")})

func start_tour() -> void:
	if Router.route != "home":
		Router.go("home")
	await get_tree().process_frame
	Tour.start([
		{target = "", title = "tour.welcome.title", body = "tour.welcome.body"},
		{target = "menu_home", title = "tour.menu.title", body = "tour.menu.body"},
		{target = "bandlab", title = "tour.bandlab.title", body = "tour.bandlab.body"},
		{target = "layout_menu", title = "tour.layout.title", body = "tour.layout.body"},
		{target = "menu_store", title = "tour.store.title", body = "tour.store.body"},
		{target = "", title = "tour.keys.title", body = "tour.keys.body"},
	], func() -> void: Prefs.set_value("tour_done", true))

func lock() -> void:
	Sfx.play("lock")
	await Api.post("/api/auth/lock", {})
	await Session.refresh()

func open_logs() -> void:
	await Api.post("/api/system/open-logs", {})

## Mục cho bảng lệnh: mọi trang trong menu + lệnh của app.
func palette_items() -> Array:
	var out: Array = []
	var n := 0
	for it in Shell.menu_items():
		var r := str(it.route)
		out.append({label = I18n.t(str(it.label)), extra = r.replace("/", " ") + " " + I18n.english_of(str(it.label)), icon = str(it.icon), hint = "palette.page",
			keys = "Ctrl+%d" % (n + 1) if n < 9 else "", run = func() -> void: Router.go(r)})
		n += 1
	var act := func(label: String, icon: String, cb: Callable, keys := "") -> void:
		out.append({label = I18n.t(label), extra = I18n.english_of(label), icon = icon, hint = "palette.action", keys = keys, run = cb})
	act.call("palette.openBandlab", "plug", func() -> void:
		var r := await Studio.open_bandlab()
		if not r.ok:
			Ui.toast(r.key, "error"))
	for i in Layout.KINDS.size():
		var k: String = Layout.KINDS[i]
		out.append({label = I18n.t("palette.layout", {name = I18n.t("studio.kind." + k)}), extra = "layout " + k, icon = "layout", hint = "palette.action",
			keys = "Ctrl+Alt+%d" % (i + 1), run = func() -> void: Studio.apply(k)})
	act.call("palette.zoomIn", "search", func() -> void: Desk.zoom(0.1), "Ctrl+=")
	act.call("palette.zoomOut", "search", func() -> void: Desk.zoom(-0.1), "Ctrl+-")
	act.call("palette.zoomReset", "search", func() -> void: Desk.set_scale(1.0), "Ctrl+0")
	act.call("palette.shortcuts", "keyboard", Shortcuts.show_help, "F1")
	act.call("palette.tour", "star", start_tour)
	act.call("palette.logs", "list", open_logs)
	act.call("palette.lock", "lock", lock, "Ctrl+L")
	return out

func open_palette() -> void:
	if get_tree().root.find_child("palette", false, false):
		return
	Palette.open(palette_items())
