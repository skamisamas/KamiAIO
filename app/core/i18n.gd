# I18n (autoload): t(key, params). Từ điển lấy từ agent (lang/ của app + module + người dùng, đã làm phẳng).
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

func has(key: String) -> bool:
	return current.has(key) or english.has(key)

static func format(s: String, params: Dictionary) -> String:
	if params.is_empty():
		return s
	var out := s
	for k in params:
		out = out.replace("{%s}" % k, str(params[k]))
	return out

## Nạp ngôn ngữ từ agent (en luôn nạp làm dự phòng).
func load_lang(lang: String) -> void:
	var en: Dictionary = await Api.get_json("/api/lang/en")
	english = en
	if lang == "en":
		current = english
	else:
		current = await Api.get_json("/api/lang/%s" % lang)
	code = lang
	TranslationServer.set_locale(lang)
	changed.emit(lang)
