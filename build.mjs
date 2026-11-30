// Build plugin: src/code/main.js -> code.js ; src/ui/main.js nhúng vào src/ui/template.html -> ui.html
// Figma chỉ nạp 1 file HTML cho UI, nên JS (kèm ag-psd) phải được inline.
import * as esbuild from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const watch = process.argv.includes('--watch');
const common = { bundle: true, format: 'iife', target: 'es2017', logLevel: 'info', minify: !watch };

const writeUiHtml = {
  name: 'inline-ui-html',
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length) return;
      const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
      const template = await readFile('src/ui/template.html', 'utf8');
      const script = `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`;
      await writeFile('ui.html', template.replace('<!-- BUNDLE -->', () => script));
      console.log('ui.html written');
    });
  },
};

const codeOptions = { ...common, entryPoints: ['src/code/main.js'], outfile: 'code.js' };
const uiOptions = { ...common, entryPoints: ['src/ui/main.js'], outfile: 'ui.bundle.js', write: false, plugins: [writeUiHtml] };

if (watch) {
  const contexts = await Promise.all([esbuild.context(codeOptions), esbuild.context(uiOptions)]);
  await Promise.all(contexts.map((c) => c.watch()));
  console.log('Watching src/ ... (Ctrl+C để dừng). Lưu ý: sửa template.html cần lưu lại 1 file .js để build lại.');
} else {
  await Promise.all([esbuild.build(codeOptions), esbuild.build(uiOptions)]);
}
