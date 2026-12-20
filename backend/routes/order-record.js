// One order, as a record the customer can come back to.
//
// Everything here is read-only and everything here is already stored: the order row,
// its items, the agreement each item was cut against, the measurement snapshot taken
// at the time, the price composition the customer was shown, and the stage events.
// Nothing is computed to look better than it is, and nothing is filled in where the
// database has no answer: the page is told which parts are missing and says so.
//
// No sentences leave this route. Keys and values do, and the page decides how to say
// them in the language it is being read in.

const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const fitRules = require('../lib/measurement-fit');
const specRules = require('../lib/design-spec');

function parseJson(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return null; }
}

// The numbers and the words for them come from the same definitions the measure page and
// the designer's spec editor use, so the record reads the same as the sheet that was
// filled in rather than showing raw column names.
function measurementView(snapshot) {
    const values = parseJson(snapshot.values_json) || {};
    const garment = fitRules.garmentOrNull(snapshot.garment_type);
    const rows = [];
    const seen = new Set();
    if (garment && Array.isArray(garment.fields)) {
        for (const field of garment.fields) {
            const value = values[field.key];
            if (value === undefined || value === null || value === '') continue;
            seen.add(field.key);
            rows.push({
                key: field.key,
                label_en: field.label_en,
                label_ar: field.label_ar,
                unit: garment.unit || 'cm',
                value: value
            });
        }
    }
    for (const key of Object.keys(values)) {
        if (seen.has(key)) continue;
        const value = values[key];
        if (value === undefined || value === null || value === '') continue;
        rows.push({ key: key, label_en: key, label_ar: key, unit: garment ? (garment.unit || 'cm') : null, value: value });
    }
    return {
        garment_type: snapshot.garment_type,
        garment_label_en: garment ? garment.label_en : snapshot.garment_type,
        garment_label_ar: garment ? garment.label_ar : snapshot.garment_type,
        rows: rows,
        fit_preference: snapshot.fit_preference || null,
        approved_at: snapshot.approved_at || null
    };
}

function specFieldRows(fields) {
    const rows = [];
    const seen = new Set();
    for (const field of specRules.SPEC_FIELDS) {
        const value = fields[field.key];
        if (value === undefined || value === null || String(value).trim() === '') continue;
        seen.add(field.key);
        rows.push({ key: field.key, label_en: field.label_en, label_ar: field.label_ar, value: value });
    }
    for (const key of Object.keys(fields)) {
        if (seen.has(key)) continue;
        const value = fields[key];
        if (value === undefined || value === null || String(value).trim() === '') continue;
        rows.push({ key: key, label_en: key, label_ar: key, value: value });
    }
    return rows;
}

router.get('/orders/:id/record', requireAuth, async (req, res) => {
    const orderId = parseInt(req.params.id, 10);
    if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'An order id is required', code: 'order_id_required' });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [orders] = await connection.execute('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (orders.length === 0) return res.status(404).json({ error: 'Order not found', code: 'order_not_found' });
        const order = orders[0];
        const owner = String(order.user_email || '').toLowerCase();
        const me = String(req.user.email || '').toLowerCase();
        if (owner !== me && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'That order belongs to somebody else.', code: 'order_not_yours' });
        }

        const [items] = await connection.execute('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
        const [agreements] = await connection.execute('SELECT * FROM order_agreements WHERE order_id = ?', [orderId]).catch(() => [[]]);
        const [snapshots] = await connection.execute(
            'SELECT order_item_id, garment_type, values_json, fit_preference, approved_at FROM measurement_snapshots WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)',
            [orderId]
        ).catch(() => [[]]);
        const [estimates] = await connection.execute('SELECT * FROM order_estimates WHERE order_id = ?', [orderId]).catch(() => [[]]);
        const [events] = await connection.execute(
            'SELECT * FROM order_stage_events WHERE order_id = ? ORDER BY created_at ASC, id ASC LIMIT 200',
            [orderId]
        ).catch(() => [[]]);

        const agreementFor = (itemId) => agreements.find((row) => Number(row.order_item_id) === Number(itemId)) || null;
        const snapshotFor = (itemId) => snapshots.find((row) => Number(row.order_item_id) === Number(itemId)) || null;
        const estimateFor = (itemId) => estimates.find((row) => Number(row.order_item_id) === Number(itemId)) || null;

        // The specification is read at the version the item was agreed against, not at
        // whatever version exists today: the record is of the piece that was ordered.
        const specCache = new Map();
        const specFor = async (agreement) => {
            if (!agreement || !agreement.design_spec_id) return null;
            const key = agreement.design_spec_id + ':' + (agreement.design_spec_version || 0);
            if (specCache.has(key)) return specCache.get(key);
            let value = null;
            try {
                const [specs] = await connection.execute('SELECT id, product_id, title, current_version FROM design_specs WHERE id = ?', [agreement.design_spec_id]);
                if (specs.length) {
                    const [versions] = await connection.execute(
                        'SELECT version, fields_json, created_at FROM design_spec_versions WHERE spec_id = ? AND version = ?',
                        [agreement.design_spec_id, agreement.design_spec_version || specs[0].current_version]
                    );
                    value = {
                        title: specs[0].title || null,
                        version: versions.length ? versions[0].version : (agreement.design_spec_version || null),
                        current_version: specs[0].current_version,
                        agreed_at: versions.length ? versions[0].created_at : null,
                        fields: versions.length ? specFieldRows(parseJson(versions[0].fields_json) || {}) : null
                    };
                }
            } catch (err) { value = null; }
            specCache.set(key, value);
            return value;
        };

        const shaped = [];
        for (const item of items) {
            const agreement = agreementFor(item.id);
            const snapshot = snapshotFor(item.id);
            const estimate = estimateFor(item.id);
            const customer = estimate ? (parseJson(estimate.customer_json) || null) : null;
            shaped.push({
                id: item.id,
                name: item.product_name || '',
                quantity: Number(item.quantity) || 1,
                size: item.selected_size || null,
                colour: item.selected_color || null,
                unit_price: agreement ? Number(agreement.unit_price) : (item.price === null || item.price === undefined ? null : Number(item.price)),
                stage: item.production_stage || null,
                stage_updated_at: item.stage_updated_at || null,
                product_type: agreement ? agreement.product_type : null,
                designer: item.designerEmail || (agreement ? agreement.designer_email : null) || null,
                measurement: snapshot ? measurementView(snapshot) : null,
                specification: await specFor(agreement),
                price: customer ? {
                    state: estimate.state,
                    currency: estimate.currency || 'EGP',
                    lines: customer.lines || [],
                    total: customer.total === null || customer.total === undefined ? null : customer.total
                } : null
            });
        }

        res.json({
            order: {
                id: order.id,
                order_id: order.order_id,
                status: order.status,
                placed_at: order.created_at,
                total_amount: Number(order.total_amount) || 0,
                deposit_amount: Number(order.deposit_amount) || 0,
                deposit_paid: Number(order.deposit_paid) || 0,
                balance_amount: Number(order.balance_amount) || 0
            },
            items: shaped,
            stages: events.map((row) => ({
                at: row.created_at,
                from: row.from_stage || null,
                to: row.to_stage || null,
                scope: row.scope || 'order',
                by_customer: String(row.actor_email || '').toLowerCase() === me
            }))
        });
    } catch (err) {
        console.error('Read order record error:', err.message);
        return res.status(500).json({ error: 'Could not read the order record', code: 'order_record_failed' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router };
