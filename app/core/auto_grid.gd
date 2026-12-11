# Lưới tự chia cột như CSS grid auto-fill: mỗi cột rộng ≥ min_col, các ô cùng hàng cao bằng nhau.
extends Container

var min_col := 230
var sep := 18

## Cột rộng ít nhất min_col và không hẹp hơn ô rộng nhất (tránh ô đè lên nhau).
func _col_w() -> float:
	var w := float(min_col)
	for c in get_children():
		if c is Control and (c as Control).visible:
			w = maxf(w, (c as Control).get_combined_minimum_size().x)
	return w

func _cols(w: float) -> int:
	return maxi(1, int(floor((w + sep) / (_col_w() + sep))))

func _rows_height(w: float) -> Array:
	var cols := _cols(w)
	var heights: Array = []
	var i := 0
	for c in get_children():
		if not (c is Control) or not (c as Control).visible:
			continue
		var r := i / cols
		if heights.size() <= r:
			heights.append(0.0)
		heights[r] = maxf(heights[r], (c as Control).get_combined_minimum_size().y)
		i += 1
	return heights

func _get_minimum_size() -> Vector2:
	var hs := _rows_height(maxf(size.x, min_col))
	var total := 0.0
	for h in hs:
		total += h
	return Vector2(_col_w(), total + sep * maxi(0, hs.size() - 1))

func _notification(what: int) -> void:
	if what == NOTIFICATION_SORT_CHILDREN:
		var cols := _cols(size.x)
		var cw := (size.x - sep * (cols - 1)) / cols
		var hs := _rows_height(size.x)
		var i := 0
		var y := 0.0
		for c in get_children():
			if not (c is Control) or not (c as Control).visible:
				continue
			var r := i / cols
			var k := i % cols
			if k == 0 and r > 0:
				y += hs[r - 1] + sep
			fit_child_in_rect(c, Rect2(k * (cw + sep), y, cw, hs[r]))
			i += 1
		update_minimum_size()
	elif what == NOTIFICATION_RESIZED:
		update_minimum_size()
