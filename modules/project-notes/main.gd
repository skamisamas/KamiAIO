# Module Project Notes — ghi chú và việc cần làm cho từng project BandLab (tự nhận project đang mở), lưu trên máy.
extends RefCounted

const Notes := preload("notes.gd")

var sdk

func activate(s) -> Dictionary:
	sdk = s
	return {
		home = func(page: Control, p: Dictionary) -> Variant: return _home(page, p),
		guide = func(page: Control, _p: Dictionary) -> Variant:
			page.add_child(sdk.ui.page_head([
				sdk.ui.button({icon = "arrow", variant = "white", size = "sm", title = "common.back", flip = true, on_click = func() -> void: sdk.nav.go("home")}),
				sdk.ui.icon("book", 3),
				sdk.ui.text("projectNotes.guide.title", {}, "H1"),
			]))
			page.add_child(sdk.ui.panel([sdk.ui.guide("projectNotes.guide.body")], "note"))
			return null,
	}

func _load(id: String, name: String) -> Dictionary:
	return Notes.from_json(sdk.files.read_text(Notes.file_for(id)), id, name)

func _save(n: Dictionary) -> void:
	n.updated_at = Time.get_unix_time_from_system()
	sdk.files.mkdir("Projects")
	sdk.files.write_text(Notes.file_for(n.id), JSON.stringify(n, "  "))

func _saved() -> Array:
	var out: Array = []
	for e in sdk.files.list("Projects"):
		if e.dir or not str(e.name).ends_with(".json"):
			continue
		var id := str(e.name).get_basename()
		out.append(_load(id, ""))
	out.sort_custom(func(a, b): return a.updated_at > b.updated_at)
	return out

func _home(page: Control, p: Dictionary) -> Variant:
	var ui = sdk.ui
	var cur: Dictionary = sdk.connectors.project()
	var viewing := str(p.get("id", ""))
	var is_current := viewing == "" or (not cur.is_empty() and viewing == Notes.safe_id(str(cur.id)))
	var id: String = (str(cur.id) if not cur.is_empty() else Notes.GENERAL) if is_current else viewing
	var n := _load(id, str(cur.get("name", "")) if is_current else "")
	if n.name == "":
		n.name = sdk.t("projectNotes.general") if n.id == Notes.GENERAL else n.id
	page.add_child(ui.page_head([ui.icon("memo", 3), ui.text("projectNotes.title", {}, "H1"),
		ui.button({label = "projectNotes.guideBtn", icon = "book", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("guide")}),
		ui.button({label = "projectNotes.openFolder", icon = "folder", variant = "white", size = "sm", on_click = func() -> void: sdk.files.open_folder("Projects")}),
	]))
	# project đang mở trong BandLab
	var info: Array = []
	if cur.is_empty():
		info = [ui.wrapl(ui.para("projectNotes.noProject")), ui.flow([ui.button({label = "projectNotes.openBandlab", icon = "plug", variant = "white", size = "sm", on_click = func() -> void:
			var r: Dictionary = await sdk.connectors.open("bandlab")
			if not r.ok:
				ui.toast(r.error, "error")})])]
	else:
		info = [ui.flow([ui.text("projectNotes.current", {}, "Small"), ui.raw(str(cur.name) if str(cur.name) != "" else str(cur.id), "BadgeOk")])]
		if not is_current:
			info.append(ui.flow([ui.button({label = "projectNotes.toCurrent", variant = "white", size = "sm", on_click = func() -> void: sdk.nav.go("home")})]))
	page.add_child(ui.panel(info, "note"))

	# ghi chú
	var status: Label = ui.text("projectNotes.saved", {}, "SmallMuted")
	var timer := Timer.new()
	timer.one_shot = true
	timer.wait_time = 0.8
	page.add_child(timer)
	var area = ui.textarea({value = n.text, rows = 9, placeholder = "projectNotes.placeholder"})
	area.input.name = "notes_text"
	area.input.text_changed.connect(func() -> void:
		n.text = area.input.text
		status.text = sdk.t("projectNotes.saving")
		timer.start())
	timer.timeout.connect(func() -> void:
		_save(n)
		status.text = sdk.t("projectNotes.saved"))
	var title: Label = ui.raw(str(n.name), "H3")
	title.clip_text = true
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var notes_card: Control = ui.card([ui.icon("memo"), title, status], [area])

	# việc cần làm
	var list := VBoxContainer.new()
	var counter: Label = ui.raw("", "Badge")
	var ref := {}
	ref.draw = func() -> void:
		ui.clear(list)
		counter.text = sdk.t("projectNotes.todoCount", Notes.counts(n))
		if n.todos.is_empty():
			list.add_child(ui.para("projectNotes.noTodos", {}, "SmallMuted"))
		for i in Notes.sorted_todos(n):
			var t: Dictionary = n.todos[i]
			var cb: Button = ui.checkbox({label = "projectNotes.todo", checked = t.done, on_change = func(v: bool) -> void:
				t.done = v
				_save(n)
				ref.draw.call()})
			cb.text = str(t.text)
			cb.name = "todo_%d" % i
			cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			cb.clip_text = true
			cb.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			if t.done:
				cb.modulate.a = 0.6
			list.add_child(ui.row([cb, ui.button({icon = "trash", variant = "ghost", size = "sm", title = "projectNotes.deleteTodo", on_click = func() -> void:
				n.todos.erase(t)
				_save(n)
				ref.draw.call()})], 4))
	var add = ui.field({placeholder = "projectNotes.addPh", name = "todo_new", max_length = 200})
	var do_add := func() -> void:
		if Notes.add_todo(n, add.value()):
			add.input.text = ""
			_save(n)
			ref.draw.call()
	add.input.text_submitted.connect(func(_v: String) -> void: do_add.call())
	var todo_card: Control = ui.card([ui.icon("tick"), ui.text("projectNotes.todos", {}, "H3"), ui.spacer(), counter], [
		list, ui.row([add, ui.button({label = "projectNotes.add", icon = "big-plus", name = "todo_add", on_click = do_add})], 8),
	])
	ref.draw.call()
	var cols := BoxContainer.new()
	cols.add_theme_constant_override("separation", 16)
	notes_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	todo_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cols.add_child(notes_card)
	cols.add_child(todo_card)
	cols.resized.connect(func() -> void: cols.vertical = cols.size.x < 820)
	page.add_child(cols)

	# project khác đã có ghi chú
	var others := _saved().filter(func(o): return o.id != n.id)
	if others.size():
		page.add_child(ui.text("projectNotes.others", {}, "H2"))
		var grid: Container = ui.grid(240)
		for o in others:
			var oid: String = o.id
			var name: Label = ui.raw(sdk.t("projectNotes.general") if oid == Notes.GENERAL else (str(o.name) if str(o.name) != "" else oid))
			name.clip_text = true
			name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			var when := Time.get_datetime_string_from_unix_time(int(o.updated_at), true).left(16) if o.updated_at > 0 else ""
			grid.add_child(ui.card([ui.icon("memo"), name], [
				ui.flow([ui.text("projectNotes.todoCount", Notes.counts(o), "Badge"), ui.raw(when, "SmallMuted")]),
				ui.row([
					ui.button({label = "projectNotes.open", size = "sm", name = "notes_" + oid, on_click = func() -> void: sdk.nav.go("home", {id = oid})}),
					ui.button({icon = "trash", variant = "white", size = "sm", title = "projectNotes.delete", on_click = func() -> void:
						if await ui.confirm("projectNotes.deleteTitle", "projectNotes.deleteBody", {name = name.text}):
							sdk.files.remove(Notes.file_for(oid))
							sdk.nav.go("home")}),
				], 8),
			]))
		page.add_child(grid)

	# project trong BandLab đổi → vẽ lại (chỉ khi đang xem project hiện tại)
	var stop: Callable = sdk.connectors.on_project(func(_p: Dictionary) -> void:
		if is_current and timer.is_inside_tree():
			if not timer.is_stopped():
				_save(n)
			sdk.nav.go("home"))
	return func() -> void:
		stop.call()
		if not timer.is_stopped():
			_save(n)
