# Prefs (autoload): tuỳ chọn nhỏ của app trên máy (user://settings.cfg) — âm lượng, nguồn thời gian, dữ liệu module.
extends Node

const FILE := "user://settings.cfg"
var file := FILE
var _cfg := ConfigFile.new()

func _init() -> void:
	# e2e / chạy thử: KAMI_PREFS_FILE = file riêng, không đụng cài đặt thật của máy
	var f := OS.get_environment("KAMI_PREFS_FILE")
	if f != "":
		file = f
	_cfg.load(file)

func get_value(key: String, def: Variant = null, section := "app") -> Variant:
	# ConfigFile báo lỗi khi thiếu khoá và def = null → tự kiểm trước
	return _cfg.get_value(section, key, def) if _cfg.has_section_key(section, key) else def

func set_value(key: String, value: Variant, section := "app") -> void:
	_cfg.set_value(section, key, value)
	_cfg.save(file)

func sections() -> PackedStringArray:
	return _cfg.get_sections()

func keys(section: String) -> PackedStringArray:
	return _cfg.get_section_keys(section) if _cfg.has_section(section) else PackedStringArray()

## Xuất một phần cài đặt (để chép sang máy khác): {section: {key: value}}.
func export_sections(names: Array) -> Dictionary:
	var out := {}
	for sec in names:
		if not _cfg.has_section(sec):
			continue
		var d := {}
		for k in _cfg.get_section_keys(sec):
			d[k] = _cfg.get_value(sec, k)
		out[sec] = d
	return out

## Nhập lại (chỉ section được phép; giá trị phải là kiểu đơn giản).
func import_sections(data: Dictionary, allowed: Array) -> int:
	var n := 0
	for sec in data:
		if not allowed.has(sec) or not (data[sec] is Dictionary):
			continue
		for k in data[sec]:
			var v: Variant = data[sec][k]
			if v is String or v is bool or v is int or v is float or v is Array:
				_cfg.set_value(sec, str(k), v)
				n += 1
	_cfg.save(file)
	return n
