const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const media = require('../backend/lib/media-cleanup');

test('a stored image URL gives up the public id Cloudinary needs', () => {
    assert.deepEqual(
        media.publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/v1699999999/lumina_uploads/abc123.jpg'),
        { publicId: 'lumina_uploads/abc123', resourceType: 'image' }
    );
    assert.deepEqual(
        media.publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/c_fill,w_1000/lumina_uploads/abc123.png'),
        { publicId: 'lumina_uploads/abc123', resourceType: 'image' }
    );
    assert.deepEqual(
        media.publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/lumina_ai/xyz.webp?x=1'),
        { publicId: 'lumina_ai/xyz', resourceType: 'image' }
    );
});

test('a folder name that starts with a short prefix is a folder, not a transformation', () => {
    // "lumina_uploads" begins with more than three letters before its underscore.
    assert.deepEqual(
        media.publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/lumina_uploads/abc.jpg'),
        { publicId: 'lumina_uploads/abc', resourceType: 'image' }
    );
});

test('a URL that is not ours has no public id, so nothing is destroyed by accident', () => {
    assert.equal(media.publicIdFromUrl('https://example.com/lumina_uploads/abc.jpg'), null);
    assert.equal(media.publicIdFromUrl('/uploads/123-456.jpg'), null);
    assert.equal(media.publicIdFromUrl(''), null);
    assert.equal(media.publicIdFromUrl(null), null);
    assert.equal(media.publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/'), null);
});

test('a local upload is deleted by name, and a traversal cannot reach outside the folder', async () => {
    assert.equal(media.publicIdFromUrl('/uploads/1-2.jpg'), null);
    const outside = path.join(__dirname, '..', 'package.json');
    await media.destroyUrl('/uploads/../package.json');
    assert.equal(fs.existsSync(outside), true, 'a path with .. must not delete a file outside uploads');
});

test('every image a product row holds is found, whatever shape the list is in', () => {
    assert.deepEqual(
        media.productImageUrls({ img: 'a.jpg', images: JSON.stringify(['a.jpg', 'b.jpg']) }),
        ['a.jpg', 'b.jpg']
    );
    assert.deepEqual(media.productImageUrls({ img: 'only.jpg', images: null }), ['only.jpg']);
    assert.deepEqual(media.productImageUrls({ img: 'x.jpg', images: 'not json' }), ['x.jpg']);
    assert.deepEqual(media.productImageUrls(null), []);
});
