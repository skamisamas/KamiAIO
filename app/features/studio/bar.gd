# Thanh nổi KamiAIO (bố cục "BandLab toàn màn"): cửa sổ nhỏ không viền, luôn trên cùng.
# Kéo bằng tay cầm bên trái. Nút: phát / dừng BandLab, câu karaoke đang hát (từ Dock), Send file đầu tiên của Dock vào
# BandLab ở playhead, mở lại KamiAIO (về bố cục chia màn), đóng thanh.
extends Window

var _play: Button
var _line: Label
var _next: Label
var _send: Button
var _drag := {on = false, mouse = Vector2i(), win = Vector2i()}
var _tick := 0.0
var _playing := false
var _play_tex: Texture2D
var _pause_tex: Texture2D

func _init() -> void:
	title = "KamiAIO"
	borderless = true
	always_on_top = true
	unresizable = true
	transient = false
	wrap_controls = false
	name = "StudioBar"

func _ready() -> void:
	theme = Ui.ink
	var bg := PanelContainer.new()
	bg.theme_type_variation = "TopBar"
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	var grip := Ui.icon("grip", 2)
	grip.mouse_filter = Control.MOUSE_FILTER_STOP
	grip.mouse_default_cursor_shape = Control.CURSOR_MOVE
	grip.tooltip_text = I18n.t("studio.barDrag")
	grip.custom_minimum_size = Vector2(30, 44)
	grip.gui_input.connect(_on_grip)
	_play = Ui.button({icon = "play", variant = "white", size = "sm", title = "studio.barPlay", name = "bar_play", on_click = _toggle_play})
	_play_tex = _play.icon
	_pause_tex = Ui.button({icon = "pause", size = "sm"}).icon
	_line = Ui.raw("", "H2")
	_line.clip_text = true
	_line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_line.add_theme_color_override("font_color", Color("#e1c432"))
	_next = Ui.raw("", "Small")
	_next.clip_text = true
	_next.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var texts := Ui.col([_line, _next], 0)
	texts.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	texts.alignment = BoxContainer.ALIGNMENT_CENTER
	_send = Ui.button({label = "studio.barSend", icon = "upload", variant = "wood", size = "sm", name = "bar_send", on_click = _send_first})
	var back := Ui.button({icon = "window", variant = "white", size = "sm", title = "studio.barRestore", name = "bar_restore", on_click = func() -> void: Studio.restore_split()})
	var close := Ui.button({icon = "cross", variant = "ghost", size = "sm", title = "common.close", name = "bar_close", on_click = func() -> void:
		Studio.apply("free")})
	bg.add_child(Ui.row([grip, _play, texts, _send, back, close], 8))
	Studio.dock_changed.connect(_refresh)
	_refresh()

func _refresh() -> void:
	var d: Dictionary = Studio.dock
	_line.text = str(d.line) if str(d.line) != "" else I18n.t("studio.barNoLine")
	_next.text = str(d.next)
	_send.disabled = (d.files as Array).is_empty()
	_send.tooltip_text = str(d.files[0].name) if not (d.files as Array).is_empty() else I18n.t("dock.empty")

func _process(delta: float) -> void:
	_tick += delta
	if _tick < 0.25:
		return
	_tick = 0.0
	var st: Variant = Hub.state_of("bandlab")
	var p: bool = st is Dictionary and bool(st.playing)
	if p != _playing:
		_playing = p
		_play.icon = _pause_tex if p else _play_tex
	_play.disabled = not Studio.connected()

func _toggle_play() -> void:
	var r := await Hub.command("bandlab", "pause" if _playing else "play")
	if not r.ok:
		_flash(r.error)

func _send_first() -> void:
	var files: Array = Studio.dock.files
	if files.is_empty():
		return
	var f: Dictionary = files[0]
	_send.disabled = true
	var r := await Hub.command("bandlab", "importFile", {module = f.module, path = f.path, name = f.name, time = Hub.estimate(Hub.state_of("bandlab"))})
	_send.disabled = false
	if r.ok:
		_flash("dock.sentToast", {name = f.name})
	else:
		_flash(r.error if str(r.error).begins_with("err.") else "dock.failed")

## App đang thu nhỏ nên thông báo hiện ngay trên thanh (dòng dưới) vài giây.
func _flash(key: String, params := {}) -> void:
	_next.text = I18n.t(key, params)
	get_tree().create_timer(3.0).timeout.connect(func() -> void:
		if is_instance_valid(_next):
			_refresh())

func _on_grip(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT:
		_drag.on = e.pressed
		_drag.mouse = DisplayServer.mouse_get_position()
		_drag.win = position
	elif e is InputEventMouseMotion and _drag.on:
		position = _drag.win + DisplayServer.mouse_get_position() - _drag.mouse
