# Agent (autoload): khởi động KamiAIO-agent.exe chạy ngầm (không cửa sổ console) và lấy địa chỉ của nó.
# Bản cài: agent nằm cạnh KamiAIO.exe. Chạy từ mã nguồn: `bun agent/index.ts` với thư mục cài = gốc repo.
# Test: KAMI_AGENT_URL = agent có sẵn.
extends Node

var url := ""
var pid := -1
var error := ""

func repo_root() -> String:
	return ProjectSettings.globalize_path("res://").path_join("..").simplify_path()

func start() -> bool:
	var given := OS.get_environment("KAMI_AGENT_URL")
	if given != "":
		url = given if given.ends_with("/") else given + "/"
		return true
	var url_file := ProjectSettings.globalize_path("user://agent-url.txt")
	DirAccess.remove_absolute(url_file)
	OS.set_environment("KAMI_DESKTOP", "1")
	OS.set_environment("KAMI_URL_FILE", url_file)
	OS.set_environment("KAMI_PARENT_PID", str(OS.get_process_id()))
	# log của agent nằm chung thư mục với log của app (user://logs), "Mở thư mục log" mở đúng một chỗ
	var logs := ProjectSettings.globalize_path("user://logs")
	DirAccess.make_dir_recursive_absolute(logs)
	OS.set_environment("KAMI_LOG_DIR", logs)
	var exe_dir := OS.get_executable_path().get_base_dir()
	var agent_exe := exe_dir.path_join("KamiAIO-agent.exe" if OS.get_name() == "Windows" else "KamiAIO-agent")
	if OS.has_feature("template") and FileAccess.file_exists(agent_exe):
		pid = OS.create_process(agent_exe, [], false)
	else:
		var root := repo_root()
		OS.set_environment("KAMI_INSTALL_DIR", root)
		var bun := OS.get_environment("KAMI_BUN")
		pid = OS.create_process(bun if bun != "" else "bun", [root.path_join("agent/index.ts")], false)
	if pid <= 0:
		error = "start"
		return false
	var deadline := Time.get_ticks_msec() + 40000
	while Time.get_ticks_msec() < deadline:
		await get_tree().create_timer(0.2).timeout
		if FileAccess.file_exists(url_file):
			var u := FileAccess.get_file_as_string(url_file).strip_edges()
			if u.begins_with("http://127.0.0.1:"):
				url = u if u.ends_with("/") else u + "/"
				return true
	error = "timeout"
	return false

func _notification(what: int) -> void:
	# đóng cửa sổ do Desk quyết (thu xuống khay hoặc thoát → Desk.quit() gọi stop())
	if what == NOTIFICATION_PREDELETE:
		stop()

func stop() -> void:
	if pid > 0:
		OS.kill(pid)
		pid = -1
