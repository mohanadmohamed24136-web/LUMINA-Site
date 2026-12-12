import io, re, glob, subprocess, os, tempfile
bad = 0
for path in sorted(glob.glob('LUMINA/*.html')):
    s = io.open(path, encoding='utf-8').read()
    for i, m in enumerate(re.finditer(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', s, re.S)):
        code = m.group(1)
        if not code.strip():
            continue
        if 'application/ld+json' in m.group(0) or 'type="application/json"' in m.group(0):
            continue
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
            f.write(code); tmp = f.name
        r = subprocess.run(['node', '--check', tmp], capture_output=True, text=True)
        if r.returncode != 0:
            bad += 1
            line = s[:m.start()].count('\n') + 1
            print('SYNTAX', path, 'script at line', line)
            print(r.stderr.strip().splitlines()[:4])
        os.unlink(tmp)
print('inline scripts with syntax errors:', bad)
