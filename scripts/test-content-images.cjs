// Run with: node --test scripts/test-content-images.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function loadSource(path, dependencies = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const rules = loadSource('src/shared/lib/contentImage.ts');
const png = fs.readFileSync('public/assets/logo.png');
const makeFile = (bytes = png, type = 'image/png') => new File([bytes], 'photo.png', { type });

function fixture(options = {}) {
  const uploads = [], createdBuckets = [];
  const storage = {
    getBucket: async () => options.missingBucket ? { data: null, error: { statusCode: '404', message: 'Bucket not found' } } : { data: { public: true }, error: null },
    createBucket: async (name, config) => { createdBuckets.push({ name, config }); return { error: options.createError || null }; },
    from: (bucket) => ({
      upload: async (path, bytes, config) => { uploads.push({ bucket, path, bytes, config }); return { error: options.uploadError || null }; },
      getPublicUrl: (path) => ({ data: { publicUrl: `https://storage.example/${bucket}/${path}` } }),
    }),
  };
  const { POST } = loadSource('src/shared/api/contentImages.ts', {
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    '@core/auth/supabase-user': { getCurrentUserId: async () => options.anonymous ? null : 'owner-id' },
    '@core/api/supabase.admin': { getAdminSupabase: () => ({ storage }) },
    '@core/api/rateLimit': { rateLimitByIdentifier: async () => options.limited ? new Response(null, { status: 429 }) : null },
    '@shared/lib/contentImage': rules,
  });
  const request = (file = makeFile()) => {
    const body = new FormData();
    if (file !== null) body.append('image', file);
    return new Request('http://localhost/api/content-images', { method: 'POST', body });
  };
  return { POST, request, uploads, createdBuckets };
}

test('rejects anonymous and rate-limited uploads before touching storage', async () => {
  for (const [options, status] of [[{ anonymous: true }, 401], [{ limited: true }, 429]]) {
    const f = fixture(options);
    assert.equal((await f.POST(f.request())).status, status);
    assert.equal(f.uploads.length, 0);
  }
});

test('rejects absent, empty, oversized, unsupported and disguised files', async () => {
  for (const [file, status] of [[null, 400], [makeFile(new Uint8Array()), 400],
    [makeFile(new Uint8Array(rules.MAX_CONTENT_IMAGE_BYTES + 1)), 413],
    [makeFile('<svg></svg>', 'image/svg+xml'), 400], [makeFile('not an image'), 400]]) {
    const f = fixture();
    assert.equal((await f.POST(f.request(file))).status, status);
    assert.equal(f.uploads.length, 0);
  }
});

test('stores bytes under authenticated owner with a unique name and durable URL', async () => {
  const f = fixture();
  const first = await f.POST(f.request()), second = await f.POST(f.request());
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const { url } = await first.json();
  assert.match(url, /^https:\/\/storage.example\/content-images\/owner-id\/.+\.png$/);
  assert.notEqual(f.uploads[0].path, f.uploads[1].path);
  assert.deepEqual(Buffer.from(f.uploads[0].bytes), png);
  assert.equal(f.uploads[0].config.upsert, false);
  assert.equal(first.headers.get('cache-control'), 'no-store');
});

test('provisions the constrained image bucket on first use and handles creation races', async () => {
  for (const createError of [null, { statusCode: '409', message: 'Already exists' }]) {
    const f = fixture({ missingBucket: true, createError });
    assert.equal((await f.POST(f.request())).status, 201);
    assert.deepEqual(f.createdBuckets[0].config, {
      public: true, fileSizeLimit: rules.MAX_CONTENT_IMAGE_BYTES, allowedMimeTypes: rules.CONTENT_IMAGE_TYPES,
    });
  }
});

test('storage failure returns a retryable error without a success URL', async () => {
  const f = fixture({ uploadError: { message: 'Storage unavailable' } });
  const response = await f.POST(f.request());
  assert.equal(response.status, 500);
  assert.equal((await response.json()).url, undefined);
});

test('supports JPEG, PNG, WebP and GIF signatures and rejects MIME mismatches', () => {
  for (const [mime, signature, extension] of [
    ['image/jpeg', [255, 216, 255, 224], 'jpg'],
    ['image/png', [137, 80, 78, 71, 13, 10, 26, 10], 'png'],
    ['image/webp', [82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80], 'webp'],
    ['image/gif', [71, 73, 70, 56, 57, 97], 'gif'],
  ]) {
    assert.equal(rules.contentImageExtension(mime, Uint8Array.from(signature)), extension);
  }
  assert.equal(rules.contentImageExtension('image/jpeg', png), null);
});
