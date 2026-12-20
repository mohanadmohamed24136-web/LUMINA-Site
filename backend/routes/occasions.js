// Occasion Studio: one group, one occasion, one deadline, one quotation, and each
// participant's own fit passport.
//
// The privacy rule is the point of the module, so it lives in the queries rather than
// in the page: a participant's measurements are read with their own email in the WHERE
// clause. The organiser and the designer see whether someone has measured and approved,
// never the numbers. Nothing here returns another person's measurements, order or
// address to a participant.

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireAdmin, requireDesigner } = require('../middleware/auth');
const rules = require('../lib/occasions');
const { codeOf } = require('../lib/http-errors');

let schemaPromise = null;
let lastReport = { state: 'pending', applied: [], present: [], failed: [] };

const TABLES = [
    `CREATE TABLE IF NOT EXISTS occasion_groups (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(16) NOT NULL,
        organiser_email VARCHAR(255) NOT NULL,
        title VARCHAR(200) NOT NULL,
        occasion VARCHAR(120) DEFAULT NULL,
        deadline DATE DEFAULT NULL,
        design_direction TEXT,
        direction_set_at DATETIME DEFAULT NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'open',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_code (code),
        INDEX idx_organiser (organiser_email)
    )`,
    `CREATE TABLE IF NOT EXISTS occasion_members (
        id INT AUTO_INCREMENT PRIMARY KEY,
        group_id INT NOT NULL,
        email VARCHAR(255) NOT NULL,
        display_name VARCHAR(160) DEFAULT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'participant',
        invite_code VARCHAR(24) NOT NULL,
        invited_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        joined_at DATETIME DEFAULT NULL,
        measurements TEXT,
        measurements_updated_at DATETIME DEFAULT NULL,
        approved_at DATETIME DEFAULT NULL,
        approval_note VARCHAR(500) DEFAULT NULL,
        UNIQUE KEY uniq_member (group_id, email),
        UNIQUE KEY uniq_invite (invite_code)
    )`,
    `CREATE TABLE IF NOT EXISTS occasion_proposals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        group_id INT NOT NULL,
        designer_email VARCHAR(255) NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        amount DECIMAL(12,2) DEFAULT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_group (group_id)
    )`,
    `CREATE TABLE IF NOT EXISTS occasion_measurement_checks (
        id INT AUTO_INCREMENT PRIMARY KEY,
        group_id INT NOT NULL,
        email VARCHAR(255) NOT NULL,
        kind VARCHAR(16) NOT NULL,
        before_json TEXT,
        after_json TEXT,
        note VARCHAR(500) DEFAULT NULL,
        checked_by VARCHAR(255) NOT NULL,
        checked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_group_member (group_id, email)
    )`,
    `CREATE TABLE IF NOT EXISTS occasion_quotations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        group_id INT NOT NULL,
        proposal_id INT DEFAULT NULL,
        total_amount DECIMAL(12,2) NOT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
        participant_count INT NOT NULL DEFAULT 0,
        note VARCHAR(500) DEFAULT NULL,
        issued_by VARCHAR(255) DEFAULT NULL,
        issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_group_quote (group_id)
    )`
];

const COLUMNS = [
    ['orders', 'occasion_group_id', 'INT DEFAULT NULL'],
    ['occasion_groups', 'status_updated_at', 'DATETIME DEFAULT NULL'],
    ['occasion_groups', 'status_updated_by', 'VARCHAR(255) DEFAULT NULL'],
    ['occasion_groups', 'cancelled_at', 'DATETIME DEFAULT NULL'],
    ['occasion_groups', 'cancelled_by', 'VARCHAR(255) DEFAULT NULL'],
    ['occasion_groups', 'cancellation_note', 'VARCHAR(500) DEFAULT NULL']
];

async function ensureSchema(connection) {
    const report = { state: 'running', applied: [], present: [], failed: [] };
    for (const ddl of TABLES) {
        const name = (ddl.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)/) || [])[1] || 'table';
        try {
            await connection.execute(ddl);
            report.present.push(name);
        } catch (err) {
            report.failed.push({ target: name, error: codeOf(err) });

            console.error('occasions: could not create ' + name + ': ' + err.message);
        }
    }
    for (const [table, column, definition] of COLUMNS) {
        try {
            const [columns] = await connection.execute('SHOW COLUMNS FROM `' + table + '`');
            if (!columns.map((row) => row.Field).includes(column)) {
                await connection.execute('ALTER TABLE `' + table + '` ADD COLUMN `' + column + '` ' + definition);
                report.applied.push(table + '.' + column);
            }
        } catch (err) {
            report.failed.push({ target: table + '.' + column, error: codeOf(err) });

        }
    }
    report.state = report.failed.length === 0 ? 'done' : 'partial';
    lastReport = report;
    return report;
}

function ensureSchemaOnce() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const connection = await pool.getConnection();
            try {
                return await ensureSchema(connection);
            } finally {
                connection.release();
            }
        })().catch((err) => {
            schemaPromise = null;
            lastReport = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
            throw err;
        });
    }
    return schemaPromise;
}

function schemaReport() {
    return lastReport;
}

router.get('/occasions/ready', async (req, res) => {
    let report = schemaReport();
    if (report.state !== 'done') {
        try { report = await ensureSchemaOnce(); } catch (err) {
            report = { state: 'error', applied: [], present: [], failed: [{ target: 'boot', error: codeOf(err) }] };
        }
    }
    res.status(report.state === 'done' ? 200 : 503).json({
        ready: report.state === 'done',
        state: report.state,
        present: report.present,
        applied: report.applied,
        failed: report.failed
    });
});

function token(size) {
    return crypto.randomBytes(size || 6).toString('hex').toUpperCase();
}

async function loadGroup(connection, id) {
    const [rows] = await connection.execute('SELECT * FROM occasion_groups WHERE id = ?', [id]);
    return rows[0] || null;
}

async function loadMembers(connection, id) {
    const [rows] = await connection.execute('SELECT * FROM occasion_members WHERE group_id = ? ORDER BY id ASC', [id]);
    return rows;
}

function membership(members, email) {
    const target = rules.normaliseEmail(email);
    return members.find((m) => rules.normaliseEmail(m.email) === target) || null;
}

function deadlineText(value) {
    if (!value) return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
}

// The one place a group is described, so a participant cannot be handed a shape that
// happens to carry somebody else's numbers.
function groupView(group, members, viewerEmail, extras) {
    const extra = extras || {};
    const viewer = rules.normaliseEmail(viewerEmail);
    const organiser = rules.isOrganiser(group, viewer);
    const me = membership(members, viewer);
    const counts = {
        member_count: members.length,
        approved_count: members.filter((m) => m.approved_at).length,
        measured_count: members.filter((m) => rules.measurementCount(m.measurements) > 0).length
    };
    const view = Object.assign({
        id: group.id,
        code: group.code,
        title: group.title,
        occasion: group.occasion,
        deadline: deadlineText(group.deadline),
        deadline_state: rules.deadlineState(group.deadline),
        design_direction: group.design_direction || null,
        status: group.status,
        organiser: organiser ? { email: group.organiser_email, you: true } : { you: false },
        you: me ? {
            role: me.role,
            joined: !!me.joined_at,
            approved: !!me.approved_at,
            measurements: rules.participantView(me, group).measurements,
            measurement_count: rules.measurementCount(me.measurements),
            invite_code: me.invite_code
        } : null,
        stage: rules.groupStage(group, members, extra.proposals || [], extra.quotation || null, extra.orders || []),
        proposals: (extra.proposals || []).map((row) => ({
            id: row.id,
            designer_email: row.designer_email,
            title: row.title,
            description: row.description,
            amount: row.amount === null ? null : Number(row.amount),
            currency: row.currency,
            created_at: row.created_at
        })),
        quotation: extra.quotation ? {
            id: extra.quotation.id,
            total_amount: Number(extra.quotation.total_amount),
            currency: extra.quotation.currency,
            participant_count: extra.quotation.participant_count,
            per_participant: rules.quoteSplit(extra.quotation.total_amount, extra.quotation.participant_count),
            note: extra.quotation.note,
            issued_at: extra.quotation.issued_at
        } : null,
        your_orders: (extra.orders || []).map((row) => ({
            id: row.id,
            order_id: row.order_id,
            status: row.status,
            total_amount: row.total_amount === null ? null : Number(row.total_amount)
        }))
    }, counts);
    if (organiser) {
        view.members = members.map((m) => rules.organiserMemberView(m));
    } else if (me) {
        view.members = [rules.participantView(me, group)];
    } else {
        view.members = [];
    }
    return view;
}

async function groupExtras(connection, group, viewerEmail) {
    const [proposals] = await connection.execute('SELECT * FROM occasion_proposals WHERE group_id = ? ORDER BY id DESC', [group.id]);
    const [quotes] = await connection.execute('SELECT * FROM occasion_quotations WHERE group_id = ?', [group.id]);
    const [orders] = await connection.execute(
        'SELECT id, order_id, status, total_amount, user_email FROM orders WHERE occasion_group_id = ? ORDER BY id DESC',
        [group.id]
    );
    const viewer = rules.normaliseEmail(viewerEmail);
    return {
        proposals,
        quotation: quotes[0] || null,
        orders: orders.filter((row) => rules.normaliseEmail(row.user_email) === viewer)
    };
}

router.post('/occasions', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const body = req.body || {};
        const title = String(body.title || '').trim();
        if (!title) return res.status(400).json({ error: 'A group needs a title', code: 'occasion_group_title_required' });
        const occasion = body.occasion ? String(body.occasion).trim().slice(0, 120) : null;
        const deadline = body.deadline ? String(body.deadline).slice(0, 10) : null;
        if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
            return res.status(400).json({ error: 'The deadline must be a date, as YYYY-MM-DD', code: 'occasion_deadline_format' });
        }
        const participants = Array.isArray(body.participants) ? body.participants : [];
        const organiser = rules.normaliseEmail(req.user.email);

        const [created] = await connection.execute(
            'INSERT INTO occasion_groups (code, organiser_email, title, occasion, deadline, status) VALUES (?, ?, ?, ?, ?, ?)',
            [token(5), organiser, title.slice(0, 200), occasion, deadline, 'open']
        );
        const groupId = created.insertId;
        await connection.execute(
            'INSERT INTO occasion_members (group_id, email, display_name, role, invite_code, joined_at) VALUES (?, ?, ?, ?, ?, NOW())',
            [groupId, organiser, req.user.name || null, 'organiser', token(8)]
        );
        const invited = [];
        for (const person of participants.slice(0, 40)) {
            const email = rules.normaliseEmail(person && person.email ? person.email : person);
            if (!email || email === organiser) continue;
            if (invited.some((row) => row.email === email)) continue;
            const inviteCode = token(8);
            try {
                await connection.execute(
                    'INSERT INTO occasion_members (group_id, email, display_name, role, invite_code) VALUES (?, ?, ?, ?, ?)',
                    [groupId, email, person && person.name ? String(person.name).slice(0, 160) : null, 'participant', inviteCode]
                );
                invited.push({ email, invite_code: inviteCode });
            } catch (err) {
                // Already invited: the unique key is the answer, not a failure to report.
            }
        }
        const group = await loadGroup(connection, groupId);
        const members = await loadMembers(connection, groupId);
        const extras = await groupExtras(connection, group, organiser);
        res.status(201).json({ group: groupView(group, members, organiser, extras), invited });
    } catch (err) {
        console.error('Occasion create error:', err.message);
        res.status(500).json({ error: 'Could not create the group' });
    } finally {
        if (connection) connection.release();
    }
});

router.get('/occasions/mine', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const email = rules.normaliseEmail(req.user.email);
        const [rows] = await connection.execute(
            `SELECT g.* FROM occasion_groups g
             JOIN occasion_members m ON m.group_id = g.id
             WHERE m.email = ? ORDER BY g.id DESC`,
            [email]
        );
        const groups = [];
        for (const group of rows) {
            const members = await loadMembers(connection, group.id);
            const extras = await groupExtras(connection, group, email);
            groups.push(groupView(group, members, email, extras));
        }
        res.json({ groups });
    } catch (err) {
        console.error('Occasion list error:', err.message);
        res.status(500).json({ error: 'Could not read your groups' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/occasions/join', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const code = String((req.body || {}).code || '').trim().toUpperCase();
        if (!code) return res.status(400).json({ error: 'An invite code is required', code: 'occasion_invite_required' });
        const [rows] = await connection.execute('SELECT * FROM occasion_members WHERE invite_code = ?', [code]);
        const member = rows[0];
        if (!member) return res.status(404).json({ error: 'That invite code does not match an invitation', code: 'occasion_invite_unknown' });
        const email = rules.normaliseEmail(req.user.email);
        if (rules.normaliseEmail(member.email) !== email) {
            return res.status(403).json({ error: 'That invitation is for a different address', code: 'occasion_invite_other_address' });
        }
        if (!member.joined_at) {
            await connection.execute('UPDATE occasion_members SET joined_at = NOW() WHERE id = ?', [member.id]);
        }
        const group = await loadGroup(connection, member.group_id);
        const members = await loadMembers(connection, member.group_id);
        const extras = await groupExtras(connection, group, email);
        res.json({ group: groupView(group, members, email, extras) });
    } catch (err) {
        console.error('Occasion join error:', err.message);
        res.status(500).json({ error: 'Could not join the group' });
    } finally {
        if (connection) connection.release();
    }
});

// Everything below is scoped to a group the caller belongs to. A stranger gets 404, not
// a hint that the group exists.
async function requireMember(connection, req, res) {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Unknown group', code: 'occasion_group_unknown' });
        return null;
    }
    const group = await loadGroup(connection, id);
    if (!group) {
        res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        return null;
    }
    const members = await loadMembers(connection, id);
    const me = membership(members, req.user.email);
    if (!me) {
        res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        return null;
    }
    return { group, members, me };
}

async function respondWithGroup(connection, found, email, res, extra) {
    const members = await loadMembers(connection, found.group.id);
    const extras = await groupExtras(connection, found.group, email);
    const payload = { group: groupView(found.group, members, email, extras) };
    // A member reads the record of every check on their own numbers. The numbers are
    // what their piece is cut from, so a correction is their defence if something comes
    // out wrong: it cannot live only on our side of the wall.
    const viewer = rules.normaliseEmail(email);
    try {
        const [checks] = await connection.execute(
            'SELECT * FROM occasion_measurement_checks WHERE group_id = ? AND email = ? ORDER BY id DESC LIMIT 10',
            [found.group.id, viewer]
        );
        if (payload.group.you) payload.group.you.checks = checks.map(measurementRecord);
    } catch (err) {
        if (payload.group.you) payload.group.you.checks = [];
    }
    res.json(Object.assign(payload, extra || {}));
}

router.get('/occasions/:id', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion read error:', err.message);
        res.status(500).json({ error: 'Could not read the group' });
    } finally {
        if (connection) connection.release();
    }
});

// A participant records their own measurements. The write names their own email, so the
// request cannot address anybody else's row even if it tries.
router.put('/occasions/:id/me/measurements', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        const body = req.body || {};
        const cleaned = rules.cleanMeasurements(body.measurements || body);
        if (Object.keys(cleaned).length === 0) {
            return res.status(400).json({ error: 'No measurements to record', code: 'occasion_no_measurements' });
        }
        await connection.execute(
            'UPDATE occasion_members SET measurements = ?, measurements_updated_at = NOW() WHERE group_id = ? AND email = ?',
            [JSON.stringify(cleaned), found.group.id, rules.normaliseEmail(req.user.email)]
        );
        await respondWithGroup(connection, found, req.user.email, res, { saved: Object.keys(cleaned).length });
    } catch (err) {
        console.error('Occasion measurements error:', err.message);
        res.status(500).json({ error: 'Could not save your measurements' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/occasions/:id/direction', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        if (!rules.isOrganiser(found.group, req.user.email)) {
            return res.status(403).json({ error: 'Only the organiser sets the design direction', code: 'occasion_direction_organiser_only' });
        }
        const direction = String((req.body || {}).design_direction || '').trim();
        if (!direction) return res.status(400).json({ error: 'A design direction is required', code: 'occasion_direction_required' });
        await connection.execute(
            'UPDATE occasion_groups SET design_direction = ?, direction_set_at = NOW() WHERE id = ?',
            [direction.slice(0, 4000), found.group.id]
        );
        found.group = await loadGroup(connection, found.group.id);
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion direction error:', err.message);
        res.status(500).json({ error: 'Could not set the direction' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/occasions/:id/proposals', requireAuth, requireDesigner, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        const body = req.body || {};
        const title = String(body.title || '').trim();
        if (!title) return res.status(400).json({ error: 'A proposal needs a title', code: 'occasion_proposal_title_required' });
        const amount = body.amount === undefined || body.amount === null || body.amount === '' ? null : Number(body.amount);
        if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
            return res.status(400).json({ error: 'The amount must be a number', code: 'occasion_amount_number' });
        }
        await connection.execute(
            'INSERT INTO occasion_proposals (group_id, designer_email, title, description, amount, currency) VALUES (?, ?, ?, ?, ?, ?)',
            [found.group.id, req.user.email, title.slice(0, 200), String(body.description || '').slice(0, 4000) || null, amount, String(body.currency || 'EGP').slice(0, 8)]
        );
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion proposal error:', err.message);
        res.status(500).json({ error: 'Could not record the proposal' });
    } finally {
        if (connection) connection.release();
    }
});

// One quotation for the group, split across the participants who joined. The parts add
// back up to the total; the last one carries the rounding remainder.
router.post('/occasions/:id/quotations', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        if (!rules.isOrganiser(found.group, req.user.email)) {
            return res.status(403).json({ error: 'Only the organiser issues the group quotation', code: 'occasion_quote_organiser_only' });
        }
        const body = req.body || {};
        const total = Number(body.total_amount);
        if (!Number.isFinite(total) || total <= 0) {
            return res.status(400).json({ error: 'A quotation needs a total above zero', code: 'occasion_quote_total_positive' });
        }
        const joined = found.members.filter((m) => m.joined_at);
        await connection.execute(
            `INSERT INTO occasion_quotations (group_id, proposal_id, total_amount, currency, participant_count, note, issued_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE proposal_id = VALUES(proposal_id), total_amount = VALUES(total_amount),
                 currency = VALUES(currency), participant_count = VALUES(participant_count),
                 note = VALUES(note), issued_by = VALUES(issued_by), issued_at = NOW()`,
            [found.group.id, body.proposal_id || null, total, String(body.currency || 'EGP').slice(0, 8), joined.length, String(body.note || '').slice(0, 500) || null, req.user.email]
        );
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion quotation error:', err.message);
        res.status(500).json({ error: 'Could not issue the quotation' });
    } finally {
        if (connection) connection.release();
    }
});

// Each participant approves their own specification. The organiser approving on someone
// else's behalf is not something this module offers.
router.post('/occasions/:id/me/approve', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        const note = String((req.body || {}).note || '').slice(0, 500) || null;
        await connection.execute(
            'UPDATE occasion_members SET approved_at = NOW(), approval_note = ? WHERE group_id = ? AND email = ?',
            [note, found.group.id, rules.normaliseEmail(req.user.email)]
        );
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion approve error:', err.message);
        res.status(500).json({ error: 'Could not record the approval' });
    } finally {
        if (connection) connection.release();
    }
});

// Linking an order to the group: only your own order, and only inside your own group.
router.post('/occasions/:id/orders', requireAuth, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const found = await requireMember(connection, req, res);
        if (!found) return;
        const orderId = Number((req.body || {}).order_id);
        if (!Number.isFinite(orderId)) return res.status(400).json({ error: 'An order id is required', code: 'occasion_order_required' });
        const [rows] = await connection.execute('SELECT id, user_email FROM orders WHERE id = ?', [orderId]);
        const order = rows[0];
        if (!order) return res.status(404).json({ error: 'Order not found', code: 'occasion_order_not_found' });
        if (rules.normaliseEmail(order.user_email) !== rules.normaliseEmail(req.user.email)) {
            return res.status(403).json({ error: 'That order belongs to a different account', code: 'occasion_order_not_yours' });
        }
        await connection.execute('UPDATE orders SET occasion_group_id = ? WHERE id = ?', [found.group.id, orderId]);
        await respondWithGroup(connection, found, req.user.email, res);
    } catch (err) {
        console.error('Occasion order link error:', err.message);
        res.status(500).json({ error: 'Could not link the order' });
    } finally {
        if (connection) connection.release();
    }
});

// Removing a group is an admin act, not something a participant can do to a shared
// project. It clears the rows it created and unlinks any order that pointed at it; the
// orders themselves are untouched.
// The operator side of a group: what LUMINA needs to actually make the pieces. It
// carries every member's numbers, because LUMINA cuts from them, and it carries
// nothing a member did not give for this purpose: no photos exist to carry.
router.get('/admin/occasions', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const [groups] = await connection.execute('SELECT * FROM occasion_groups ORDER BY id DESC');
        const out = [];
        for (const group of groups) {
            const members = await loadMembers(connection, group.id);
            const [proposals] = await connection.execute('SELECT * FROM occasion_proposals WHERE group_id = ? ORDER BY id ASC', [group.id]);
            const [quotes] = await connection.execute('SELECT * FROM occasion_quotations WHERE group_id = ? ORDER BY id DESC LIMIT 1', [group.id]);
            const [checks] = await connection.execute('SELECT * FROM occasion_measurement_checks WHERE group_id = ? ORDER BY id DESC', [group.id]);
            const [orders] = await connection.execute('SELECT id, order_id, status FROM orders WHERE occasion_group_id = ? ORDER BY id DESC', [group.id]);
            out.push({
                id: group.id,
                code: group.code,
                title: group.title,
                occasion: group.occasion,
                deadline: deadlineText(group.deadline),
                deadline_state: rules.deadlineState(group.deadline),
                design_direction: group.design_direction || null,
                status: group.status,
                status_updated_at: group.status_updated_at || null,
                status_updated_by: group.status_updated_by || null,
                cancelled_at: group.cancelled_at || null,
                cancelled_by: group.cancelled_by || null,
                cancellation_note: group.cancellation_note || null,
                organiser_email: group.organiser_email,
                created_at: group.created_at || null,
                stage: rules.groupStage(group, members, proposals, quotes[0] || null, orders),
                member_count: members.length,
                measured_count: members.filter((m) => rules.measurementCount(m.measurements) > 0).length,
                approved_count: members.filter((m) => m.approved_at).length,
                quotation: quotes[0] ? {
                    total_amount: Number(quotes[0].total_amount),
                    currency: quotes[0].currency || 'EGP',
                    note: quotes[0].note || null,
                    participant_count: Number(quotes[0].participant_count || 0),
                    issued_by: quotes[0].issued_by || null,
                    issued_at: quotes[0].issued_at || null
                } : null,
                orders: orders.map((o) => ({ id: o.id, order_id: o.order_id, status: o.status })),
                proposals: proposals.map((p) => ({ id: p.id, title: p.title, amount: p.amount === null ? null : Number(p.amount), designer_email: p.designer_email || null })),
                members: members.map((m) => {
                    let numbers = null;
                    try { numbers = m.measurements ? (typeof m.measurements === 'string' ? JSON.parse(m.measurements) : m.measurements) : null; } catch (e) { numbers = null; }
                    return {
                        email: m.email,
                        role: m.role,
                        joined: !!m.joined_at,
                        measured: rules.measurementCount(m.measurements) > 0,
                        approved: !!m.approved_at,
                        approved_note: m.approval_note || null,
                        measurements: numbers,
                        measurements_updated_at: m.measurements_updated_at || null,
                        checks: checks
                            .filter((c) => rules.normaliseEmail(c.email) === rules.normaliseEmail(m.email))
                            .map(measurementRecord)
                    };
                })
            });
        }
        res.json({ groups: out });
    } catch (err) {
        console.error('Admin occasion list error:', err.message);
        res.status(500).json({ error: 'Could not read the groups' });
    } finally {
        if (connection) connection.release();
    }
});

router.delete('/admin/occasions/:id', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        if (!Number.isFinite(id)) return res.status(400).json({ error: 'Unknown group', code: 'occasion_group_unknown' });
        const group = await loadGroup(connection, id);
        if (!group) return res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        const [members] = await connection.execute('DELETE FROM occasion_members WHERE group_id = ?', [id]);
        const [proposals] = await connection.execute('DELETE FROM occasion_proposals WHERE group_id = ?', [id]);
        const [quotes] = await connection.execute('DELETE FROM occasion_quotations WHERE group_id = ?', [id]);
        const [orders] = await connection.execute('UPDATE orders SET occasion_group_id = NULL WHERE occasion_group_id = ?', [id]);
        await connection.execute('DELETE FROM occasion_groups WHERE id = ?', [id]);
        res.json({
            removed: { group: { id, title: group.title, code: group.code }, members: members.affectedRows, proposals: proposals.affectedRows, quotations: quotes.affectedRows, orders_unlinked: orders.affectedRows }
        });
    } catch (err) {
        console.error('Occasion delete error:', err.message);
        res.status(500).json({ error: 'Could not remove the group' });
    } finally {
        if (connection) connection.release();
    }
});

// LUMINA runs the order, so the console carries the organiser's powers and more: it can
// confirm or correct a member's numbers, move the group's status, issue the group
// quotation and cancel the group.
//
// The numbers are what the piece is cut from, so the console never changes them
// quietly. A correction writes the numbers before and after, who made it and when, and
// the member can see that record: it is their defence if a piece comes out wrong. A
// verification writes the same kind of row with nothing changed.
const OPERATOR_STATUSES = ['open', 'in production', 'delivered', 'closed'];

function measurementRecord(row) {
    return {
        kind: row.kind,
        note: row.note || null,
        checked_by: row.checked_by,
        checked_at: row.checked_at || null,
        before: rules.parseMeasurements(row.before_json),
        after: rules.parseMeasurements(row.after_json)
    };
}

router.post('/admin/occasions/:id/members/:email/measurements', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const group = await loadGroup(connection, id);
        if (!group) return res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        const email = rules.normaliseEmail(req.params.email);
        const members = await loadMembers(connection, id);
        const member = members.filter((m) => rules.normaliseEmail(m.email) === email)[0];
        if (!member) return res.status(404).json({ error: 'That person is not in the group', code: 'occasion_member_not_found' });
        const body = req.body || {};
        const kind = String(body.kind || '').trim().toLowerCase();
        if (kind !== 'verified' && kind !== 'corrected') {
            return res.status(400).json({ error: 'A check is either a verification or a correction', code: 'occasion_check_kind' });
        }
        const before = rules.parseMeasurements(member.measurements);
        let after = before;
        if (kind === 'verified') {
            if (rules.measurementCount(before) === 0) {
                return res.status(400).json({ error: 'There are no numbers to verify yet', code: 'occasion_nothing_to_verify' });
            }
        } else {
            after = rules.cleanMeasurements(body.measurements || {});
            if (Object.keys(after).length === 0) {
                return res.status(400).json({ error: 'A correction needs the numbers as they should read', code: 'occasion_no_measurements' });
            }
        }
        const note = String(body.note || '').trim().slice(0, 500) || null;
        if (kind === 'corrected' && !note) {
            return res.status(400).json({ error: 'A correction needs a reason, so the member can see why their numbers changed', code: 'occasion_correction_note_required' });
        }
        await connection.execute(
            'UPDATE occasion_members SET measurements = ?, measurements_updated_at = NOW() WHERE group_id = ? AND email = ?',
            [JSON.stringify(after), id, member.email]
        );
        const [created] = await connection.execute(
            'INSERT INTO occasion_measurement_checks (group_id, email, kind, before_json, after_json, note, checked_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, member.email, kind, JSON.stringify(before), JSON.stringify(after), note, req.user.email]
        );
        const [rows] = await connection.execute('SELECT * FROM occasion_measurement_checks WHERE id = ?', [created.insertId]);
        res.json({
            member: { email: member.email },
            measurements: after,
            record: measurementRecord(rows[0])
        });
    } catch (err) {
        console.error('Admin occasion measurement check error:', err.message);
        res.status(500).json({ error: 'Could not record the check' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/occasions/:id/status', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const group = await loadGroup(connection, id);
        if (!group) return res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        if (group.status === 'cancelled') {
            return res.status(409).json({ error: 'A cancelled group does not move on', code: 'occasion_group_cancelled' });
        }
        const status = String((req.body || {}).status || '').trim().toLowerCase();
        if (OPERATOR_STATUSES.indexOf(status) === -1) {
            return res.status(400).json({ error: 'Unknown stage: ' + status, code: 'occasion_status_unknown' });
        }
        await connection.execute(
            'UPDATE occasion_groups SET status = ?, status_updated_at = NOW(), status_updated_by = ? WHERE id = ?',
            [status, req.user.email, id]
        );
        res.json({ group: { id, status, updated_by: req.user.email } });
    } catch (err) {
        console.error('Admin occasion status error:', err.message);
        res.status(500).json({ error: 'Could not move the group' });
    } finally {
        if (connection) connection.release();
    }
});

router.post('/admin/occasions/:id/cancel', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const group = await loadGroup(connection, id);
        if (!group) return res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        if (group.status === 'cancelled') return res.json({ group: { id, status: 'cancelled', already: true } });
        const note = String((req.body || {}).note || '').trim().slice(0, 500) || null;
        await connection.execute(
            'UPDATE occasion_groups SET status = ?, cancelled_at = NOW(), cancelled_by = ?, cancellation_note = ? WHERE id = ?',
            ['cancelled', req.user.email, note, id]
        );
        res.json({ group: { id, status: 'cancelled', cancelled_by: req.user.email, note } });
    } catch (err) {
        console.error('Admin occasion cancel error:', err.message);
        res.status(500).json({ error: 'Could not cancel the group' });
    } finally {
        if (connection) connection.release();
    }
});

// The group quotation, issued from the console. Same shape as the organiser's: one
// quotation for the whole group, split evenly across the people who joined.
router.post('/admin/occasions/:id/quotation', requireAuth, requireAdmin, async (req, res) => {
    let connection;
    try {
        await ensureSchemaOnce();
        connection = await pool.getConnection();
        const id = Number(req.params.id);
        const group = await loadGroup(connection, id);
        if (!group) return res.status(404).json({ error: 'Group not found', code: 'occasion_group_not_found' });
        if (group.status === 'cancelled') {
            return res.status(409).json({ error: 'A cancelled group is not quoted', code: 'occasion_group_cancelled' });
        }
        const body = req.body || {};
        const total = Number(body.total_amount);
        if (!Number.isFinite(total) || total <= 0) {
            return res.status(400).json({ error: 'A quotation needs a total above zero', code: 'occasion_quote_total_positive' });
        }
        const members = await loadMembers(connection, id);
        const joined = members.filter((m) => m.joined_at);
        await connection.execute(
            `INSERT INTO occasion_quotations (group_id, proposal_id, total_amount, currency, participant_count, note, issued_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE proposal_id = VALUES(proposal_id), total_amount = VALUES(total_amount),
                 currency = VALUES(currency), participant_count = VALUES(participant_count),
                 note = VALUES(note), issued_by = VALUES(issued_by), issued_at = NOW()`,
            [id, body.proposal_id || null, total, String(body.currency || 'EGP').slice(0, 8), joined.length, String(body.note || '').slice(0, 500) || null, req.user.email]
        );
        const [quotes] = await connection.execute('SELECT * FROM occasion_quotations WHERE group_id = ? ORDER BY id DESC LIMIT 1', [id]);
        res.json({
            quotation: {
                total_amount: Number(quotes[0].total_amount),
                currency: quotes[0].currency || 'EGP',
                participant_count: Number(quotes[0].participant_count || 0),
                note: quotes[0].note || null,
                issued_by: quotes[0].issued_by || null,
                issued_at: quotes[0].issued_at || null
            }
        });
    } catch (err) {
        console.error('Admin occasion quotation error:', err.message);
        res.status(500).json({ error: 'Could not issue the quotation' });
    } finally {
        if (connection) connection.release();
    }
});

module.exports = { router, schemaReport };
