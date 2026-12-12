# Quyền riêng tư & điều khoản (0.7.0): đọc ngay trong app (khoá i18n legal.*), cùng nội dung với /privacy, /terms của máy chủ.
extends RefCounted

static func open(which := "privacy") -> void:
	var holder := Ui.col([], 8)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var vh := int(Ui.get_tree().root.get_visible_rect().size.y)
	scroll.custom_minimum_size = Vector2(0, clampi(vh - 300, 200, 520))
	scroll.add_child(holder)
	holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var ref := {}
	var tabs := Ui.flow([], 8)
	ref.show = func(w: String) -> void:
		Ui.clear(holder)
		holder.add_child(Ui.guide("legal.%s.body" % w))
		holder.add_child(Ui.para("legal.draft", {}, "SmallMuted"))
		for b in tabs.get_children():
			(b as Button).theme_type_variation = ("BtnWood_sm" if b.name == "legal_" + w else "BtnWhite_sm")
		scroll.scroll_vertical = 0
	for w in ["privacy", "terms"]:
		var tab := Ui.button({label = "legal.%s.title" % w, variant = "white", size = "sm", name = "legal_" + w, on_click = func() -> void: ref.show.call(w)})
		tab.custom_minimum_size.y = 44
		tabs.add_child(tab)
	Ui.modal({title = "legal.title", body = [tabs, scroll], wide = true, actions = [{label = "common.close", variant = "white"}]})
	ref.show.call(which)
