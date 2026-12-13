// Design-to-Make rules: what a production specification (a tech pack) has to
// contain, and how it is versioned.
//
// The point of this module is that an AI image is not a specification. A designer
// fills these in, the customer approves a numbered version, and production can
// only start on a version the customer approved.

const GARMENT_TYPES = ['tshirt', 'shirt', 'trousers', 'dress'];

// The blueprint's tech pack fields, minus the images: those stay on the listing.
// Required fields are the ones a workshop cannot start without.
const SPEC_FIELDS = [
    { key: 'fabric', label_en: 'Fabric', label_ar: 'القماش', required: true, max: 240, hint_en: 'Composition and weight, for example cotton 180 gsm.' },
    { key: 'colour', label_en: 'Colour', label_ar: 'اللون', required: true, max: 160, hint_en: 'The colour the piece is cut in, not a palette.' },
    { key: 'construction', label_en: 'Construction', label_ar: 'البناء', required: true, max: 1200, hint_en: 'Seams, closures, pockets, lining, anything a pattern maker has to know.' },
    { key: 'finishing', label_en: 'Stitching and finishing', label_ar: 'الخياطة والتشطيب', required: true, max: 800, hint_en: 'Stitch type, topstitching, hems, pressing.' },
    { key: 'fit_notes', label_en: 'Fit notes', label_ar: 'ملاحظات المقاس', required: false, max: 600, hint_en: 'Ease, length adjustments, anything beyond the measurement sheet.' },
    { key: 'complexity', label_en: 'Production complexity', label_ar: 'درجة التعقيد', required: true, max: 40, hint_en: 'Simple, moderate or complex.' },
    { key: 'care', label_en: 'Care instructions', label_ar: 'تعليمات العناية', required: false, max: 400, hint_en: 'Wash and iron, in the customer words.' },
    { key: 'customer_notes', label_en: 'Customer instructions', label_ar: 'تعليمات العميل', required: false, max: 600, hint_en: 'What the customer asked for in their own words.' },
    // What the price is built from. The designer records them, because guessing how
    // much fabric a piece takes is how a quote turns into a loss.
    { key: 'fabric_metres', label_en: 'Fabric needed (metres)', label_ar: 'القماش المطلوب (متر)', required: false, max: 8, hint_en: 'For example 1.6' },
    { key: 'printing', label_en: 'Printing', label_ar: 'الطباعة', required: false, max: 16, hint_en: 'none, screen or dtf' },
    { key: 'design_fee', label_en: 'Design fee (EGP)', label_ar: 'أجر التصميم (جنيه)', required: false, max: 10, hint_en: 'What the design work is worth, 0 if included' }
];

const COMPLEXITY = ['simple', 'moderate', 'complex'];

// A specification is written for one garment, and the garment has to match the
// listing it belongs to. Anything else would let a t-shirt spec ride on a dress.
function validateSpec(body) {
    const errors = [];
    const values = {};
    for (const field of SPEC_FIELDS) {
        const raw = body && body[field.key] !== undefined && body[field.key] !== null ? String(body[field.key]).trim() : '';
        if (raw.length > field.max) {
            errors.push(field.label_en + ' is too long (max ' + field.max + ' characters)');
            continue;
        }
        if (field.required && raw.length === 0) {
            errors.push(field.label_en + ' is required');
            continue;
        }
        if (raw.length > 0) values[field.key] = raw;
    }
    if (values.complexity && !COMPLEXITY.includes(values.complexity.toLowerCase())) {
        errors.push('Production complexity must be simple, moderate or complex');
    }
    if (values.complexity) values.complexity = values.complexity.toLowerCase();

    if (values.fabric_metres !== undefined) {
        const metres = Number(values.fabric_metres);
        if (!Number.isFinite(metres) || metres <= 0 || metres > 50) errors.push('Fabric needed must be a number of metres between 0 and 50.');
        else values.fabric_metres = String(metres);
    }
    if (values.printing !== undefined) {
        const printing = values.printing.toLowerCase();
        if (!['none', 'screen', 'dtf'].includes(printing)) errors.push('Printing must be none, screen or dtf.');
        else values.printing = printing;
    }
    if (values.design_fee !== undefined) {
        const fee = Number(values.design_fee);
        if (!Number.isFinite(fee) || fee < 0 || fee > 100000) errors.push('Design fee must be a number of pounds.');
        else values.design_fee = String(Math.round(fee * 100) / 100);
    }

    // The material is chosen from the library rather than typed, so the order can say
    // exactly which fabric was agreed. A free-text fabric stays allowed for anything
    // the library does not hold yet.
    const materialRaw = body && body.material_id !== undefined && body.material_id !== null ? String(body.material_id).trim() : '';
    if (materialRaw !== '') {
        const materialId = Number(materialRaw);
        if (!Number.isInteger(materialId) || materialId <= 0) {
            errors.push('Choose a material from the library, or leave it empty.');
        } else {
            values.material_id = materialId;
        }
    }
    return { errors: errors, values: values };
}

// What is still missing, so the page can say it before the designer tries to
// publish rather than after.
function missingFields(values) {
    return SPEC_FIELDS
        .filter((field) => field.required && (!values || !values[field.key]))
        .map((field) => field.key);
}

// Versions are the count of saved specifications. The first save is version 1,
// which is what a designer expects to see on their own screen.
function nextVersion(current) {
    const number = Number(current);
    return (Number.isFinite(number) && number > 0 ? Math.floor(number) : 0) + 1;
}

// The approval a production item needs is an approval of the exact version it was
// ordered against. A newer specification does not silently replace an approved one.
function approvalMatches(specVersion, approvedVersion) {
    return Number(specVersion) > 0 && Number(specVersion) === Number(approvedVersion);
}

// A feasibility checklist reads the specification the way a pattern maker would and
// raises what they would ask about. Every item is a suggestion with a reason attached,
// for the designer to confirm or dismiss. None of it is a verdict on the garment, and
// none of it blocks a version: the customer's approval does that.
const CLOSURE_WORDS = /(button|zip|zipper|fly|closure|tie|lace|hook|press stud|snap|velcro)/i;
const NEEDS_CLOSURE = ['shirt', 'trousers', 'dress'];
const EYE_WORDS = /(bead|embroider|pleat|asymmetric|drape|ruche|smock|quilt|panel|gather|hand[- ]?finish)/i;

function feasibilitySuggestions(values, garmentType) {
    const v = values || {};
    const text = (key) => String(v[key] === undefined || v[key] === null ? '' : v[key]).trim();
    const out = [];
    const add = (key, title, why, field) => out.push({ key, title, why, field });

    const fabric = text('fabric');
    if (!fabric) add('missing_fabric', 'No fabric named', 'A workshop cannot cut without knowing the fabric.', 'fabric');
    else if (!/[0-9]/.test(fabric)) add('fabric_detail', 'Fabric has no weight or composition', 'A name alone leaves the weight open, and weight changes how a piece hangs.', 'fabric');

    const construction = text('construction');
    if (!construction) add('construction_missing', 'Construction is empty', 'Seams, pockets and lining are what a pattern maker works from.', 'construction');
    else if (construction.length < 40) add('construction_thin', 'Construction is very short', 'Short enough that the workshop would have to guess at the details.', 'construction');

    if (NEEDS_CLOSURE.includes(String(garmentType || '')) && construction && !CLOSURE_WORDS.test(construction)) {
        add('closures_unclear', 'Closures are not described', 'This garment usually closes somehow, and the construction does not say how.', 'construction');
    }
    if (!text('finishing')) add('finishing_missing', 'Stitching and finishing are empty', 'Stitch type and topstitching decide how the piece looks up close.', 'finishing');
    if (!text('fabric_metres')) add('fabric_quantity', 'Fabric quantity is not recorded', 'Without it the price is a guess rather than a calculation.', 'fabric_metres');

    const eye = [construction, text('finishing'), text('fit_notes')].join(' ');
    if (String(v.complexity || '').toLowerCase() === 'complex' || EYE_WORDS.test(eye)) {
        add('designer_eye', 'This needs a designer to look at it', 'The notes point at work that is easier to judge in a conversation than in a form.', 'construction');
    }
    return out;
}

// A reference view is a picture the designer worked from. It is not a promise that the
// front and the back describe one physical garment, and the page says so.
function referenceViews(spec) {
    const front = spec && spec.reference_front_url ? String(spec.reference_front_url) : null;
    const back = spec && spec.reference_back_url ? String(spec.reference_back_url) : null;
    return {
        front: front,
        back: back,
        note: 'Reference views: pictures the designer worked from. They are not a promise that the front and the back show the same physical garment.'
    };
}

module.exports = {
    GARMENT_TYPES,
    SPEC_FIELDS,
    feasibilitySuggestions,
    referenceViews,
    COMPLEXITY,
    validateSpec,
    missingFields,
    nextVersion,
    approvalMatches
};
