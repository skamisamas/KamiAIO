# Thanh phát: chọn nguồn thời gian (phát trong app = local / BandLab), nút phát, tua, âm lượng.
# Nguồn local phát file nhạc của bài trong app và báo thời gian cho các màn khác (cửa sổ ghim).
extends PanelContainer

const L := preload("lyrics.gd")

var sdk
var audio := AudioStreamPlayer.new()
var has_media := false
var state: Variant = null
var _play_btn: Button
var _play_tex: Texture2D
var _pause_tex: Texture2D
var _time := Label.new()
var _seek := HSlider.new()
var _vol := HSlider.new()
var _vol_icon: Control
var _src_box := HBoxContainer.new()
var _note: Label
var _offs: Array = []
var _pub := 0.0

func setup(s) -> PanelContainer:
	sdk = s
	theme_type_variation = "Hotbar"
	theme = sdk.ui.cream
	add_child(audio)
	audio.finished.connect(func() -> void:
		_paused_at = 0.0
		_publish())
	_play_btn = sdk.ui.button({icon = "play", variant = "wood", title = "karaoke.player.play", name = "karaoke_play", on_click = toggle})
	_play_tex = _play_btn.icon
	_pause_tex = sdk.ui.button({icon = "pause"}).icon
	_time.text = "00:00.00"
	_time.custom_minimum_size.x = 96
	_seek.max_value = 1000
	_seek.step = 1
	_seek.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_seek.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_seek.custom_minimum_size = Vector2(120, 24)
	_seek.tooltip_text = sdk.t("karaoke.player.seek")
	_seek.drag_started.connect(func() -> void: _seeking_on(true))
	_seek.drag_ended.connect(func(_c: bool) -> void:
		_seeking_on(false)
		_apply_seek())
	_vol.max_value = 100
	_vol.value = float(sdk.storage.get_value("volume", 0.9)) * 100.0
	_vol.custom_minimum_size = Vector2(90, 24)
	_vol.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_vol.tooltip_text = sdk.t("karaoke.player.volume")
	_vol.value_changed.connect(func(v: float) -> void:
		audio.volume_db = linear_to_db(maxf(0.0001, v / 100.0))
		sdk.storage.set_value("volume", v / 100.0))
	audio.volume_db = linear_to_db(maxf(0.0001, _vol.value / 100.0))
	_vol_icon = sdk.ui.icon("volume")
	_note = sdk.ui.raw("", "Small")
	# cửa sổ hẹp (bố cục KamiAIO 1/3 màn hình): âm lượng + nguồn xuống dòng dưới
	var main_row: HBoxContainer = sdk.ui.row([_play_btn, _time, _seek], 12)
	main_row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_note.custom_minimum_size.x = 160
	var extra: Container = sdk.ui.flow([sdk.ui.row([_vol_icon, _vol], 12), _src_box, _note], 12)
	var box := BoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	box.add_child(main_row)
	box.add_child(extra)
	add_child(box)
	var fit := func() -> void:
		if is_inside_tree():
			box.vertical = get_viewport_rect().size.x < 1000
	tree_entered.connect(func() -> void:
		get_viewport().size_changed.connect(fit)
		fit.call())
	_offs.append(sdk.transport.subscribe(func(st: Variant) -> void: state = st))
	_offs.append(sdk.transport.on_sources(func(_l: Array) -> void: _draw_sources()))
	_draw_sources()
	tree_exiting.connect(destroy)
	return self

var _dragging := false
func _seeking_on(v: bool) -> void:
	_dragging = v

func _apply_seek() -> void:
	if is_local() and has_media:
		seek(_seek.value / 1000.0 * audio.stream.get_length())

func is_local() -> bool:
	return sdk.transport.selected() == "local"

func _draw_sources() -> void:
	for c in _src_box.get_children():
		c.queue_free()
	var list: Array = sdk.transport.sources()
	if not list.has(sdk.transport.selected()):
		sdk.transport.select("local")
	var options: Array = []
	for s in list:
		options.append({value = s, label = sdk.t("karaoke.player.local") if s == "local" else ("BandLab" if s == "bandlab" else s), raw = true})
	var sel: Control = sdk.ui.select({value = sdk.transport.selected(), options = options, on_change = func(v: String) -> void:
		if v != "local" and audio.playing:
			audio.stop()
			_publish()
		sdk.transport.select(v)
		_update_controls()})
	sel.custom_minimum_size.x = 180
	sel.size_flags_horizontal = Control.SIZE_SHRINK_END
	sel.get_meta("option").name = "karaoke_source"
	_src_box.add_child(sel)
	_note.text = "" if list.size() > 1 else sdk.t("karaoke.player.noPlugin")
	_update_controls()

func _update_controls() -> void:
	var local := is_local()
	_play_btn.disabled = local and not has_media
	_play_btn.tooltip_text = sdk.t("karaoke.player.play" if local else "karaoke.player.playRemote")
	_seek.editable = local and has_media
	_vol.visible = local
	_vol_icon.visible = local

func set_media(path: String) -> void:
	var was := audio.playing
	audio.stop()
	audio.stream = null
	has_media = false
	if path != "":
		var Song := preload("song.gd")
		var st: AudioStream = Song.load_audio(path)
		if st:
			audio.stream = st
			has_media = true
		elif was:
			sdk.ui.toast("karaoke.err.play", "error")
	_update_controls()
	_publish()

## Giây theo nguồn đang chọn (chưa trừ độ lệch).
func time() -> float:
	if is_local():
		if not has_media:
			return 0.0
		if audio.playing:
			return audio.get_playback_position() + AudioServer.get_time_since_last_mix() - AudioServer.get_output_latency()
		return _paused_at
	return sdk.transport.estimate(state)

var _paused_at := 0.0

func playing() -> bool:
	return audio.playing if is_local() else (state is Dictionary and bool(state.playing))

func seek(t: float) -> void:
	if not (is_local() and has_media):
		return
	var tt := clampf(t, 0.0, audio.stream.get_length())
	_paused_at = tt
	if audio.playing:
		audio.seek(tt)
	_publish()

func toggle() -> void:
	if not is_local():
		var src: String = sdk.transport.selected()
		var r: Dictionary = await sdk.connectors.send(src, "pause" if playing() else "play")
		if not r.ok:
			sdk.ui.toast("karaoke.player.controlInSource", "info")
		return
	if not has_media:
		return
	if audio.playing:
		_paused_at = time()
		audio.stop()
	else:
		audio.play(_paused_at)
	_publish()

func _publish() -> void:
	if is_local():
		sdk.transport.publish_local(audio.playing, time())

func _process(delta: float) -> void:
	var t := time()
	_time.text = L.format_time(maxf(0.0, t))
	if is_local() and has_media and not _dragging:
		var dur := audio.stream.get_length()
		if dur > 0:
			_seek.set_value_no_signal(roundf(t / dur * 1000.0))
	var p := playing()
	var want := _pause_tex if p else _play_tex
	if _play_btn.icon != want:
		_play_btn.icon = want
	_pub += delta
	if _pub > 0.5 and audio.playing:
		_pub = 0.0
		_publish()

func destroy() -> void:
	for off in _offs:
		off.call()
	_offs.clear()
	if audio.playing and is_local():
		audio.stop()
		sdk.transport.publish_local(false, 0.0)
