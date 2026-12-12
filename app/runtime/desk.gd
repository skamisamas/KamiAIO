# Desk (autoload, 0.6.0): mọi thứ về cửa sổ app trên máy.
# - Nhớ vị trí / cỡ / phóng to cửa sổ (Prefs section "window"), chỉ khôi phục khi còn nằm trong một màn hình.
# - Phóng to giao diện 100–200 % (`content_scale_factor`).
# - Chỉ một bản chạy: bản đầu mở cổng TCP 127.0.0.1 ngẫu nhiên (ghi ở user://instance.txt kèm mã); bản sau gửi
#   "show" + file cần mở rồi tự thoát.
# - Icon khay (khi hệ điều hành hỗ trợ): đóng cửa sổ thì thu xuống khay nếu người dùng bật.
# - File thả vào cửa sổ / mở bằng "Open with" → tín hiệu files_opened.
extends Node

const Layout := preload("res://shared/layout.gd")

signal files_opened(paths: PackedStringArray)
signal scale_changed(factor: float)
## Yêu cầu tới main.gd từ feature khác (feature không gọi nhau): "tour", "shortcuts", "palette".
signal request(what: String)

const MAGIC := "kamiaio-1"

var secondary := false          ## true: đã có bản khác chạy → bản này chỉ chuyển lời rồi thoát
var pending: PackedStringArray = []   ## file mở trước khi khung app sẵn sàng
var tray_id := -1
var _server: TCPServer
var _token := ""
var _peers: Array = []
var _save_timer: Timer
var _quitting := false

func instance_file() -> String:
	var f := OS.get_environment("KAMI_INSTANCE_FILE")
	return f if f != "" else ProjectSettings.globalize_path("user://instance.txt")

func _ready() -> void:
	var args := _file_args(OS.get_cmdline_user_args())
	if _forward_to_running(args):
		secondary = true
		get_tree().quit()
		return
	_listen()
	pending.append_array(args)
	get_tree().set_auto_accept_quit(false)
	var w := get_window()
	_restore_window()
	set_scale(float(Prefs.get_value("ui_scale", 1.0)), false)
	w.files_dropped.connect(func(files: PackedStringArray) -> void: _open(files))
	_save_timer = Timer.new()
	_save_timer.one_shot = true
	_save_timer.wait_time = 0.6
	_save_timer.timeout.connect(save_window)
	add_child(_save_timer)
	w.size_changed.connect(func() -> void: _save_timer.start())
	_make_tray()
	I18n.changed.connect(func(_c: String) -> void: _tray_menu())
	if OS.get_cmdline_user_args().has("--tray") and tray_id >= 0:
		w.call_deferred("hide")
	elif OS.get_cmdline_user_args().has("--tray"):
		w.mode = Window.MODE_MINIMIZED

# ---------------- file ----------------

## Đối số dòng lệnh là đường dẫn file có thật ("Open with", kéo file lên icon app).
static func _file_args(args: PackedStringArray) -> PackedStringArray:
	var out: PackedStringArray = []
	for a in args:
		if not a.begins_with("--") and FileAccess.file_exists(a):
			out.append(a)
	return out

func _open(files: PackedStringArray) -> void:
	if files.is_empty():
		return
	show_window()
	if files_opened.get_connections().is_empty():
		pending.append_array(files)
	else:
		files_opened.emit(files)

## Khung app sẵn sàng thì lấy file đang chờ.
func take_pending() -> PackedStringArray:
	var p := pending
	pending = PackedStringArray()
	return p

# ---------------- một bản chạy ----------------

func _forward_to_running(files: PackedStringArray) -> bool:
	var f := instance_file()
	if not FileAccess.file_exists(f):
		return false
	var lines := FileAccess.get_file_as_string(f).split("\n")
	if lines.size() < 2 or not lines[0].is_valid_int():
		return false
	var peer := StreamPeerTCP.new()
	if peer.connect_to_host("127.0.0.1", int(lines[0])) != OK:
		return false
	var deadline := Time.get_ticks_msec() + 800
	while Time.get_ticks_msec() < deadline:
		peer.poll()
		if peer.get_status() == StreamPeerTCP.STATUS_CONNECTED:
			break
		if peer.get_status() == StreamPeerTCP.STATUS_ERROR:
			return false
		OS.delay_msec(10)
	if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED:
		return false
	var msg := JSON.stringify({magic = MAGIC, token = lines[1].strip_edges(), files = Array(files)}) + "\n"
	peer.put_data(msg.to_utf8_buffer())
	# chờ bản đang chạy trả lời (cổng cũ có thể đã thuộc về chương trình khác)
	deadline = Time.get_ticks_msec() + 1500
	while Time.get_ticks_msec() < deadline:
		peer.poll()
		if peer.get_available_bytes() > 0:
			var reply := peer.get_utf8_string(peer.get_available_bytes())
			return reply.begins_with(MAGIC)
		OS.delay_msec(10)
	return false

func _listen() -> void:
	_server = TCPServer.new()
	if _server.listen(0, "127.0.0.1") != OK:
		_server = null
		return
	var crypto := Crypto.new()
	_token = crypto.generate_random_bytes(16).hex_encode()
	var f := FileAccess.open(instance_file(), FileAccess.WRITE)
	if f:
		f.store_string("%d\n%s\n" % [_server.get_local_port(), _token])
		f.close()

func _process(_d: float) -> void:
	if _server == null:
		return
	while _server.is_connection_available():
		var p := _server.take_connection()
		_peers.append({peer = p, buf = "", since = Time.get_ticks_msec()})
	for e in _peers.duplicate():
		var p: StreamPeerTCP = e.peer
		p.poll()
		if p.get_available_bytes() > 0:
			e.buf += p.get_utf8_string(p.get_available_bytes())
		if str(e.buf).contains("\n") or Time.get_ticks_msec() - int(e.since) > 3000:
			_peers.erase(e)
			var j := JSON.new()
			if j.parse(str(e.buf).strip_edges()) == OK and j.data is Dictionary and j.data.get("magic") == MAGIC and j.data.get("token") == _token:
				p.put_data((MAGIC + " ok\n").to_utf8_buffer())
				var files: PackedStringArray = []
				for x in j.data.get("files", []):
					if FileAccess.file_exists(str(x)):
						files.append(str(x))
				show_window()
				_open(files)
			p.disconnect_from_host()

# ---------------- cửa sổ ----------------

func show_window() -> void:
	var w := get_window()
	if not w.visible:
		w.show()
	if w.mode == Window.MODE_MINIMIZED:
		w.mode = Window.MODE_MAXIMIZED if bool(Prefs.get_value("max", false, "window")) else Window.MODE_WINDOWED
	w.grab_focus()
	DisplayServer.window_move_to_foreground()

func save_window() -> void:
	var w := get_window()
	if not w.visible or w.mode == Window.MODE_MINIMIZED:
		return
	var maxed := w.mode == Window.MODE_MAXIMIZED
	Prefs.set_value("max", maxed, "window")
	if not maxed and w.mode == Window.MODE_WINDOWED:
		Prefs.set_value("rect", [w.position.x, w.position.y, w.size.x, w.size.y], "window")

## Khôi phục khi khung cũ còn thấy ≥ 120×80 px trên một màn hình (màn hình rút ra thì bỏ qua).
func _restore_window() -> void:
	var r: Variant = Prefs.get_value("rect", null, "window")
	var w := get_window()
	if r is Array and r.size() == 4:
		var rect := Rect2i(int(r[0]), int(r[1]), maxi(int(r[2]), 420), maxi(int(r[3]), 360))
		if Layout.visible_on_screen(rect, _screens()):
			w.size = rect.size
			w.position = rect.position
	if bool(Prefs.get_value("max", false, "window")):
		w.mode = Window.MODE_MAXIMIZED

func _screens() -> Array:
	var out: Array = []
	for i in DisplayServer.get_screen_count():
		out.append(DisplayServer.screen_get_usable_rect(i))
	return out


# ---------------- phóng to ----------------

func scale() -> float:
	return get_window().content_scale_factor

func set_scale(f: float, save := true) -> void:
	var s := Layout.clamp_scale(f)
	get_window().content_scale_factor = s
	if save:
		Prefs.set_value("ui_scale", s)
	scale_changed.emit(s)

func zoom(step: float) -> void:
	set_scale(scale() + step)

# ---------------- khay + đóng ----------------

func tray_supported() -> bool:
	return tray_id >= 0

func close_to_tray() -> bool:
	return tray_supported() and bool(Prefs.get_value("close_to_tray", false))

func _make_tray() -> void:
	if OS.has_feature("headless") or OS.get_environment("KAMI_E2E") != "":
		return
	if not DisplayServer.has_feature(DisplayServer.FEATURE_STATUS_INDICATOR):
		return
	var icon: Texture2D = load("res://assets/ui/brand/k-48.png")
	tray_id = DisplayServer.create_status_indicator(icon, "KamiAIO", func(button: int, _pos: Vector2i) -> void:
		if button == MOUSE_BUTTON_LEFT:
			show_window())
	_tray_menu()

var _menu_rid := RID()

func _tray_menu() -> void:
	if tray_id < 0 or not NativeMenu.has_feature(NativeMenu.FEATURE_POPUP_MENU):
		return
	if _menu_rid.is_valid():
		NativeMenu.clear(_menu_rid)
	else:
		_menu_rid = NativeMenu.create_menu()
	NativeMenu.add_item(_menu_rid, I18n.t("tray.open"), func(_t: Variant) -> void: show_window())
	NativeMenu.add_separator(_menu_rid)
	NativeMenu.add_item(_menu_rid, I18n.t("tray.quit"), func(_t: Variant) -> void: quit())
	DisplayServer.status_indicator_set_menu(tray_id, _menu_rid)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST and not secondary:
		save_window()
		if close_to_tray() and not _quitting:
			get_window().hide()
			if not bool(Prefs.get_value("tray_told", false)):
				Prefs.set_value("tray_told", true)
				DisplayServer.status_indicator_set_tooltip(tray_id, I18n.t("tray.stillRunning"))
			return
		quit()

func quit() -> void:
	_quitting = true
	save_window()
	if _server:
		_server.stop()
		var f := instance_file()
		if FileAccess.file_exists(f) and FileAccess.get_file_as_string(f).contains(_token):
			DirAccess.remove_absolute(f)
	if tray_id >= 0:
		DisplayServer.delete_status_indicator(tray_id)
		tray_id = -1
	Agent.stop()
	get_tree().quit()
