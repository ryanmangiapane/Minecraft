import re, os

def get_exports(content):
    exports = set()
    for m in re.finditer(r'export\s+(?:const|function|class|let|var)\s+(\w+)', content):
        exports.add(m.group(1))
    for m in re.finditer(r'export\s*\{([^}]+)\}', content):
        for name in m.group(1).split(','):
            exports.add(name.strip().split(' ')[0])
    return exports

# Check imports in ALL JS files, not just main.js
issues = []
for root, dirs, files in os.walk('src'):
    for fname in files:
        if not fname.endswith('.js'):
            continue
        fpath = os.path.join(root, fname)
        with open(fpath) as f:
            content = f.read()
        import_pattern = re.compile(r"import\s*\{([^}]+)\}\s*from\s*['\"]([^'\"]+)['\"]")
        for m in import_pattern.finditer(content):
            names = [n.strip().split(' as ')[0].strip() for n in m.group(1).split(',')]
            src_rel = m.group(2)
            if not src_rel.startswith('.'):
                continue
            src_path = os.path.normpath(os.path.join(os.path.dirname(fpath), src_rel))
            if not src_path.endswith('.js'):
                src_path += '.js'
            try:
                with open(src_path) as sf:
                    target = sf.read()
                exports = get_exports(target)
                for name in names:
                    name = name.strip()
                    if name and name not in exports:
                        issues.append(f"MISSING '{name}' in {src_path}\n  (imported by {fpath})")
            except FileNotFoundError:
                issues.append(f"FILE NOT FOUND: {src_path}\n  (imported by {fpath})")

if issues:
    print("IMPORT ERRORS FOUND:")
    for i in issues:
        print(" ", i)
else:
    print("All named imports are satisfied.")
