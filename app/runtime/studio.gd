# Studio (autoload): KamiAIO + BandLab làm việc như một bộ.
#   - mở BandLab (dạng cửa sổ app nếu bật) qua agent
#   - xếp cửa sổ: app tự đặt mình (DisplayServer), BandLab đặt qua agent (CDP setWindowBounds); tính ở shared/layout.gd
#   - KamiAIO Dock trong trang BandLab: module đưa câu karaoke / file lên, Studio gửi xuống agent (Hub.send_dock)
#   - BandLab đổi giao diện (agent báo thiếu dịch vụ) → báo người dùng
extends Node

const Layout := preload("res://shared/layout.gd")

## rect thanh nổi (Rect2i() = ẩn) — feature studio vẽ thanh
signal bar_changed(rect: Rect2i)
signal layout_changed(kind: String)
signal broken_changed(list: Array)
signal dock_changed

var layout := Layout.FREE
var broken: Array = []
## kết quả compute lần cuối (e2e / chẩn đoán)
var last_result: Dictionary = {}
## dữ liệu Dock hiện tại: chủ (module), câu hiện tại / sau, file
var dock := {module = "", owner = "", line = "", next = "", files = []}
var _connected := false
var _dock_dirty := false

func _ready() -> void:
	layout = str(Prefs.get_value("layout", Layout.FREE))
	if not Layout.is_kind(layout):
		layout = Layout.FREE
	Hub.sources_changed.connect(_on_sources)
	Hub.bandlab_broken.connect(_on_broken)
	Hub.focus_requested.connect(focus_app)
	Hub.dock_sent.connect(_on_dock_sent)
	I18n.changed.connect(func(_c: String) -> void: _queue_dock())

# ---------------------------------------------------------------- tuỳ chọn
func app_mode() -> bool:
	return bool(Prefs.get_value("bandlab_app", true))

func dock_on() -> bool:
	return bool(Prefs.get_value("dock_on", true))

func auto_layout() -> bool:
	return bool(Prefs.get_value("layout_auto", true))

func set_option(key: String, on: bool) -> void:
	Prefs.set_value(key, on)
	if key == "dock_on":
		_queue_dock()

func connected() -> bool:
	return Hub.connector_names().has("bandlab")

# ---------------------------------------------------------------- BandLab
## Mở BandLab Studio (dạng cửa sổ app nếu bật). {ok, key}
func open_bandlab() -> Dictionary:
	var r := await Api.post("/api/bandlab/open", {app = app_mode()})
	return {ok = r.ok, key = r.key}

## Đăng nhập BandLab bằng Google / Apple: agent mở cửa sổ trình duyệt không bị điều khiển (Google chặn trình duyệt có
## CDP); người dùng đóng cửa sổ đó thì BandLab tự mở lại, đã đăng nhập. {ok, key}
func login_bandlab() -> Dictionary:
	var r := await Api.post("/api/bandlab/login", {app = app_mode()})
	return {ok = r.ok, key = r.key}

func _on_sources(_l: Array) -> void:
	var now := connected()
	if now and not _connected:
		_queue_dock()
		# BandLab vừa mở → tự xếp theo bố cục cuối
		if auto_layout() and layout != Layout.FREE:
			get_tree().create_timer(0.6).timeout.connect(func() -> void: apply(layout))
	_connected = now

func _on_broken(list: Array) -> void:
	if list == broken:
		return
	broken = list.duplicate()
	broken_changed.emit(broken)
	if not broken.is_empty():
		Ui.toast("studio.broken", "error")

# ---------------------------------------------------------------- bố cục
func screens() -> Array:
	var out: Array = []
	for i in DisplayServer.get_screen_count():
		var sc := DisplayServer.screen_get_scale(i)
		if OS.get_name() == "Windows":
			sc = DisplayServer.screen_get_dpi(i) / 96.0
		out.append({rect = DisplayServer.screen_get_usable_rect(i), scale = maxf(1.0, sc)})
	return out

## Áp bố cục. {ok, key, result, bandlab {ok, pending}, fallback}
func apply(kind: String) -> Dictionary:
	if not Layout.is_kind(kind):
		return {ok = false, key = "err.notFound"}
	var win := get_window()
	var r := Layout.compute(kind, screens(), win.current_screen, {frame = 7 if OS.get_name() == "Windows" else 0})
	if not r.ok:
		return {ok = false, key = "studio.layoutFailed"}
	layout = kind
	Prefs.set_value("layout", kind)
	if kind != Layout.FREE and kind != Layout.FLOAT:
		Prefs.set_value("layout_split", kind)
	last_result = r
	bar_changed.emit(r.bar)
	await _place_app(r)
	var bl := await _place_bandlab(r)
	layout_changed.emit(kind)
	if r.fallback != "":
		Ui.toast("studio.oneScreen", "info")
	return {ok = true, result = r, bandlab = bl, fallback = r.fallback}

## Từ thanh nổi quay về bố cục chia màn dùng lần cuối.
func restore_split() -> Dictionary:
	return await apply(str(Prefs.get_value("layout_split", Layout.BANDLAB_LEFT)))

func _place_app(r: Dictionary) -> void:
	var w := get_window()
	match str(r.app_mode):
		"minimized":
			w.mode = Window.MODE_MINIMIZED
		"maximized":
			w.mode = Window.MODE_WINDOWED
			w.current_screen = int(r.app_screen)
			w.mode = Window.MODE_MAXIMIZED
		"normal":
			if w.mode != Window.MODE_WINDOWED:
				w.mode = Window.MODE_WINDOWED
				await get_tree().process_frame
			var deco := DisplayServer.window_get_size_with_decorations() - DisplayServer.window_get_size()
			var off := DisplayServer.window_get_position() - DisplayServer.window_get_position_with_decorations()
			var c := Layout.client_rect(r.app, off, deco)
			w.size = c.size
			w.position = c.position
		_:
			if w.mode == Window.MODE_MINIMIZED:
				w.mode = Window.MODE_WINDOWED

func _place_bandlab(r: Dictionary) -> Dictionary:
	var st := str(r.bandlab_state)
	if st == "keep":
		return {ok = true}
	if not connected():
		return {ok = false, pending = true}
	# đặt cỡ trước (đưa sang đúng màn hình), rồi phóng to nếu cần
	var b: Rect2i = r.bandlab
	var res := await Api.post("/api/bandlab/layout", {left = b.position.x, top = b.position.y, width = b.size.x, height = b.size.y})
	if res.ok and st == "maximized":
		res = await Api.post("/api/bandlab/layout", {state = "maximized"})
	return {ok = res.ok, key = res.key}

## "Mở KamiAIO" (từ Dock / thanh nổi): đưa app lên trước.
func focus_app() -> void:
	var w := get_window()
	if w.mode == Window.MODE_MINIMIZED:
		w.mode = Window.MODE_WINDOWED
	w.grab_focus()
	DisplayServer.window_move_to_foreground()

# ---------------------------------------------------------------- Dock
## module đưa câu karaoke lên Dock / thanh nổi
func set_dock_line(module_id: String, owner_name: String, line: String, next := "") -> void:
	if dock.module == module_id and dock.line == line and dock.next == next:
		return
	dock.module = module_id
	dock.owner = owner_name
	dock.line = line
	dock.next = next
	_queue_dock()

## module đưa file (tương đối trong thư mục module) lên Dock: [{path, name}]
func set_dock_files(module_id: String, owner_name: String, files: Array) -> void:
	var list: Array = []
	for f in files.slice(0, 6):
		if f is Dictionary and str(f.get("path", "")) != "":
			list.append({module = module_id, path = str(f.path), name = str(f.get("name", str(f.path).get_file()))})
	dock.module = module_id
	dock.owner = owner_name
	dock.files = list
	_queue_dock()

func _queue_dock() -> void:
	dock_changed.emit()
	if _dock_dirty:
		return
	_dock_dirty = true
	_push_dock.call_deferred()

func _push_dock() -> void:
	_dock_dirty = false
	var labels := {}
	for k in ["title", "now", "next", "files", "send", "open", "empty", "sending", "sent", "failed", "tracks"]:
		labels[k] = I18n.t("dock." + k)
	Hub.send_dock({enabled = dock_on(), owner = dock.owner, line = dock.line, next = dock.next, files = dock.files, labels = labels})

func _on_dock_sent(r: Dictionary) -> void:
	if r.ok:
		Ui.toast("dock.sentToast", "ok", {name = r.name})
	else:
		Ui.toast(r.error if str(r.error).begins_with("err.") else "dock.failed", "error")
