# Màn karaoke: lời chạy màu theo từng chữ + video nền (.ogv) chạy khớp thời gian.
# Dùng: var d := Display.new(); d.set_song(song, video_abs_path); mỗi khung hình d.update(giây_theo_lời, đang_phát)
extends Control

const L := preload("lyrics.gd")

var song: Dictionary = {}
var lines: Array = []
var _bg := ColorRect.new()
var _video := VideoStreamPlayer.new()
var _shade := TextureRect.new()
var _title := VBoxContainer.new()
var _title_main := Label.new()
var _title_sub := Label.new()
var _layer := Control.new()
var _video_path := ""
var _has_video := false
var _key := ""
var _views: Array = []
var _last_seek := 0.0

func _init() -> void:
	clip_contents = true
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	custom_minimum_size = Vector2(240, 140)
	for c: Control in [_bg, _video, _shade, _title, _layer]:
		c.set_anchors_preset(Control.PRESET_FULL_RECT)
		c.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(c)
	_video.expand = true
	_video.volume_db = -80.0
	_video.loop = false
	var g := Gradient.new()
	g.set_color(0, Color(0, 0, 0, 0))
	g.set_color(1, Color(0, 0, 0, 0.7))
	g.set_offset(0, 0.45)
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.fill_from = Vector2(0, 0)
	gt.fill_to = Vector2(0, 1)
	gt.width = 4
	gt.height = 64
	_shade.texture = gt
	_shade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_shade.stretch_mode = TextureRect.STRETCH_SCALE
	_title.alignment = BoxContainer.ALIGNMENT_CENTER
	for l: Label in [_title_main, _title_sub]:
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		_title.add_child(l)
	resized.connect(func() -> void: _key = "")

func set_song(s: Dictionary, video_abs: String) -> void:
	song = s
	lines = s.lyrics.lines.filter(func(l): return L.timed(l.t))
	_key = ""
	_has_video = video_abs != "" and FileAccess.file_exists(video_abs)
	if _has_video and video_abs != _video_path:
		_video_path = video_abs
		var vs := VideoStreamTheora.new()
		vs.file = video_abs
		_video.stream = vs
	elif not _has_video and _video_path != "":
		_video.stop()
		_video.stream = null
		_video_path = ""

func _font() -> Font:
	return get_theme_default_font()

func _settings(size_px: int, color: Color, outline: Color) -> LabelSettings:
	var s := LabelSettings.new()
	s.font = _font()
	s.font_size = size_px
	s.font_color = color
	s.outline_size = maxi(2, size_px / 9)
	s.outline_color = outline
	return s

func stop() -> void:
	_video.stop()

## t = giây theo lời bài hát (đã trừ độ lệch)
func update(t: float, playing: bool) -> void:
	if song.is_empty():
		return
	var d: Dictionary = song.display
	var fs := int(d.get("font_size", 44))
	_bg.color = Color(str(d.bg_color))
	var use_video: bool = d.bg == "video" and _has_video
	_video.visible = use_video
	_shade.visible = use_video
	if use_video:
		_sync_video(t, playing)
		_fit_video()
	elif _video.is_playing():
		_video.stop()
	var cur := L.find_line(lines, t)
	var count := clampi(int(d.get("lines", 2)), 1, 4)
	var first_start: float = lines[0].t if lines.size() else INF
	var show_title: bool = d.show_title and cur < 0 and str(song.title) != "" and t < first_start - 2.5
	_title.visible = show_title
	_layer.visible = not show_title
	if show_title:
		_title_main.text = song.title
		_title_sub.text = song.artist
		_title_main.label_settings = _settings(int(fs * 1.2), Color(str(d.highlight)), Color(str(d.outline)))
		_title_sub.label_settings = _settings(int(fs * 0.6), Color(str(d.color)), Color(str(d.outline)))
		return
	var key := "%d|%d|%d|%s|%s" % [cur, count, lines.size(), size, JSON.stringify(d)]
	if key != _key:
		_key = key
		_build(maxi(0, cur), cur, count, fs, d)
	for v in _views:
		for w in v.words:
			var f: float = 1.0 if v.idx < cur else (0.0 if v.idx > cur else (0.0 if t <= w.t else (1.0 if t >= w.end else (t - w.t) / maxf(0.001, w.end - w.t))))
			(w.clip as Control).size.x = w.width * f

func _build(first: int, cur: int, count: int, fs: int, d: Dictionary) -> void:
	for c in _layer.get_children():
		c.queue_free()
	_views = []
	var pad := Vector2(size.x * 0.05, size.y * 0.06)
	var maxw := maxf(40.0, size.x - pad.x * 2)
	var font := _font()
	var blocks: Array = []
	for i in range(first, mini(lines.size(), first + count)):
		var line: Dictionary = lines[i]
		var lfs := fs if i == cur else int(fs * 0.78)
		var end_t := L.line_end(lines, i)
		var words: Array = line.words if line.get("words") is Array and line.words.size() else L.auto_words(line.text, line.t, end_t)
		var base := _settings(lfs, Color(str(d.color)), Color(str(d.outline)))
		var hl := _settings(lfs, Color(str(d.highlight)), Color(str(d.outline)))
		var row_h := font.get_height(lfs) * 1.15
		var rows: Array = [[]]
		var widths: Array = [0.0]
		var view := {idx = i, words = []}
		for wi in words.size():
			var w: Dictionary = words[wi]
			var ww := font.get_string_size(str(w.text), HORIZONTAL_ALIGNMENT_LEFT, -1, lfs).x
			var trimmed := font.get_string_size(str(w.text).rstrip(" "), HORIZONTAL_ALIGNMENT_LEFT, -1, lfs).x
			if widths[-1] > 0 and widths[-1] + trimmed > maxw:
				rows.append([])
				widths.append(0.0)
			var node := Control.new()
			node.mouse_filter = Control.MOUSE_FILTER_IGNORE
			node.modulate.a = 1.0 if i == cur else 0.85
			var bl := Label.new()
			bl.text = w.text
			bl.label_settings = base
			node.add_child(bl)
			var clip := Control.new()
			clip.clip_contents = true
			clip.size = Vector2(0, row_h + 8)
			clip.position.y = -4
			var hll := Label.new()
			hll.text = w.text
			hll.label_settings = hl
			hll.position.y = 4
			clip.add_child(hll)
			node.add_child(clip)
			rows[-1].append([node, widths[-1]])
			widths[-1] += ww
			view.words.append({t = float(w.t), end = float(words[wi + 1].t) if wi + 1 < words.size() else end_t, clip = clip, width = ww})
		_views.append(view)
		blocks.append({rows = rows, widths = widths, row_h = row_h, fs = lfs})
	# xếp từ dưới lên
	var total := 0.0
	for b in blocks:
		total += b.row_h * b.rows.size()
	total += fs * 0.25 * maxi(0, blocks.size() - 1)
	var y := size.y - pad.y - total
	for b in blocks:
		for r in b.rows.size():
			var x0: float = pad.x + ((maxw - b.widths[r]) / 2.0 if d.align == "center" else 0.0)
			for item in b.rows[r]:
				var node: Control = item[0]
				node.position = Vector2(x0 + item[1], y)
				_layer.add_child(node)
			y += b.row_h
		y += fs * 0.25

func _sync_video(t: float, playing: bool) -> void:
	if _video.stream == null:
		return
	var target := maxf(0.0, t)
	var now := Time.get_ticks_msec() / 1000.0
	if not _video.is_playing():
		_video.play()
		_video.stream_position = target
		_last_seek = now
	var diff := target - _video.stream_position
	if playing and t >= 0:
		_video.paused = false
		if absf(diff) > 0.35 and now - _last_seek > 0.5:
			_video.stream_position = target
			_last_seek = now
	else:
		_video.paused = true
		if absf(diff) > 0.1 and now - _last_seek > 0.25:
			_video.stream_position = target
			_last_seek = now

## Video giữ tỉ lệ, nằm giữa (như object-fit: contain).
func _fit_video() -> void:
	var tex := _video.get_video_texture()
	if tex == null or tex.get_width() == 0:
		return
	var ts := Vector2(tex.get_size())
	var k := minf(size.x / ts.x, size.y / ts.y)
	var vs := ts * k
	_video.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_video.position = (size - vs) / 2.0
	_video.size = vs
