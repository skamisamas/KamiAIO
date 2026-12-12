# KamiSDK — thứ duy nhất module được dùng (cùng các lớp Control của Godot). Mỗi module một sdk riêng.
#   sdk.ui          bộ giao diện (Ui): button, panel, card, field, select, slider, modal, toast, pick_file…
#   sdk.t(k, p)     chữ theo ngôn ngữ đang chọn
#   sdk.files       file trong thư mục riêng của module (Documents/KamiAIO/<Tên module>/)
#   sdk.tools       ffmpeg (tách nhạc / video, đổi định dạng, cắt, chuẩn hoá, đo độ to, BPM + tông, video karaoke)
#   sdk.transport   nguồn thời gian: "local" (phát trong app) hoặc connector (BandLab)
#   sdk.connectors  gửi lệnh tới connector (BandLab), mở BandLab, project BandLab đang mở
#   sdk.share       gửi dữ liệu sang module khác (module đích nhận ở "@inbox")
#   sdk.nav         chuyển trang trong module
#   sdk.storage     lưu tuỳ chọn nhỏ của module
#   sdk.dock        đưa câu karaoke / file lên KamiAIO Dock trong BandLab (manifest phải có "dock")
extends RefCounted

const FileSpace := preload("res://shared/files.gd")
const Version := preload("res://shared/version.gd")

var app_version := Version.VERSION
var manifest: Dictionary
var id: String
var dir: String
var ui: Node
var files: FilesApi
var tools: ToolsApi
var transport: TransportApi
var connectors: ConnectorsApi
var nav: NavApi
var storage: StorageApi
var dock: DockApi
var share: ShareApi
var _subs: Array = []

func _init(m: Dictionary, module_dir: String) -> void:
	manifest = m
	id = str(m.id)
	dir = module_dir
	ui = Ui
	files = FilesApi.new(id)
	tools = ToolsApi.new(self)
	transport = TransportApi.new(self)
	connectors = ConnectorsApi.new(self)
	nav = NavApi.new(id)
	storage = StorageApi.new(id)
	dock = DockApi.new(self)
	share = ShareApi.new(self)

func t(key: String, params: Dictionary = {}) -> String:
	return I18n.t(key, params)

func status() -> Dictionary:
	return Session.status

## Gọi cb khi đổi ngôn ngữ; trả hàm huỷ.
func on_lang(cb: Callable) -> Callable:
	return _sub(I18n.changed, func(_c: String) -> void: cb.call())

func _sub(sig: Signal, cb: Callable) -> Callable:
	sig.connect(cb)
	_subs.append([sig, cb])
	return func() -> void:
		if sig.is_connected(cb):
			sig.disconnect(cb)

func dispose() -> void:
	for s in _subs:
		if (s[0] as Signal).is_connected(s[1]):
			(s[0] as Signal).disconnect(s[1])
	_subs.clear()

# ---------------------------------------------------------------- files
class FilesApi extends RefCounted:
	var _id: String
	func _init(module_id: String) -> void:
		_id = module_id
	func _fs():
		return FileSpace.new(Session.data_dir(), _id)
	## thư mục gốc (tuyệt đối)
	func root() -> String:
		return _fs().root
	## đường dẫn tuyệt đối của một file trong thư mục module ("" nếu không hợp lệ) — để nạp nhạc / video
	func path_of(rel: String) -> String:
		return _fs().resolve(rel)
	func exists(rel: String) -> bool:
		return _fs().exists(rel)
	func list(rel := "") -> Array:
		return _fs().list(rel)
	func read_text(rel: String) -> Variant:
		return _fs().read_text(rel)
	func write_text(rel: String, text: String) -> bool:
		return _fs().write_text(rel, text)
	func mkdir(rel: String) -> bool:
		return _fs().mkdir(rel)
	func remove(rel: String) -> bool:
		return _fs().remove(rel)
	func rename(from: String, to: String) -> bool:
		return _fs().rename(from, to)
	func unique(parent: String, name: String) -> String:
		return _fs().unique(parent, name)
	func open_folder(rel := "") -> void:
		var a: String = _fs().resolve(rel)
		if a != "":
			DirAccess.make_dir_recursive_absolute(a)
			OS.shell_open(a)
	## Chép file người dùng chọn (đường dẫn tuyệt đối) vào thư mục module, báo tiến độ 0..1.
	func import_file(src: String, dest_rel: String, on_progress: Callable = Callable()) -> bool:
		var dst: String = _fs().resolve(dest_rel)
		if dst == "":
			return false
		var fin := FileAccess.open(src, FileAccess.READ)
		if fin == null:
			return false
		DirAccess.make_dir_recursive_absolute(dst.get_base_dir())
		var fout := FileAccess.open(dst, FileAccess.WRITE)
		if fout == null:
			return false
		var total := maxi(1, fin.get_length())
		var done := 0
		var tree := Engine.get_main_loop() as SceneTree
		while not fin.eof_reached():
			var buf := fin.get_buffer(4 * 1024 * 1024)
			if buf.is_empty():
				break
			fout.store_buffer(buf)
			done += buf.size()
			if on_progress.is_valid():
				on_progress.call(float(done) / total)
			await tree.process_frame
		fout.close()
		return fout.get_error() == OK or done == total
	## Hỏi nơi lưu (hộp lưu file của Windows) rồi ghi chữ ra đó.
	func save_as(default_name: String, text: String, filters := PackedStringArray()) -> bool:
		var p: String = await Ui.save_file(default_name, filters)
		if p == "":
			return false
		var f := FileAccess.open(p, FileAccess.WRITE)
		if f == null:
			return false
		f.store_string(text)
		f.close()
		return true

# ---------------------------------------------------------------- tools
class ToolsApi extends RefCounted:
	var _sdk
	func _init(s) -> void:
		_sdk = s
	func has_ffmpeg() -> bool:
		return bool(Session.status.get("ffmpeg", false))
	## Tách WAV + MP3 (+ video.ogv cho nền karaoke nếu video = true). o: input, out_dir, base_name, video.
	## Trả {ok, result {wav, mp3, ogv?, duration}, error}.
	func extract_audio(o: Dictionary, on_progress: Callable = Callable()) -> Dictionary:
		var r := await Api.post("/api/tools/extract-audio", {module = _sdk.id, input = o.input, outDir = o.out_dir, baseName = o.base_name, video = o.get("video", false)})
		if not r.ok:
			return {ok = false, error = r.key}
		return await _wait(str(r.data.id), on_progress)
	## Việc âm thanh trên file trong thư mục module (đường dẫn tương đối). op:
	##   convert | trim | loudnorm | vocal-remove — o: input, output (đuôi .wav/.mp3/.flac/.ogg = định dạng ra), opts
	##     trim opts: {start, end} (giây) hoặc {silence: true}; loudnorm opts: {target (-14), truePeak (-1)}
	##   measure — o: input → result {lufs, lra, truePeak, advice: [khoá i18n], duration}
	##   analyze — o: input → result {bpm, bpmConfidence, key, keyConfidence, duration}
	##   karaoke-video — o: input (nhạc), output (.mp4), opts {lyrics {lines, offset_ms}, display, title, artist, background?}
	## Trả {ok, result, error}; result.output là đường dẫn tương đối.
	func audio(op: String, o: Dictionary, on_progress: Callable = Callable()) -> Dictionary:
		var r := await Api.post("/api/tools/audio", {module = _sdk.id, op = op, input = o.get("input", ""), output = o.get("output", ""), opts = o.get("opts", {})})
		if not r.ok:
			return {ok = false, error = r.key}
		return await _wait(str(r.data.id), on_progress)
	func measure(input: String, on_progress: Callable = Callable()) -> Dictionary:
		return await audio("measure", {input = input}, on_progress)
	func analyze(input: String, on_progress: Callable = Callable()) -> Dictionary:
		return await audio("analyze", {input = input}, on_progress)
	func _wait(job_id: String, on_progress: Callable) -> Dictionary:
		var tree := Engine.get_main_loop() as SceneTree
		var last := -1.0
		while true:
			await tree.create_timer(0.3).timeout
			var j := await Api.request("GET", "/api/jobs/" + job_id)
			if not j.ok:
				return {ok = false, error = j.key}
			var info: Dictionary = j.data
			var p := float(info.get("progress", 0.0))
			if on_progress.is_valid() and p != last:
				last = p
				on_progress.call(p)
			if info.state == "done":
				return {ok = true, result = info.get("result", {})}
			if info.state == "error":
				return {ok = false, error = str(info.get("message", "err.server"))}
		return {ok = false, error = "err.server"}

# ---------------------------------------------------------------- transport
class TransportApi extends RefCounted:
	var _sdk
	func _init(s) -> void:
		_sdk = s
	## cb(state | null) ngay và mỗi khi đổi; trả hàm huỷ. state: {source, playing, time_sec, bpm, sent_at}
	func subscribe(cb: Callable) -> Callable:
		cb.call(Hub.current())
		return _sdk._sub(Hub.transport, cb)
	func on_sources(cb: Callable) -> Callable:
		return _sdk._sub(Hub.sources_changed, cb)
	func sources() -> Array:
		return Hub.sources()
	func selected() -> String:
		return Hub.selected_source
	func select(src: String) -> void:
		Hub.select(src)
	func current() -> Variant:
		return Hub.current()
	## state của một nguồn cụ thể (vd "bandlab"), null nếu chưa có
	func state_of(src: String) -> Variant:
		return Hub.state_of(src)
	## giây playhead hiện tại của một nguồn (0 nếu chưa có)
	func playhead(src: String) -> float:
		var st: Variant = Hub.state_of(src)
		return Hub.estimate(st) if st != null else 0.0
	func publish_local(playing: bool, time_sec: float) -> void:
		Hub.publish_local(playing, time_sec)
	## giây ước lượng của state tại lúc này
	func estimate(state: Variant) -> float:
		return Hub.estimate(state)

# ---------------------------------------------------------------- connectors
class ConnectorsApi extends RefCounted:
	var _sdk
	func _init(s) -> void:
		_sdk = s
	func list() -> Array:
		return Hub.connector_names()
	## {ok, error}; error là khoá i18n (err.*) hoặc chữ lỗi của connector
	func send(target: String, command: String, args: Variant = null) -> Dictionary:
		return await Hub.command(target, command, args)
	## Mở connector (BandLab: mở trình duyệt với BandLab Studio). {ok, error}
	func open(target: String) -> Dictionary:
		if target != "bandlab":
			return {ok = false, error = "err.notFound"}
		var r := await Studio.open_bandlab()
		return {ok = r.ok, error = r.key}
	## project BandLab đang mở: {id, name} hoặc {} (chưa mở / chưa kết nối)
	func project() -> Dictionary:
		return Hub.project
	## cb(project) mỗi khi đổi project; trả hàm huỷ
	func on_project(cb: Callable) -> Callable:
		return _sdk._sub(Hub.project_changed, cb)

# ---------------------------------------------------------------- nav
class NavApi extends RefCounted:
	var _id: String
	func _init(module_id: String) -> void:
		_id = module_id
	func go(route: String, params: Dictionary = {}) -> void:
		Router.go("%s/%s" % [_id, route], params)
	func back() -> void:
		Router.back()
	func home() -> void:
		Router.go("home")

# ---------------------------------------------------------------- storage
class StorageApi extends RefCounted:
	var _section: String
	func _init(module_id: String) -> void:
		_section = "mod." + module_id
	func get_value(key: String, def: Variant = null) -> Variant:
		return Prefs.get_value(key, def, _section)
	func set_value(key: String, value: Variant) -> void:
		Prefs.set_value(key, value, _section)

# ---------------------------------------------------------------- dock
class DockApi extends RefCounted:
	var _sdk
	func _init(s) -> void:
		_sdk = s
	func _allowed(what: String) -> bool:
		var d: Variant = _sdk.manifest.get("dock")
		return d is Dictionary and bool(d.get(what, false))
	func _owner() -> String:
		return I18n.t(str(_sdk.manifest.get("name", _sdk.id)))
	## câu karaoke đang hát + câu sau (hiện trong Dock và thanh nổi)
	func set_line(text: String, next := "") -> void:
		if _allowed("lines"):
			Studio.set_dock_line(_sdk.id, _owner(), text, next)
	## file gửi nhanh vào BandLab từ Dock: [{path (tương đối trong thư mục module), name}], tối đa 6
	func set_files(files: Array) -> void:
		if _allowed("files"):
			Studio.set_dock_files(_sdk.id, _owner(), files)
	## Dock đang bật trong Cài đặt
	func enabled() -> bool:
		return Studio.dock_on()

# ---------------------------------------------------------------- share
class ShareApi extends RefCounted:
	var _sdk
	func _init(s) -> void:
		_sdk = s
	## module đích đang chạy và nhận dữ liệu (có "@inbox")
	func can_send(target: String) -> bool:
		return Modules.has_inbox(target)
	## Gửi dữ liệu (Dictionary) sang module khác; module đích nhận ở "@inbox"(from, kind, data). {ok, error}
	func send(target: String, kind: String, data: Dictionary) -> Dictionary:
		return await Modules.deliver(target, _sdk.id, kind, data)
