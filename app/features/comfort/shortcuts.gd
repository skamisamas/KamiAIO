# Phím tắt toàn app (gắn vào cây khi app chạy). Việc cụ thể do main.gd đưa vào qua `actions` (feature không gọi nhau).
# actions: palette, menu(n), settings, lock, help — mỗi cái là Callable; `in_app` cho biết đang ở khung app chưa.
extends Node

## Danh sách hiển thị (F1 / Cài đặt). keys là chữ thô, label là khoá i18n.
const LIST := [
	{keys = "Ctrl+K", label = "keys.palette"},
	{keys = "Ctrl+1 … 9", label = "keys.menu"},
	{keys = "Ctrl+,", label = "keys.settings"},
	{keys = "Ctrl+L", label = "keys.lock"},
	{keys = "Ctrl+=  /  Ctrl+-", label = "keys.zoom"},
	{keys = "Ctrl+0", label = "keys.zoomReset"},
	{keys = "Ctrl+Alt+1 … 5", label = "keys.layout"},
	{keys = "Ctrl+Alt+0", label = "keys.layoutFree"},
	{keys = "Ctrl+Z  /  Ctrl+Y", label = "keys.undo"},
	{keys = "F1", label = "keys.help"},
]

var actions := {}
var in_app := func() -> bool: return false

func _ready() -> void:
	name = "Shortcuts"

func _shortcut_input(e: InputEvent) -> void:
	if not (e is InputEventKey) or not e.pressed or e.echo:
		return
	var k := e as InputEventKey
	var ctrl := k.ctrl_pressed or k.meta_pressed
	if k.alt_pressed:
		return # Ctrl+Alt+… là phím bố cục (features/studio/keys.gd)
	var handled := true
	if ctrl and (k.keycode == KEY_EQUAL or k.keycode == KEY_PLUS or k.keycode == KEY_KP_ADD):
		Desk.zoom(0.1)
		Ui.toast("keys.zoomNow", "info", {pct = roundi(Desk.scale() * 100)})
	elif ctrl and (k.keycode == KEY_MINUS or k.keycode == KEY_KP_SUBTRACT):
		Desk.zoom(-0.1)
		Ui.toast("keys.zoomNow", "info", {pct = roundi(Desk.scale() * 100)})
	elif ctrl and (k.keycode == KEY_0 or k.keycode == KEY_KP_0):
		Desk.set_scale(1.0)
		Ui.toast("keys.zoomNow", "info", {pct = 100})
	elif not in_app.call():
		handled = false
	elif ctrl and k.keycode == KEY_K:
		_run("palette")
	elif ctrl and k.keycode >= KEY_1 and k.keycode <= KEY_9:
		_run("menu", k.keycode - KEY_1)
	elif ctrl and k.keycode == KEY_COMMA:
		_run("settings")
	elif ctrl and k.keycode == KEY_L:
		_run("lock")
	elif not ctrl and k.keycode == KEY_F1:
		_run("help")
	else:
		handled = false
	if handled:
		get_viewport().set_input_as_handled()

func _run(what: String, arg: Variant = null) -> void:
	var cb: Callable = actions.get(what, Callable())
	if not cb.is_valid():
		return
	if arg == null:
		cb.call()
	else:
		cb.call(arg)

## Hộp "Phím tắt".
static func show_help() -> void:
	var rows: Array = []
	for s in LIST:
		var keys := Ui.raw(str(s.keys), "Badge")
		keys.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		keys.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		var cell := HBoxContainer.new()
		cell.custom_minimum_size.x = 150
		cell.add_child(keys)
		rows.append(Ui.row([cell, Ui.grow(Ui.wrapl(Ui.text(str(s.label), {}, "")))], 12))
	Ui.modal({title = "keys.title", body = rows, actions = [{label = "common.close", variant = "white"}]})
