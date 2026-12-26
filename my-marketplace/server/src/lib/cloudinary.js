import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';

export function cloudinaryConfig(env = process.env) {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

export function cloudinaryStorage(config) {
  const cloud = encodeURIComponent(config.cloudName);
  const api = `https://api.cloudinary.com/v1_1/${cloud}`;
  async function request(action, parameters, file, resource = 'image') {
    try {
      const fields = { ...parameters, timestamp: Math.floor(Date.now() / 1000), type: resource === 'raw' ? 'authenticated' : 'upload' };
      const signingValue = Object.keys(fields).sort().map((key) => `${key}=${fields[key]}`).join('&');
      const signature = crypto.createHash('sha256').update(signingValue + config.apiSecret).digest('hex');
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
      body.set('api_key', config.apiKey);
      body.set('signature', signature);
      if (file) body.set('file', new Blob([file.buffer], { type: file.mimetype }), file.filename);
      const response = await fetch(`${api}/${resource}/${action}`, {
        method: 'POST', body, signal: AbortSignal.timeout(30_000), redirect: 'error',
      });
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      // Do not propagate provider responses, request objects or credentials into logs.
      throw new Error('Cloudinary storage request failed');
    }
  }
  function isDocument(result, publicId) {
    return result.public_id === publicId && result.resource_type === 'raw' && result.type === 'authenticated';
  }

  return {
    // Raw assets preserve the exact bytes (including PDFs) and the extension in the ID.
    async uploadDocument(file, publicId, context) {
      let result;
      try {
        result = await request('upload', { public_id: publicId, overwrite: false, context }, file, 'raw');
        if (!isDocument(result, publicId) || result.existing || result.bytes !== file.buffer.length) throw new Error();
      } catch {
        // The provider may have stored the asset before the response failed.
        if (!result?.existing) {
          await request('destroy', { public_id: publicId, invalidate: true }, null, 'raw').catch(() => {});
        }
        throw Object.assign(new Error('Private document upload failed. Please retry.'), { status: 502 });
      }
    },
    async documentContext(publicId) {
      try {
        const credentials = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64');
        const response = await fetch(`${api}/resources/raw/authenticated/${encodeURIComponent(publicId)}?context=true`, {
          headers: { Authorization: `Basic ${credentials}` }, signal: AbortSignal.timeout(15000), redirect: 'error',
        });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!isDocument(result, publicId)) throw new Error();
        return result.context?.custom;
      } catch {
        throw Object.assign(new Error('Private document verification failed'), { status: 502 });
      }
    },
    async downloadDocument(publicId) {
      // Keep the signed delivery URL inside the server, including on provider errors.
      try {
        const signature = crypto.createHash('sha256').update(publicId + config.apiSecret).digest('base64url').slice(0, 8);
        const response = await fetch(`https://res.cloudinary.com/${cloud}/raw/authenticated/s--${signature}--/${publicId}`, {
          signal: AbortSignal.timeout(30000), redirect: 'error',
        });
        if (response.status === 404) return null;
        if (response.status !== 200) throw new Error();
        return Buffer.from(await response.arrayBuffer());
      } catch {
        throw Object.assign(new Error('Private document download failed'), { status: 502 });
      }
    },
    async upload(file, publicId) {
      const result = await request('upload', { public_id: publicId, overwrite: false }, file);
      if (result.public_id !== publicId || typeof result.secure_url !== 'string' || !result.secure_url.startsWith('https://')) {
        throw new Error('Invalid Cloudinary upload response');
      }
      return result.secure_url;
    },
    async destroy(publicId) {
      const result = await request('destroy', { public_id: publicId, invalidate: true });
      if (!['ok', 'not found'].includes(result.result)) throw new Error('Cloudinary deletion failed');
    },
  };
}
