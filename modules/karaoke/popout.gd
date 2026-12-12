# Cửa sổ riêng chỉ có màn karaoke: "pinned" luôn nằm trên mọi cửa sổ (kể cả trình duyệt BandLab),
# "window" là cửa sổ thường (màn hình thứ hai / chia sẻ khi stream), "stream" có nền xanh lá để OBS tách nền. Kéo mép đổi cỡ, nhớ cỡ.
# Tự chạy theo nguồn thời gian đang chọn, kể cả khi đã rời trang bài hát.
extends Window

const Display := preload("display.gd")
const Song := preload("song.gd")

## kind → cửa sổ đang mở
static var opened := {}

var sdk
var folder := ""
var kind := "pinned"
var display: Control
var song: Dictionary = {}

func setup(s, song_folder: String, data: Dictionary, k: String) -> Window:
	sdk = s
	folder = song_folder
	kind = k
	name = "karaoke_" + k
	title = str(data.title) if str(data.title) != "" else "Karaoke"
	always_on_top = k == "pinned"
	transient = false
	exclusive = false
	unresizable = false
	min_size = Vector2i(240, 120)
	var sz: Variant = sdk.storage.get_value("pop_size_" + k, [960, 300])
	size = Vector2i(int(sz[0]), int(sz[1])) if sz is Array and sz.size() == 2 else Vector2i(960, 300)
	initial_position = Window.WINDOW_INITIAL_POSITION_CENTER_MAIN_WINDOW_SCREEN
	theme = sdk.ui.cream
	display = Display.new()
	display.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(display)
	set_song(data)
	close_requested.connect(close)
	size_changed.connect(func() -> void: sdk.storage.set_value("pop_size_" + kind, [size.x, size.y]))
	return self

func set_song(data: Dictionary) -> void:
	song = data
	title = str(data.title) if str(data.title) != "" else "Karaoke"
	var v := str(data.media.get("video", ""))
	if kind == "stream":
		# màn stream: nền một màu (mặc định xanh lá) để OBS tách nền (Chroma Key), không video, không ảnh tối
		var d: Dictionary = data.duplicate(true)
		d.display.bg = "color"
		d.display.bg_color = str(data.display.get("stream_color", "#00b140"))
		title += " — Stream"
		display.set_song(d, "")
		return
	display.set_song(data, sdk.files.path_of(folder + "/" + v) if v != "" else "")

func close() -> void:
	if opened.get(kind) == self:
		opened.erase(kind)
	display.stop()
	queue_free()

func _process(_d: float) -> void:
	if song.is_empty():
		return
	var st: Variant = sdk.transport.current()
	var local: bool = sdk.transport.selected() == "local"
	var t := Song.lyric_clock(song, sdk.transport.estimate(st), local)
	display.update(t, st is Dictionary and bool(st.playing))

static func open(s, song_folder: String, data: Dictionary, k: String, script: GDScript) -> void:
	shut(k)
	var w: Window = script.new()
	w.setup(s, song_folder, data, k)
	(Engine.get_main_loop() as SceneTree).root.add_child(w)
	opened[k] = w

static func shut(k: String) -> void:
	var w: Variant = opened.get(k)
	if w is Window and is_instance_valid(w):
		w.close()
	opened.erase(k)

## Bài đang sửa đổi chữ / kiểu hiển thị → cập nhật các cửa sổ đang mở cùng bài.
static func refresh(song_folder: String, data: Dictionary) -> void:
	for k in opened:
		var w: Variant = opened[k]
		if w is Window and is_instance_valid(w) and w.folder == song_folder:
			w.set_song(data)

static func is_open(k: String) -> bool:
	return opened.get(k) is Window and is_instance_valid(opened.get(k))
