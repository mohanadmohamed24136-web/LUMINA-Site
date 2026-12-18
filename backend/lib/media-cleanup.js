// Deleting the file, not only the row.
//
// Every uploaded image on LUMINA goes to Cloudinary (or, on a local run, to
// backend/uploads). Deleting the database row used to leave the file in the
// account forever, so "the photo is removed" was not true. These helpers take the
// stored URL apart, work out the public id Cloudinary needs, and destroy it.
//
// Destroying is best effort and never throws into a request: an image that could
// not be removed is logged with its public id so it can be removed by hand, and
// the row that pointed at it is still gone.

const path = require('path');
const fs = require('fs');
const cloudinary = require('cloudinary').v2;

let configured = false;
function configure() {
    if (configured) return;
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET
    });
    configured = true;
}

// A Cloudinary delivery URL looks like
//   https://res.cloudinary.com/<cloud>/image/upload/v1699999999/lumina_uploads/abc.jpg
//   https://res.cloudinary.com/<cloud>/image/upload/c_fill,w_1000/lumina_uploads/abc.jpg
// The public id is everything after the transformation and version segments,
// without the file extension. A local /uploads path has no public id.
function publicIdFromUrl(url) {
    if (typeof url !== 'string' || url === '') return null;
    if (url.indexOf('res.cloudinary.com') === -1) return null;
    const clean = url.split('?')[0].split('#')[0];
    const marker = '/upload/';
    const at = clean.indexOf(marker);
    if (at === -1) return null;
    const head = clean.slice(0, at).split('/');
    // .../<cloud>/<resource type>/upload/...  — image, video or raw.
    const resourceType = head.length >= 2 ? head[head.length - 1] : 'image';
    const segments = clean.slice(at + marker.length).split('/').filter(Boolean);
    let index = 0;
    while (index < segments.length - 1) {
        const segment = segments[index];
        const isVersion = /^v\d+$/.test(segment);
        // A transformation segment is short flags joined by commas (c_fill,w_1000,
        // f_auto,q_auto). Folders keep their full name, so "lumina_uploads" is not
        // mistaken for one.
        const isTransformation = /^[a-z]{1,3}_[^/]*$/.test(segment) && (segment.indexOf(',') !== -1 || segment.indexOf('_') !== -1);
        if (!isVersion && !isTransformation) break;
        index += 1;
    }
    const rest = segments.slice(index).join('/');
    if (!rest) return null;
    const dot = rest.lastIndexOf('.');
    const publicId = dot > 0 ? rest.slice(0, dot) : rest;
    return { publicId: publicId, resourceType: /^(image|video|raw)$/.test(resourceType) ? resourceType : 'image' };
}

function localPathFromUrl(url) {
    if (typeof url !== 'string' || !url.startsWith('/uploads/')) return null;
    const name = path.basename(url);
    if (!name || name.indexOf('..') !== -1) return null;
    return path.join(__dirname, '..', 'uploads', name);
}

// Removes one stored file. Resolves to true when it is gone, false when there was
// nothing to remove or it could not be removed.
async function destroyUrl(url) {
    const local = localPathFromUrl(url);
    if (local) {
        try {
            fs.unlinkSync(local);
            return true;
        } catch (err) {
            if (err && err.code === 'ENOENT') return true;
            console.error('Could not delete the local upload ' + path.basename(local) + ':', err.message);
            return false;
        }
    }
    const target = publicIdFromUrl(url);
    if (!target) return false;
    if (!process.env.CLOUDINARY_CLOUD_NAME) return false;
    configure();
    try {
        await cloudinary.uploader.destroy(target.publicId, { resource_type: target.resourceType, invalidate: true });
        return true;
    } catch (err) {
        console.error('Could not delete the stored image ' + target.publicId + ':', err && err.message);
        return false;
    }
}

// Many at once, counting only the ones that went.
async function destroyAll(urls) {
    let removed = 0;
    for (const url of urls || []) {
        if (await destroyUrl(url)) removed += 1;
    }
    return removed;
}

// Every image URL stored on a product row: the primary and the JSON list.
function productImageUrls(row) {
    const urls = [];
    if (!row) return urls;
    if (typeof row.img === 'string' && row.img) urls.push(row.img);
    let list = row.images;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch (err) { list = null; }
    }
    if (Array.isArray(list)) {
        for (const item of list) {
            if (typeof item === 'string' && item && urls.indexOf(item) === -1) urls.push(item);
        }
    }
    return urls;
}

module.exports = { destroyUrl, destroyAll, publicIdFromUrl, productImageUrls };
