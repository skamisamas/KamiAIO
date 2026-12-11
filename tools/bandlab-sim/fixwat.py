# Dịch lại WAT do Chrome DevTools xuất thành WAT hợp lệ cho wat2wasm.
# V8 không pop label_stack khi gặp `delegate`, nên tên nhãn bị lệch; ta giả lập đúng stack lỗi đó
# để lấy lại độ sâu thật (số trong file nhị phân) rồi ghi nhãn bằng số.
import re, sys
src, dst = sys.argv[1], sys.argv[2]
lines = open(src).read().split('\n')
for i, l in enumerate(lines[:200]):
    m = re.match(r'(\s*\(elem \S+ \(i32\.const \d+\)) \(ref func\) (.*)\)\s*$', l)
    if m:
        lines[i] = m.group(1) + ' func ' + ' '.join(re.findall(r'\(ref\.func (\$[^)\s]+)\)', m.group(2))) + ')'
OPEN = re.compile(r'^(\s*)(block|loop|if|try)\b(?:\s+(\$label\d+))?(.*)$')
END = re.compile(r'^(\s*)end\b(?:\s+\$label\d+)?\s*$')
DELEG = re.compile(r'^(\s*)delegate\s+(\$label\d+|\d+)\s*$')
LAB = re.compile(r'\$label\d+')
stack = []  # tên nhãn (hoặc None) của từng khối đang mở, theo đúng stack lỗi của V8
bad = 0
def depth(name, extra=0):
    global bad
    for d in range(len(stack) - 1, -1, -1):
        if stack[d] == name: return len(stack) - 1 - d - extra
    bad += 1
    return 0
for i, l in enumerate(lines):
    s = l.lstrip()
    if s.startswith('(func'): stack = []; continue
    if not s or s[0] in '();': continue
    m = OPEN.match(l)
    if m:
        stack.append(m.group(3))
        lines[i] = m.group(1) + m.group(2) + m.group(4)
        continue
    m = END.match(l)
    if m:
        if stack: stack.pop()
        lines[i] = m.group(1) + 'end'
        continue
    m = DELEG.match(l)
    if m:
        if m.group(2).startswith('$'): lines[i] = f'{m.group(1)}delegate {depth(m.group(2), 1)}'
        continue  # V8 không pop ở đây
    if '$label' in l:
        lines[i] = LAB.sub(lambda mm: str(depth(mm.group(0))), l)
open(dst, 'w').write('\n'.join(lines))
print('unresolved', bad)
