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

var stage := ""
var shell_cleanup: Variant = null
var screen: Control

func _ready() -> void:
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
		c.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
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
			_offline("offline.body")
		"auth":
			Auth.render_auth(screen, func() -> void: decide(true))
		"pin":
			Auth.render_pin(screen, func() -> void: decide(true), Session.user_name())
		"app":
			await Modules.load_all()
			shell_cleanup = Shell.render(screen, [func() -> Control: return Layouts.menu_button()])

func _leave_shell() -> void:
	if shell_cleanup is Callable:
		(shell_cleanup as Callable).call()
	shell_cleanup = null
