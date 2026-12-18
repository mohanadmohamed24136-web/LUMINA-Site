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

    // 13 Dec 2026 / ١٣ ديسمبر ٢٠٢٦, still day first
    function dateLong(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    // December 2026 / ديسمبر ٢٠٢٦
    function monthYear(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric' });
    }

    // Dec / ديسمبر
    function monthShort(value, code) {
        var d = toDate(value);
        if (!d) return '';
        var l = code || lang();
        return d.toLocaleDateString(l === 'ar' ? 'ar-EG' : 'en-GB', { month: 'short' });
    }

    return {
        toDate: toDate,
        date: date,
        dateTime: dateTime,
        time: time,
        dateLong: dateLong,
        monthYear: monthYear,
        monthShort: monthShort,
        lang: lang,
        PATTERN: 'DD/MM/YYYY'
    };
});
