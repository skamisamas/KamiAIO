# Nhận phím số và Backspace cho màn PIN (gắn vào một Control ẩn trong màn).
extends Control

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func _unhandled_key_input(e: InputEvent) -> void:
	var k := e as InputEventKey
	if k == null or not k.pressed or k.echo:
		return
	var press: Callable = get_meta("press")
	if k.keycode >= KEY_0 and k.keycode <= KEY_9:
		press.call(str(k.keycode - KEY_0))
		get_viewport().set_input_as_handled()
	elif k.keycode >= KEY_KP_0 and k.keycode <= KEY_KP_9:
		press.call(str(k.keycode - KEY_KP_0))
		get_viewport().set_input_as_handled()
	elif k.keycode == KEY_BACKSPACE:
		press.call("del")
		get_viewport().set_input_as_handled()
