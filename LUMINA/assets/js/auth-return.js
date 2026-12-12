/* Shared by the browser and the verification route. Only storefront paths can be return targets. */
(function () {
    'use strict';
    const pages = new Set(['/', '/index.html', '/measure.html', '/product-detail.html', '/designer.html',
        '/cart.html', '/ai-studio.html', '/designer-portal.html', '/customer-dashboard.html', '/admin-portal.html',
        '/how-it-works.html', '/contact.html', '/logistics.html']);
    const base = 'https://lumina.invalid';
    function target(value) {
        if (value === 'measure') return '/measure.html';
        if (typeof value !== 'string' || value.length > 1500 || !/^\/(?!\/)/.test(value) || /[\\\u0000-\u0020]/.test(value)) return '';
        try {
            const url = new URL(value, base);
            if (url.origin === base && pages.has(url.pathname)) return url.pathname + url.search + url.hash;
        } catch (err) { /* use the normal landing page */ }
        return '';
    }
    function link(page, value) {
        const path = target(value);
        return path ? page + '?return=' + encodeURIComponent(path) : page;
    }
    const helpers = { target, link };
    if (typeof module !== 'undefined' && module.exports) module.exports = helpers;
    else {
        helpers.requested = () => target(new URLSearchParams(window.location.search).get('return'));
        helpers.current = () => {
            const loc = window.location;
            return target(loc.pathname + loc.search + loc.hash);
        };
        helpers.loginLink = () => link('login.html', helpers.current());
        helpers.signIn = () => window.location.assign(helpers.loginLink());
        helpers.wire = page => document.querySelectorAll(`a[href="${page}"]`).forEach(a => { a.href = link(page, helpers.requested()); });
        window.LuminaReturn = helpers;
    }
})();
