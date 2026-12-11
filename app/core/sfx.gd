# Sfx (autoload): âm thanh giao diện (assets/ui/sfx/*.mp3). Âm lượng lưu ở user://settings.cfg.
extends Node

const DIR := "res://assets/ui/sfx/"
const NAMES := ["button-pressed", "cancel", "clicked-in", "clicked-out", "confirm", "currency", "dialogue-blip", "dialogue-expression",
	"failure", "highlight", "lock", "menu-close", "menu-open", "pause", "purchase", "sell", "success", "unlock", "unpause", "warning"]

var _streams := {}
var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _volume := 0.6
var _last_highlight := 0

func _ready() -> void:
	for n in NAMES:
		var p: String = DIR + n + ".mp3"
		if ResourceLoader.exists(p):
			_streams[n] = load(p)
	for i in 6:
		var pl := AudioStreamPlayer.new()
		add_child(pl)
		_players.append(pl)
	_volume = float(Prefs.get_value("sfx_volume", 0.6))

func volume() -> float:
	return _volume

func set_volume(v: float) -> void:
	_volume = clampf(v, 0.0, 1.0)
	Prefs.set_value("sfx_volume", _volume)

func play(name: String) -> void:
	if _volume <= 0.001 or not _streams.has(name):
		return
	if name == "highlight":
		# rê chuột qua nhiều mục liền: không phát dồn
		var now := Time.get_ticks_msec()
		if now - _last_highlight < 70:
			return
		_last_highlight = now
	var pl := _players[_next]
	_next = (_next + 1) % _players.size()
	pl.stream = _streams[name]
	pl.volume_db = linear_to_db(_volume * (0.5 if name == "highlight" else 1.0))
	pl.play()
