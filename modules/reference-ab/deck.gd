# Hai trình phát chạy cùng lúc, bên không nghe bị tắt tiếng → chuyển A/B tức thì, cùng vị trí.
# Phím: A / B chọn bài, S hoặc Tab đổi, Space phát / dừng.
extends Node

signal changed

var a := AudioStreamPlayer.new()
var b := AudioStreamPlayer.new()
var active := "a"
var gain_a := 0.0
var gain_b := 0.0
var playing := false
var _pos := 0.0

func _init() -> void:
	name = "ab_deck"
	add_child(a)
	add_child(b)

func set_stream(which: String, s: AudioStream) -> void:
	var p := a if which == "a" else b
	p.stream = s
	if playing:
		p.play(_pos)
	_apply()

func length() -> float:
	var l := 0.0
	for p in [a, b]:
		if p.stream:
			l = maxf(l, p.stream.get_length())
	return l

func position() -> float:
	if playing:
		for p in [a, b]:
			if p.playing:
				return p.get_playback_position()
	return _pos

func play() -> void:
	if a.stream == null and b.stream == null:
		return
	if _pos >= length() - 0.05:
		_pos = 0.0
	playing = true
	for p in [a, b]:
		if p.stream and _pos < p.stream.get_length():
			p.play(_pos)
	_apply()
	changed.emit()

func pause() -> void:
	_pos = position()
	playing = false
	a.stop()
	b.stop()
	changed.emit()

func toggle() -> void:
	if playing:
		pause()
	else:
		play()

func seek(sec: float) -> void:
	_pos = clampf(sec, 0.0, length())
	if playing:
		for p in [a, b]:
			if p.stream and _pos < p.stream.get_length():
				p.play(_pos)
			else:
				p.stop()

func select(which: String) -> void:
	active = which
	_apply()
	changed.emit()

func swap() -> void:
	select("b" if active == "a" else "a")

func set_gains(ga: float, gb: float) -> void:
	gain_a = ga
	gain_b = gb
	_apply()

func _apply() -> void:
	a.volume_db = gain_a if active == "a" else -80.0
	b.volume_db = gain_b if active == "b" else -80.0

func _process(_d: float) -> void:
	if playing and not a.playing and not b.playing:
		_pos = 0.0
		playing = false
		changed.emit()

func _unhandled_key_input(e: InputEvent) -> void:
	var k := e as InputEventKey
	if k == null or not k.pressed or k.echo or k.ctrl_pressed or k.alt_pressed:
		return
	var f := get_viewport().gui_get_focus_owner()
	if f is LineEdit or f is TextEdit:
		return
	match k.keycode:
		KEY_A:
			select("a")
		KEY_B:
			select("b")
		KEY_S, KEY_TAB:
			swap()
		KEY_SPACE:
			toggle()
		_:
			return
	get_viewport().set_input_as_handled()
