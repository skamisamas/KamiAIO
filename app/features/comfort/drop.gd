# File thả vào cửa sổ / "Open with" → hỏi mở bằng module nào (module khai "opens" + route "@open").
extends RefCounted

static func choose(paths: PackedStringArray) -> void:
	if paths.is_empty():
		return
	var list: Array = Modules.openers(paths)
	if list.is_empty():
		var exts: Array = []
		for p in paths:
			if not exts.has(p.get_extension().to_lower()):
				exts.append(p.get_extension().to_lower())
		Ui.toast("drop.none", "error", {ext = ", ".join(PackedStringArray(exts))})
		return
	var names: Array = []
	for p in paths.slice(0, 4):
		names.append(Ui.wrapl(Ui.raw("• " + p.get_file(), "Small")))
	if paths.size() > 4:
		names.append(Ui.text("drop.more", {n = paths.size() - 4}, "SmallMuted"))
	var ref := {}
	var buttons := Ui.flow([], 8)
	for m in list:
		var id: String = m.id
		var b := Ui.button({label = str(m.name), icon = str(m.icon), variant = "wood", name = "drop_" + id, on_click = func() -> void:
			ref.m.close()
			var r: Dictionary = await Modules.open_with(id, paths)
			if not r.ok:
				Ui.toast(r.error if r.error != "" else "drop.failed", "error")})
		if int(m.count) < paths.size():
			b.tooltip_text = I18n.t("drop.some", {n = m.count, total = paths.size()})
		buttons.add_child(b)
	ref.m = Ui.modal({title = "drop.title", body = [Ui.para("drop.ask", {n = paths.size()})] + names + [buttons], actions = [{label = "common.cancel", variant = "white"}]})
	ref.m.name = "drop_modal"
