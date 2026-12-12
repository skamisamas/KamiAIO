# Máy đếm nhịp: tự chạy (Start) hoặc theo nguồn thời gian (BandLab / phát trong app). Phát tiếng gõ + báo nhịp.
# Phím T trên trang = gõ tap tempo (tín hiệu tapped).
extends Node

const Beat := preload("beat.gd")

signal beat(in_bar: int)
signal tapped
signal state_changed(text_key: String, params: Dictionary)

var sdk
var bpm := 120.0
var beats_per_bar := 4
var follow := true
var use_source_bpm := true
var sound := true
var running := false
var _start_us := 0
var _last := -2147483648
var _hi := AudioStreamPlayer.new()
var _lo := AudioStreamPlayer.new()
var _last_state := ""

func setup(s) -> Node:
	sdk = s
	name = "metronome"
	for pair in [[_hi, 1760.0], [_lo, 1175.0]]:
		var w := AudioStreamWAV.new()
		w.format = AudioStreamWAV.FORMAT_16_BITS
		w.mix_rate = 44100
		w.stereo = false
		w.data = Beat.click_pcm(pair[1])
		(pair[0] as AudioStreamPlayer).stream = w
		add_child(pair[0])
	return self

func start() -> void:
	running = true
	_start_us = Time.get_ticks_usec()
	_last = -2147483648

func stop() -> void:
	running = false

## bpm đang dùng (theo nguồn nếu bật và nguồn có báo tempo)
func current_bpm() -> float:
	if follow and use_source_bpm:
		var st: Variant = sdk.transport.current()
		if st is Dictionary and st.get("bpm") != null and float(st.bpm) > 0.0:
			return float(st.bpm)
	return bpm

func _process(_d: float) -> void:
	var t := 0.0
	var on := false
	var st: Variant = sdk.transport.current() if follow else null
	var b := current_bpm()
	if st is Dictionary and bool(st.get("playing", false)):
		t = sdk.transport.estimate(st)
		on = true
		_status("tempoKey.metro.following", {src = str(st.get("source", "")), bpm = "%.1f" % b})
	elif running:
		t = (Time.get_ticks_usec() - _start_us) / 1000000.0
		on = true
		_status("tempoKey.metro.running", {bpm = "%.1f" % b})
	else:
		_status("tempoKey.metro.waiting" if follow else "tempoKey.metro.stopped", {})
	if not on:
		_last = -2147483648
		return
	var i := Beat.beat_index(t, b)
	if i != _last:
		_last = i
		var k := Beat.beat_in_bar(i, beats_per_bar)
		if sound:
			(_hi if k == 0 else _lo).play()
		beat.emit(k)

func _status(key: String, p: Dictionary) -> void:
	var s := key + JSON.stringify(p)
	if s != _last_state:
		_last_state = s
		state_changed.emit(key, p)

func _unhandled_key_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and (e as InputEventKey).keycode == KEY_T and not (e as InputEventKey).ctrl_pressed and not (e as InputEventKey).alt_pressed:
		var f := get_viewport().gui_get_focus_owner()
		if f is LineEdit or f is TextEdit:
			return
		tapped.emit()
		get_viewport().set_input_as_handled()
