'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeHtml, renderInlineMarkdown, renderMarkdownBody, labelStyleVars } = require('../src/markdownRenderer');

test('escapeHtml neutraliza XSS básico', () => {
    assert.equal(escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
});

test('renderInlineMarkdown convierte #123 en botón fuera de código inline', () => {
    const out = renderInlineMarkdown('Ver #132 y no `#99` ni `#45`');
    assert.match(out, /data-action="openIssue" data-number="132"/);
    assert.match(out, /<code>#99<\/code>/);
    assert.doesNotMatch(out, /data-number="99"/);
});

test('renderMarkdownBody renderiza tablas GFM, alertas, código y checklists con data-line', () => {
    const md = [
        '## Título',
        '',
        '> [!WARNING]',
        '> Ola C en espera (D6).',
        '',
        '| Col A | Col B |',
        '| :--- | ---: |',
        '| #132 | **Listo** |',
        '',
        '- [ ] T1 Descubrimiento',
        '- [x] T2 Modelo',
        '',
        '```bash',
        'echo <hi>',
        '```',
    ].join('\n');

    const html = renderMarkdownBody(md);
    assert.match(html, /<h2 class="md-heading-border">Título<\/h2>/);
    assert.match(html, /class="gh-alert gh-alert-warning"/);
    assert.match(html, /<table><thead>/);
    assert.match(html, /text-align:right/);
    assert.match(html, /data-number="132"/);
    assert.match(html, /data-line="9"/);
    assert.match(html, /checked data-line="10"/);
    assert.match(html, /<span class="code-lang">bash<\/span>/);
    assert.match(html, /echo &lt;hi&gt;/);
});

test('labelStyleVars convierte hex de GitHub a variables RGB', () => {
    assert.equal(labelStyleVars('238636'), '--lr:35;--lg:134;--lb:54;');
    assert.equal(labelStyleVars('#ff00aa'), '--lr:255;--lg:0;--lb:170;');
    assert.equal(labelStyleVars('invalid'), '');
});
