// The date the site prints is day first, and nothing may print one any other way.
//
// Two things are checked. The formatter itself: 4 March must read 04/03/2026, the
// reverse of what a US locale would produce. And the source: no page and no route
// may format a date through a locale that puts the month first, and no call may
// leave the locale to the visitor's browser, which is how 12/13/2026 got onto the
// site in the first place.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const formatter = require('../LUMINA/assets/js/date-format');
const backendFormatter = require('../backend/lib/date-format');

const ROOT = path.join(__dirname, '..');

function walk(dir, out) {
    out = out || [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(js|html)$/.test(entry.name)) out.push(full);
    }
    return out;
}

test('a March date reads day first, not month first', () => {
    // 4 March 2026. A US format would print 03/04/2026 and read as 3 April.
    const march = new Date(2026, 2, 4);
    assert.equal(formatter.date(march), '04/03/2026');
    assert.equal(backendFormatter.date(march), '04/03/2026');
    assert.notEqual(formatter.date(march), march.toLocaleDateString('en-US'));
});

test('a day past the twelfth cannot be mistaken for a month', () => {
    assert.equal(formatter.date(new Date(2026, 11, 13)), '13/12/2026');
    assert.equal(formatter.dateTime(new Date(2026, 11, 13, 9, 5)), '13/12/2026 09:05');
    assert.equal(formatter.time(new Date(2026, 11, 13, 9, 5)), '09:05');
});

test('the long form is day first too', () => {
    const day = new Date(2026, 11, 13);
    assert.equal(formatter.dateLong(day, 'en'), '13 Dec 2026');
    assert.equal(formatter.monthYear(day, 'en'), 'December 2026');
    assert.equal(formatter.monthShort(day, 'en'), 'Dec');
});

test('an empty or broken value prints nothing rather than "Invalid Date"', () => {
    assert.equal(formatter.date(null), '');
    assert.equal(formatter.date(''), '');
    assert.equal(formatter.date('not a date'), '');
    assert.equal(formatter.dateTime(undefined), '');
});

test('the server and the page agree on every date in a year', () => {
    for (let month = 0; month < 12; month++) {
        for (const day of [1, 9, 10, 13, 28, 31]) {
            const d = new Date(2026, month, day);
            if (d.getMonth() !== month) continue;
            assert.equal(backendFormatter.date(d), formatter.date(d), 'month ' + (month + 1) + ' day ' + day);
        }
    }
});

test('no page or route formats a date month-first', () => {
    const offenders = [];
    for (const file of walk(ROOT)) {
        const rel = path.relative(ROOT, file);
        // The formatter is the one place allowed to name a locale for dates, and
        // this test names a locale on purpose to prove the two disagree.
        if (rel === path.join('LUMINA', 'assets', 'js', 'date-format.js')) continue;
        if (rel.startsWith('test' + path.sep)) continue;
        const source = fs.readFileSync(file, 'utf8');
        const lines = source.split('\n');
        lines.forEach((line, i) => {
            const formatsADate = /toLocaleDateString|toLocaleString|toLocaleTimeString/.test(line);
            if (!formatsADate) return;
            if (/toLocaleString\(/.test(line) && !/month|day|year/.test(line)) return; // money and plain numbers
            if (/en-US/.test(line)) offenders.push(rel + ':' + (i + 1) + ' ' + line.trim());
            else if (/toLocale(Date|Time)?String\(\s*(\[\]|\))/.test(line)) offenders.push(rel + ':' + (i + 1) + ' ' + line.trim());
        });
    }
    assert.deepEqual(offenders, [], 'date formatting outside the shared formatter:\n' + offenders.join('\n'));
});

test('every page loads the shared formatter', () => {
    const pages = fs.readdirSync(path.join(ROOT, 'LUMINA')).filter(function (f) { return f.endsWith('.html'); });
    assert.ok(pages.length > 10, 'found the pages');
    const missing = pages.filter(function (page) {
        const html = fs.readFileSync(path.join(ROOT, 'LUMINA', page), 'utf8');
        return !/assets\/js\/date-format\.js/.test(html);
    });
    assert.deepEqual(missing, [], 'pages without date-format.js: ' + missing.join(', '));
});

test('Arabic names the month in Arabic and keeps Latin digits', () => {
    // One digit set for the whole site: an Egyptian reader takes 20 faster than ٢٠,
    // and a page that prints both looks like two hands wrote it.
    const day = new Date(2026, 11, 20, 21, 1);
    const long = formatter.dateLong(day, 'ar');
    assert.equal(/[\u0660-\u0669\u06F0-\u06F9]/.test(long), false, 'no Arabic-Indic digits: ' + long);
    assert.equal(/\d/.test(long), true, 'Latin digits are there: ' + long);
    assert.equal(/[A-Za-z]/.test(long), false, 'no Latin month name: ' + long);
    const stamp = formatter.dateTimeLong(day, 'ar');
    assert.equal(/[\u0660-\u0669]/.test(stamp), false, 'the stamp keeps Latin digits: ' + stamp);
    assert.equal(formatter.latinDigits('٢٠ ديسمبر ٢٠٢٦'), '20 ديسمبر 2026');
});
