# app/shared — GDScript thuần
Không autoload, không giao diện: `validate.gd` (email, tên, mật khẩu, PIN), `version.gd` (VERSION do `tools/bump.ts` sửa,
so sánh x.y.z), `files.gd` (FileSpace: mỗi module một thư mục `<data_dir>/<Tên>/`, chặn `..`). Test: `tests/godot/unit.gd`.
