# Nút gắn vào cây khi app chạy: phím tắt bố cục (Ctrl+Alt+1..5, Ctrl+Alt+0 = tự do) và thanh nổi.
extends Node

const Layout := preload("res://shared/layout.gd")
const Bar := preload("res://features/studio/bar.gd")

var bar: Window = null

func _ready() -> void:
	name = "StudioKeys"
	Studio.bar_changed.connect(_on_bar)

func _shortcut_input(e: InputEvent) -> void:
	if not (e is InputEventKey) or not e.pressed or e.echo:
		return
	var k := e as InputEventKey
	if not (k.ctrl_pressed and k.alt_pressed) or k.shift_pressed:
		return
	var n := -1
	if k.keycode >= KEY_0 and k.keycode <= KEY_9:
		n = k.keycode - KEY_0
	elif k.keycode >= KEY_KP_0 and k.keycode <= KEY_KP_9:
		n = k.keycode - KEY_KP_0
	if n < 0 or n > Layout.KINDS.size():
		return
	get_viewport().set_input_as_handled()
	Studio.apply(Layout.FREE if n == 0 else Layout.KINDS[n - 1])

func _on_bar(r: Rect2i) -> void:
	if r.size == Vector2i.ZERO:
		if bar:
			bar.queue_free()
			bar = null
		return
	if bar == null:
		bar = Bar.new()
		get_tree().root.add_child(bar)
	bar.size = r.size
	bar.position = r.position
	bar.show()
