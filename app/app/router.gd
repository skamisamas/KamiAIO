# Router (autoload): bảng trang "route" → hàm vẽ func(page: Control, params: Dictionary) -> Callable dọn dẹp (hoặc null).
extends Node

signal changed(route: String, params: Dictionary)

var routes := {}
var route := "home"
var params := {}
var _history: Array = []

func register(name: String, render: Callable) -> void:
	routes[name] = render

func unregister_prefix(prefix: String) -> void:
	for k in routes.keys():
		if String(k).begins_with(prefix):
			routes.erase(k)

func go(r: String, p: Dictionary = {}) -> void:
	_history.append([route, params])
	if _history.size() > 50:
		_history.pop_front()
	route = r
	params = p
	changed.emit(route, params)

func back() -> void:
	if _history.is_empty():
		go("home")
		return
	var h: Array = _history.pop_back()
	route = h[0]
	params = h[1]
	changed.emit(route, params)

func restart() -> void:
	changed.emit(route, params)
