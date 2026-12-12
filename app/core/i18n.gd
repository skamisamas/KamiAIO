# I18n (autoload): t(key, params). Từ điển (đã làm phẳng) do runtime nạp từ agent rồi đưa vào bằng set_dicts.
extends Node

signal changed(code: String)

var current := {}
var english := {}
var code := "en"

func t(key: String, params: Dictionary = {}) -> String:
	var s: String = key
	if current.has(key) and str(current[key]) != "":
		s = str(current[key])
	elif english.has(key) and str(english[key]) != "":
		s = str(english[key])
	return format(s, params)

## Chữ tiếng Anh của khoá (bảng lệnh tìm được cả bằng tiếng Anh khi app đang dùng ngôn ngữ khác).
func english_of(key: String) -> String:
	return str(english.get(key, ""))

func has(key: String) -> bool:
	return current.has(key) or english.has(key)

static func format(s: String, params: Dictionary) -> String:
	if params.is_empty():
		return s
	var out := s
	for k in params:
		out = out.replace("{%s}" % k, str(params[k]))
	return out

## Đặt ngôn ngữ (en luôn có làm dự phòng). Gọi bởi Session.load_lang.
func set_dicts(lang: String, en: Dictionary, cur: Dictionary) -> void:
	english = en
	current = en if lang == "en" else cur
	code = lang
	TranslationServer.set_locale(lang)
	changed.emit(lang)
