# Session (autoload): trạng thái agent / đăng nhập / mạng; làm mới mỗi 5 giây và khi WS báo đổi mạng.
extends Node

signal changed(status: Dictionary)

var status := {}
var _timer: Timer

func ready_ok() -> bool:
	return not status.is_empty()

func refresh() -> Dictionary:
	var r := await Api.request("GET", "/api/status", null, 10.0)
	if not r.ok:
		return {}
	var prev := JSON.stringify(status)
	status = r.data
	if prev != JSON.stringify(status):
		changed.emit(status)
	return status

## Nạp ngôn ngữ từ agent (lang/ của app + module + thư mục người dùng) rồi đưa cho I18n.
func load_lang(lang: String) -> void:
	var en: Dictionary = await Api.get_json("/api/lang/en")
	var cur: Dictionary = en if lang == "en" else await Api.get_json("/api/lang/%s" % lang)
	I18n.set_dicts(lang, en, cur)

func start_polling() -> void:
	_timer = Timer.new()
	_timer.wait_time = 5.0
	_timer.autostart = true
	_timer.timeout.connect(func() -> void: refresh())
	add_child(_timer)
	Hub.online_changed.connect(func(_v: bool) -> void: refresh())

func data_dir() -> String:
	return str(status.get("dataDir", ""))

func user_name() -> String:
	var u: Variant = status.get("user")
	return str(u.get("username", "")) if u is Dictionary else ""

func app_config() -> Dictionary:
	var c: Variant = status.get("appConfig")
	return c if c is Dictionary else {}
