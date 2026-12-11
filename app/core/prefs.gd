# Prefs (autoload): tuỳ chọn nhỏ của app trên máy (user://settings.cfg) — âm lượng, nguồn thời gian, dữ liệu module.
extends Node

const FILE := "user://settings.cfg"
var _cfg := ConfigFile.new()

func _init() -> void:
	_cfg.load(FILE)

func get_value(key: String, def: Variant = null, section := "app") -> Variant:
	return _cfg.get_value(section, key, def)

func set_value(key: String, value: Variant, section := "app") -> void:
	_cfg.set_value(section, key, value)
	_cfg.save(FILE)
