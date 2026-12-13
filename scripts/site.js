const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://gamesp.xyz';
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

function write(file, content) {
    const target = path.join(ROOT, file);
    content = content.replace(/[ \t]+$/gm, '').trimEnd() + '\n';
    if (fs.existsSync(target) && read(file) === content) return;
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.writeFileSync(target, content);
}

function escape(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const clean = value => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
function snippet(text, length = 160) {
    if (text.length <= length) return text;
    const short = text.slice(0, length - 1).replace(/\s+\S*$/, '');
    const stop = short.search(/[.!?][^.!?]*$/);
    return stop > length / 2 ? short.slice(0, stop + 1) : short + '…';
}

// Keep the hand-authored pages editable, with explicit generated sections.
function insert(html, key, content) {
    const block = new RegExp('<!-- ' + key + ':start -->[^]*?<!-- ' + key + ':end -->');
    if (!block.test(html)) throw new Error('Missing generated section ' + key);
    return html.replace(block, () => '<!-- ' + key + ':start -->\n' + content + '\n  <!-- ' + key + ':end -->');
}

function fill(template, values) {
    return template.replace(/%%([A-Z_]+)%%/g, (_, key) => {
        if (!Object.hasOwn(values, key)) throw new Error('Unknown template field ' + key);
        return values[key];
    });
}

function breadcrumbs(items) {
    const html = items.map(([label, href], i) =>
        '<li><a href="' + escape(href) + '"' + (i === items.length - 1 ? ' aria-current="page"' : '') + '>' + escape(label) + '</a></li>'
    ).join('');
    return {
        html: '<nav class="crumbs" aria-label="Breadcrumbs"><ol>' + html + '</ol></nav>',
        schema: {
            '@type': 'BreadcrumbList',
            itemListElement: items.map(([name, href], i) =>
                ({'@type':'ListItem', position:i + 1, name, item:ORIGIN + href}))
        }
    };
}

module.exports = { ROOT, ORIGIN, read, write, escape, json, clean, snippet, insert, fill, breadcrumbs };
