import crypto from 'node:crypto';
import process from 'node:process';

export function cloudinaryConfig(env = process.env) {
  const cloudName = env.CLOUDINARY_CLOUD_NAME;
  const apiKey = env.CLOUDINARY_API_KEY;
  const apiSecret = env.CLOUDINARY_API_SECRET;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

// Only public listing photos use this adapter. Documents always stay private on disk.
export function cloudinaryStorage(config) {
  async function request(action, parameters, file) {
    try {
      const fields = { ...parameters, timestamp: Math.floor(Date.now() / 1000), type: 'upload' };
      const signingValue = Object.keys(fields).sort().map((key) => `${key}=${fields[key]}`).join('&');
      const signature = crypto.createHash('sha256').update(signingValue + config.apiSecret).digest('hex');
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
      body.set('api_key', config.apiKey);
      body.set('signature', signature);
      if (file) body.set('file', new Blob([file.buffer], { type: file.mimetype }), file.filename);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/${action}`, {
        method: 'POST', body, signal: AbortSignal.timeout(30_000), redirect: 'error',
      });
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      // Do not propagate provider responses, request objects or credentials into logs.
      throw new Error('Cloudinary storage request failed');
    }
  }
  return {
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
