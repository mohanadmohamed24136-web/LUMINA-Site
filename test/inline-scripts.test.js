// Every page's inline script must parse. One page shipped with a quote mismatch in a
// template string, so the whole script failed to parse and the page sat on "Working out
// what you can use..." forever, for every visitor. A parse is the cheapest check there is
// and it would have caught that before the push.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'LUMINA');

function pages(dir) {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => path.join(dir, f));
}

test('every inline script on every page parses', () => {
    const files = pages(SITE);
    assert.ok(files.length > 10, 'expected the site pages to be found');
    const broken = [];
    for (const file of files) {
        const html = fs.readFileSync(file, 'utf8');
        const blocks = html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g) || [];
        for (const block of blocks) {
            // A JSON-LD or template block is data, not a script the browser parses as JS.
            const type = (block.match(/<script[^>]*type=["']([^"']+)["']/) || [])[1];
            if (type && !/^(text\/javascript|application\/javascript|module)$/.test(type)) continue;
            const body = block.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
            if (!body.trim()) continue;
            try {
                // Compiles without running: the same parse the browser does.
                new Function(body);
            } catch (err) {
                broken.push(path.basename(file) + ': ' + err.message);
            }
        }
    }
    assert.deepEqual(broken, [], 'inline scripts that do not parse:\n' + broken.join('\n'));
});
