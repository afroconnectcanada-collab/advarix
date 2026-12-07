/**
 * File storage: Cloudflare R2 (S3-compatible) when configured, otherwise Base44's
 * built-in file storage. R2 is needed for uploads over ~45 MB and for keeping
 * exported videos (the render service deletes its copies after 24 hours).
 *
 * Secrets: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL
 */
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const get = (k) => Deno.env.get(k) || '';

export function r2Configured() {
  return !!(get('R2_ACCOUNT_ID') && get('R2_ACCESS_KEY_ID') && get('R2_SECRET_ACCESS_KEY') && get('R2_BUCKET') && get('R2_PUBLIC_BASE_URL'));
}

function client() {
  return new AwsClient({ accessKeyId: get('R2_ACCESS_KEY_ID'), secretAccessKey: get('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });
}

function objectUrl(key) {
  return `https://${get('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${get('R2_BUCKET')}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export function publicUrl(key) {
  return `${get('R2_PUBLIC_BASE_URL').replace(/\/$/, '')}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export function safeName(name) {
  return (name || 'file').replace(/[^\w.-]+/g, '_').slice(-80);
}

export function newKey(prefix, userId, filename) {
  return `${prefix}/${userId}/${crypto.randomUUID()}-${safeName(filename)}`;
}

/** A link the browser can PUT a file to directly (valid 1 hour). */
export async function presignPut(key) {
  const url = new URL(objectUrl(key));
  url.searchParams.set('X-Amz-Expires', '3600');
  const signed = await client().sign(new Request(url, { method: 'PUT' }), { aws: { signQuery: true } });
  return signed.url;
}

/** Upload bytes/stream from the server. */
export async function putObject(key, body, contentType, contentLength) {
  const headers = { 'Content-Type': contentType || 'application/octet-stream', 'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD' };
  if (contentLength) headers['Content-Length'] = String(contentLength);
  const init = { method: 'PUT', headers, body };
  if (body instanceof ReadableStream) init.duplex = 'half';
  const res = await client().fetch(objectUrl(key), init);
  if (!res.ok) throw new Error(`R2 upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return publicUrl(key);
}

/** Delete every object under a prefix (used for "delete my data"). */
export async function deletePrefix(prefix) {
  if (!r2Configured()) return 0;
  let token = '';
  let count = 0;
  do {
    const u = new URL(`https://${get('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${get('R2_BUCKET')}`);
    u.searchParams.set('list-type', '2');
    u.searchParams.set('prefix', prefix);
    if (token) u.searchParams.set('continuation-token', token);
    const xml = await (await client().fetch(u)).text();
    const keys = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    for (const k of keys) {
      await client().fetch(objectUrl(k), { method: 'DELETE' });
      count++;
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]+)</) || [])[1] || '' : '';
  } while (token);
  return count;
}

/**
 * Store small generated files (voiceovers, stock images): R2 if set up,
 * otherwise Base44 file storage.
 */
export async function storeBytes(base44, userId, bytes, filename, contentType) {
  if (r2Configured()) return putObject(newKey('generated', userId, filename), bytes, contentType, bytes.byteLength);
  const file = new File([bytes], safeName(filename), { type: contentType });
  const res = await base44.asServiceRole.integrations.Core.UploadFile({ file });
  return res.file_url;
}
