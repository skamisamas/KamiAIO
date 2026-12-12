# Hub (autoload): WebSocket tới agent + trung tâm "nguồn thời gian" (phát trong app = local, BandLab = connector).
# Thời gian nhận được đánh dấu bằng đồng hồ của app (giây) để nội suy mượt.
extends Node

const LOCAL := "local"

signal transport(state: Variant)
signal sources_changed(list: Array)
signal job(info: Dictionary)
signal online_changed(online: bool)
## dịch vụ BandLab không thấy (BandLab đổi giao diện); [] = ổn
signal bandlab_broken(list: Array)
## người dùng bấm "Mở KamiAIO" trong Dock
signal focus_requested
## kết quả Send từ Dock {ok, error, name}
signal dock_sent(r: Dictionary)
## project BandLab đang mở đổi ({id, name} hoặc {} khi không có)
signal project_changed(p: Dictionary)

class Waiter extends RefCounted:
	signal done(result: Dictionary)
	var timer: SceneTreeTimer

var _ws := WebSocketPeer.new()
var _open := false
var _connecting := false
var _retry := 0.0
var _states := {}
var _connectors: Array = []
var _pending := {}
var _seq := 0
var selected_source := LOCAL
var _dock: Variant = null
## project BandLab đang mở: {id, name} hoặc {}
var project: Dictionary = {}

func _ready() -> void:
	selected_source = str(Prefs.get_value("transport_source", LOCAL))
	_ws.inbound_buffer_size = 4 * 1024 * 1024
	set_process(false)

static func now() -> float:
	return Time.get_ticks_usec() / 1000000.0

func connect_agent() -> void:
	if Agent.url == "":
		return
	_ws = WebSocketPeer.new()
	_ws.inbound_buffer_size = 4 * 1024 * 1024
	_ws.connect_to_url(Agent.url.replace("http://", "ws://") + "ws")
	_connecting = true
	set_process(true)

func _process(delta: float) -> void:
	_ws.poll()
	var st := _ws.get_ready_state()
	if st == WebSocketPeer.STATE_OPEN:
		if not _open:
			_open = true
			_connecting = false
			_retry = 0.0
			_send({type = "hello", role = "ui", name = "app"})
			if _dock != null:
				_send({type = "dock", state = _dock})
		while _ws.get_available_packet_count() > 0:
			_on_message(_ws.get_packet().get_string_from_utf8())
	elif st == WebSocketPeer.STATE_CLOSED:
		if _open or _connecting:
			_open = false
			_connecting = false
			_connectors = []
			sources_changed.emit(sources())
			for id in _pending.keys():
				_finish(id, {ok = false, error = "err.noConnector"})
		_retry += delta
		if _retry > 1.5:
			_retry = 0.0
			connect_agent()

func _send(m: Dictionary) -> void:
	if _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_ws.send_text(JSON.stringify(m))

func _on_message(text: String) -> void:
	var m: Variant = JSON.parse_string(text)
	if not (m is Dictionary):
		return
	match str(m.get("type", "")):
		"transport":
			var s: Dictionary = m.state
			_accept({source = str(s.get("source", "")), playing = bool(s.get("playing", false)), time_sec = float(s.get("timeSec", 0.0)), bpm = s.get("bpm"), sent_at = now()})
		"connectors":
			_connectors = []
			for c in m.list:
				_connectors.append(str(c.name))
			if not sources().has(selected_source):
				select(LOCAL)
			sources_changed.emit(sources())
		"job":
			job.emit(m.job)
		"status":
			online_changed.emit(bool(m.online))
		"bandlab":
			bandlab_broken.emit(m.get("broken", []) if m.get("broken") is Array else [])
		"focus":
			focus_requested.emit()
		"project":
			var pr: Variant = m.get("project")
			var np: Dictionary = {id = str(pr.get("id", "")), name = str(pr.get("name", ""))} if pr is Dictionary and str(pr.get("id", "")) != "" else {}
			if np != project:
				project = np
				project_changed.emit(project)
		"dockSent":
			dock_sent.emit({ok = bool(m.get("ok", false)), error = str(m.get("error", "")) if m.get("error") != null else "", name = str(m.get("name", ""))})
		"result":
			_finish(str(m.id), {ok = bool(m.get("ok", false)), error = str(m.get("error", "")) if m.get("error") != null else ""})

func _accept(s: Dictionary) -> void:
	_states[s.source] = s
	if s.source == selected_source:
		transport.emit(s)

func sources() -> Array:
	return [LOCAL] + _connectors

func connector_names() -> Array:
	return _connectors.duplicate()

func select(src: String) -> void:
	selected_source = src
	Prefs.set_value("transport_source", src)
	transport.emit(_states.get(src))

func current() -> Variant:
	return _states.get(selected_source)

## trạng thái mới nhất của một nguồn (vd "bandlab"), null nếu chưa có
func state_of(src: String) -> Variant:
	return _states.get(src)

## Dữ liệu KamiAIO Dock gửi xuống agent (agent làm sạch rồi đưa vào trang BandLab). Gửi lại khi nối lại.
func send_dock(state: Dictionary) -> void:
	_dock = state
	_send({type = "dock", state = state})

func publish_local(playing: bool, time_sec: float) -> void:
	_accept({source = LOCAL, playing = playing, time_sec = time_sec, bpm = null, sent_at = now()})

## Thời gian ước lượng (giây) của trạng thái tại lúc này.
static func estimate(state: Variant) -> float:
	if not (state is Dictionary):
		return 0.0
	if not state.playing:
		return state.time_sec
	return state.time_sec + maxf(0.0, now() - state.sent_at)

## Gửi lệnh tới connector, chờ kết quả {ok, error}.
func command(target: String, cmd: String, args: Variant = null, timeout := 120.0) -> Dictionary:
	if not _connectors.has(target) or not _open:
		return {ok = false, error = "err.noConnector"}
	_seq += 1
	var id := "c%d_%d" % [Time.get_ticks_msec(), _seq]
	var w := Waiter.new()
	_pending[id] = w
	get_tree().create_timer(timeout).timeout.connect(func() -> void: _finish(id, {ok = false, error = "err.timeout"}))
	_send({type = "command", target = target, command = cmd, args = args, id = id})
	var r: Dictionary = await w.done
	return r

func _finish(id: String, r: Dictionary) -> void:
	if not _pending.has(id):
		return
	var w: Waiter = _pending[id]
	_pending.erase(id)
	w.done.emit(r)
