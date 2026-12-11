# Api (autoload): gọi agent (127.0.0.1). Kết quả: {ok, status, data, error, key} — key là khoá i18n của lỗi.
extends Node

func request(method: String, path: String, body: Variant = null, timeout := 60.0) -> Dictionary:
	if Agent.url == "":
		return {ok = false, status = 0, data = {}, error = "agent_down", key = "err.agentDown"}
	var r := HTTPRequest.new()
	r.timeout = timeout
	r.use_threads = false
	add_child(r)
	var headers := PackedStringArray(["Content-Type: application/json"])
	var m := HTTPClient.METHOD_GET
	match method:
		"POST": m = HTTPClient.METHOD_POST
		"PUT": m = HTTPClient.METHOD_PUT
		"DELETE": m = HTTPClient.METHOD_DELETE
	var payload := "" if body == null else JSON.stringify(body)
	var err := r.request(Agent.url + path.trim_prefix("/"), headers, m, payload)
	if err != OK:
		r.queue_free()
		return {ok = false, status = 0, data = {}, error = "agent_down", key = "err.agentDown"}
	var res: Array = await r.request_completed
	r.queue_free()
	var status: int = res[1]
	if res[0] != HTTPRequest.RESULT_SUCCESS:
		return {ok = false, status = 0, data = {}, error = "agent_down", key = "err.agentDown"}
	var text: String = (res[3] as PackedByteArray).get_string_from_utf8()
	var data: Variant = JSON.parse_string(text) if text != "" else {}
	if data == null:
		data = {}
	var ok := status >= 200 and status < 300
	var out := {ok = ok, status = status, data = data, error = "", key = ""}
	if not ok and data is Dictionary:
		out.error = str(data.get("error", "error"))
		out.key = str(data.get("message", "err.server"))
	elif not ok:
		out.key = "err.server"
	return out

func get_json(path: String) -> Variant:
	var r := await request("GET", path)
	return r.data if r.ok else {}

func post(path: String, body: Variant = {}) -> Dictionary:
	return await request("POST", path, body)
