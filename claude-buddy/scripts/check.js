// npm run check — синтаксис всего кода, на любой ОС (cmd.exe не понимает sh-циклы в package.json).
// Почему не просто `node --check файл`: Node 22 сам угадывает ESM и для файла с import/export
// молча возвращает 0, даже если в нём битая строка. Поэтому каждый файл проверяем в том режиме,
// в каком его на самом деле грузят:
//   main и preload — CommonJS (require);
//   рендерер — модули (index.html: <script type="module" src="app.js"> и его import);
//   settings.js и inline-скрипты shell.html — обычные скрипты (vm.Script): await/return/import там — SyntaxError;
//   телефон — собранный html: все файлы склеены в один <script type="module"> — заодно ловит
//   конфликты имён между файлами склейки (два const с одним именем).
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const rel = (p) => path.relative(root, p) || p;
let failed = 0;

function check(label, source, type) {
  if (type === 'script') {
    // классический <script>: разбираем ровно как браузер — top-level await/return/import здесь SyntaxError
    try {
      new vm.Script(source, { filename: label });
    } catch (e) {
      failed += 1;
      console.error(`✗ ${label} (script)\n${String(e.stack || e).split('\n').slice(0, 6).join('\n')}`);
    }
    return;
  }
  const r = spawnSync(process.execPath, ['--check', `--input-type=${type}`], { input: source, encoding: 'utf8' });
  if (r.status === 0) return;
  failed += 1;
  console.error(`✗ ${label} (${type})\n${(r.stderr || '').split('\n').slice(0, 6).join('\n')}`);
}
const file = (p, type) => check(rel(p), fs.readFileSync(p, 'utf8'), type);

for (const f of ['src/main/main.js', 'src/main/brain.js', 'src/main/config.js', 'src/main/stt.js', 'src/main/memory.js', 'src/preload.js']) {
  file(path.join(root, f), 'commonjs');
}
const SCRIPTS = new Set(['settings.js']); // грузятся обычным <script>
const rdir = path.join(root, 'src', 'renderer');
for (const f of fs.readdirSync(rdir).filter((n) => /\.m?js$/.test(n)).sort()) {
  file(path.join(rdir, f), SCRIPTS.has(f) ? 'script' : 'module');
}
file(path.join(root, 'mobile', 'app.js'), 'module');

// телефонная сборка целиком
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-check-')), 'mobile.html');
const b = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-mobile.js'), tmp], { encoding: 'utf8' });
if (b.status !== 0) {
  failed += 1;
  console.error(`✗ сборка телефона\n${b.stderr}`);
} else {
  const html = fs.readFileSync(tmp, 'utf8');
  const at = html.lastIndexOf('<script type="module">');
  const end = html.lastIndexOf('</script>');
  if (at < 0 || end < at) {
    failed += 1;
    console.error('✗ сборка телефона: не нашёл <script type="module">');
  } else check('телефон: склейка в mobile.html', html.slice(at + '<script type="module">'.length, end), 'module');
  // и обычные <script> из mobile/shell.html (без type и без src)
  let n = 0;
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) check(`телефон: inline <script> №${(n += 1)}`, m[1], 'script');
}
fs.rmSync(path.dirname(tmp), { recursive: true, force: true });

if (failed) {
  console.error(`\ncheck: ошибок — ${failed}`);
  process.exit(1);
}
console.log('check: ok');
