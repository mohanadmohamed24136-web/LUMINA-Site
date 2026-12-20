// One date format for the whole site.
//
// Day first, always: 13/12/2026 is 13 December 2026 on every page, in both
// languages. The customer is in Egypt, where 03/04/2026 is read as 3 April, and a
// US-format date next to it would be a real ambiguity rather than a style choice.
//
// Every page formats dates through this file. test/date-format.test.js fails if a
// page or a route formats one any other way, so the US order cannot come back in
// through a new line of code.
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.LuminaDate = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function toDate(value) {
        if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
        if (value === null || value === undefined || value === '') return null;
        var d = new Date(value);
        return isNaN(d.getTime()) ? null : d;
    }

    function pad(n) { return n < 10 ? '0' + n : String(n); }

    // Latin digits in both languages. The site's codes, sizes and prices are Latin,
    // and a page that prints "20" beside "٢٠" looks like two hands wrote it. Arabic
    // month names stay Arabic; only the numerals change.
    var ARABIC_DIGITS = '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669';
    var PERSIAN_DIGITS = '\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9';
    function latinDigits(text) {
        return String(text === null || text === undefined ? '' : text).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (c) {
            var i = ARABIC_DIGITS.indexOf(c);
            if (i < 0) i = PERSIAN_DIGITS.indexOf(c);
            return i < 0 ? c : String(i);
        });
    }

    function lang() {
        var attr = (typeof document !== 'undefined' && document.documentElement)
            ? document.documentElement.getAttribute('lang') : 'en';
        return attr === 'ar' ? 'ar' : 'en';
    }

    // 13/12/2026
    function date(value) {
        var d = toDate(value);
        if (!d) return '';
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    }

    // 13/12/2026 14:05
    function dateTime(value) {
        var d = toDate(value);
        if (!d) return '';
        return date(d) + ' ' + time(d);
    }

    // 14:05
    function time(value) {
        var d = toDate(value);
        if (!d) return '';
        return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    // 13 Dec 2026 / 13 ديسمبر 2026, still day first, Latin digits in both
    function dateLong(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return latinDigits(d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));
    }

    // December 2026 / ديسمبر 2026
    function monthYear(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return latinDigits(d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric' }));
    }

    // Dec / ديسمبر
    function monthShort(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return latinDigits(d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short' }));
    }

    // 20 Dec 2026, 21:01 / 20 ديسمبر 2026، 21:01
    function dateTimeLong(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return dateLong(d, l) + (l === 'ar' ? '\u060C ' : ', ') + time(d);
    }

    return {
        toDate: toDate,
        date: date,
        dateTime: dateTime,
        time: time,
        dateLong: dateLong,
        monthYear: monthYear,
        monthShort: monthShort,
        dateTimeLong: dateTimeLong,
        latinDigits: latinDigits,
        lang: lang,
        PATTERN: 'DD/MM/YYYY'
    };
});
