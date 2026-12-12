# Thư viện lái app trong e2e: tìm nút theo tên, bấm, gõ, chờ, chụp ảnh. Dùng bởi e2e.gd.
extends Node

var main: Control
var out_dir := ""
var problems: Array[String] = []
var shots := 0

func setup() -> void:
	main = get_meta("main")
	# Chế độ tiết kiệm CPU chỉ vẽ khi có thay đổi → frame_post_draw có thể không bao giờ tới khi chụp ảnh.
	OS.low_processor_usage_mode = false
	out_dir = OS.get_environment("KAMI_SHOTS")
	DirAccess.make_dir_recursive_absolute(out_dir)

func check(ok: bool, what: String) -> void:
	print(("ok   " if ok else "FAIL ") + what)
	if not ok:
		problems.append(what)

func wait(sec: float) -> void:
	await get_tree().create_timer(sec).timeout

func frames(n := 3) -> void:
	for i in n:
		await get_tree().process_frame

func find(name: String, root: Node = null) -> Node:
	var r := root if root else get_tree().root
	return r.find_child(name, true, false)

## Chờ tới khi có node tên name (tối đa sec giây).
func wait_for(name: String, sec := 15.0) -> Node:
	var end := Time.get_ticks_msec() + int(sec * 1000)
	while Time.get_ticks_msec() < end:
		var n := find(name)
		if n and (not (n is CanvasItem) or (n as CanvasItem).is_visible_in_tree()):
			return n
		await get_tree().create_timer(0.1).timeout
	check(false, "found " + name)
	return null

## Chờ tới khi có Label chứa chữ text.
func wait_text(text: String, sec := 15.0) -> bool:
	var end := Time.get_ticks_msec() + int(sec * 1000)
	while Time.get_ticks_msec() < end:
		if _has_text(get_tree().root, text):
			return true
		await get_tree().create_timer(0.1).timeout
	check(false, "text visible: " + text)
	return false

func _has_text(n: Node, text: String) -> bool:
	if (n is Label or n is Button) and n.text.contains(text) and (n as CanvasItem).is_visible_in_tree():
		return true
	for c in n.get_children():
		if _has_text(c, text):
			return true
	return false

func click(name: String) -> void:
	var b := await wait_for(name) as BaseButton
	if b:
		check(not b.disabled, "button enabled: " + name)
		b.pressed.emit()
		await frames()

func type_in(name: String, text: String) -> void:
	var e := await wait_for(name)
	if e is LineEdit:
		e.text = text
		e.text_changed.emit(text)
	elif e is TextEdit:
		e.text = text
		e.text_changed.emit()
	await frames(1)

func shot(name: String) -> void:
	await wait(0.35)
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(out_dir.path_join("%s.png" % name))
	shots += 1
	_check_overflow(get_tree().root, name)

## Chụp một cửa sổ riêng (Window không nhúng).
func shot_window(w: Window, name: String) -> void:
	await RenderingServer.frame_post_draw
	var img := w.get_texture().get_image()
	img.save_png(out_dir.path_join("%s.png" % name))
	shots += 1

## Chụp cả màn hình (mọi cửa sổ: app, BandLab, thanh nổi) bằng ffmpeg x11grab — chỉ dùng trong e2e trên X11.
func shot_screen(name: String) -> void:
	await wait(0.4)
	var disp := OS.get_environment("DISPLAY")
	var sz := DisplayServer.screen_get_size(0)
	var out: Array = []
	var code := OS.execute("ffmpeg", ["-v", "error", "-y", "-f", "x11grab", "-video_size", "%dx%d" % [sz.x, sz.y], "-i", disp, "-frames:v", "1", out_dir.path_join("%s.png" % name)], out, true)
	check(code == 0, "screen captured: " + name)
	shots += 1

## Chữ tràn: Label (không tự xuống dòng) rộng hơn khung cha đang cắt nội dung.
func _check_overflow(n: Node, shot_name: String) -> void:
	if n is Button and (n as Control).is_visible_in_tree():
		var b := n as Button
		var need := b.get_theme_font("font").get_string_size(b.text, HORIZONTAL_ALIGNMENT_LEFT, -1, b.get_theme_font_size("font_size")).x
		if b.text != "" and need > b.size.x - 8 and b.clip_text:
			problems.append("%s: button text clipped: %s" % [shot_name, b.text])
		if b.size.y < 36 and b.text != "":
			problems.append("%s: button too small (%d px): %s" % [shot_name, b.size.y, b.text])
	for c in n.get_children():
		_check_overflow(c, shot_name)

## Trang đang mở có tràn ngang không (nội dung rộng hơn khung cuộn → hiện thanh cuộn ngang).
func check_no_h_overflow(what: String) -> void:
	var content := find("content")
	if content == null:
		return
	for c in content.get_children():
		if c is ScrollContainer and (c as ScrollContainer).get_child_count():
			var sc := c as ScrollContainer
			var inner := sc.get_child(0) as Control
			var need := inner.get_combined_minimum_size().x
			var culprit := "" if not sc.get_h_scroll_bar().visible else _widest(inner, sc.size.x - 2 * 8)
			check(not sc.get_h_scroll_bar().visible, "%s: no horizontal overflow (needs %d px, has %d px)%s" % [what, need, sc.size.x, culprit])

## Control sâu nhất còn rộng hơn limit (để biết cái gì làm tràn).
func _widest(n: Control, limit: float) -> String:
	for c in n.get_children():
		if c is Control and (c as Control).visible and (c as Control).get_combined_minimum_size().x > limit:
			return _widest(c, limit)
	var desc := "%s<%s> %d px" % [n.name, n.get_class(), n.get_combined_minimum_size().x]
	if n is Label or n is Button:
		desc += " \"%s\"" % str(n.get("text")).left(40)
	var kids: Array = []
	for c in n.get_children():
		if c is Control and (c as Control).visible:
			kids.append("%s:%d" % [c.get_class(), (c as Control).get_combined_minimum_size().x])
	return " ← " + desc + " [" + ", ".join(kids) + "]"

func finish() -> void:
	var f := FileAccess.open(out_dir.path_join("result.txt"), FileAccess.WRITE)
	f.store_string("\n".join(problems) if problems.size() else "OK")
	f.close()
	print("e2e done: %d shots, %d problems" % [shots, problems.size()])
	get_tree().quit(1 if problems.size() else 0)
