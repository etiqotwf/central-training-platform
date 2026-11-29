'use strict';

const crypto = require('node:crypto');

function config() {
  return {
    url: String(process.env.KNOWLEDGE_SCRIPT_URL || '').trim(),
    secret: String(process.env.KNOWLEDGE_BRIDGE_SECRET || '')
  };
}

function configured() {
  const c = config();
  return Boolean(c.url && c.secret);
}

async function call(action, data = {}, requestId = crypto.randomUUID()) {
  const c = config();
  if (!c.url || !c.secret) {
    throw new Error('أضف KNOWLEDGE_SCRIPT_URL وKNOWLEDGE_BRIDGE_SECRET لربط تخزين مكتبة المعرفة.');
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(c.url)) {
    throw new Error('KNOWLEDGE_SCRIPT_URL يجب أن يكون رابط نشر Google Apps Script وينتهي بـ /exec.');
  }

  const payload = JSON.stringify({ action, ...data, requestId, timestamp: Date.now() });
  const signature = crypto.createHmac('sha256', c.secret).update(payload).digest('base64');
  const response = await fetch(c.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, signature }),
    redirect: 'follow',
    signal: AbortSignal.timeout(90000)
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('استجابة سكريبت مكتبة المعرفة غير صحيحة. راجع نشر Web App ورابط /exec.');
  }
  if (!response.ok || !result.success) throw new Error(result.error || 'فشلت عملية تخزين مكتبة المعرفة.');
  return result;
}

async function upload(name, mime, base64) {
  const bytes = Buffer.from(String(base64 || ''), 'base64');
  if (!bytes.length || bytes.length > 100 * 1024 * 1024) throw new Error('الحد الأقصى لمكتبة المعرفة 100 ميجابايت.');
  // الملفات الصغيرة تستمر عبر المسار الحالي. الملفات الكبيرة تستخدم Drive resumable upload
  // بحيث لا تمر كتلة 100MB داخل طلب Apps Script واحد.
  if (bytes.length <= 8 * 1024 * 1024) {
    const result = await call('knowledgeUpload', { name, mime, base64 });
    return { id: result.id, url: result.url };
  }
  const session = await call('knowledgeCreateUploadSession', { name, mime, size: bytes.length });
  const uploadUrl = String(session.uploadUrl || '');
  let parsed;
  try { parsed = new URL(uploadUrl); } catch { throw new Error('لم يرجع Google Drive رابط جلسة رفع صالحاً.'); }
  if (parsed.protocol !== 'https:' || !/(^|\.)googleapis\.com$/.test(parsed.hostname)) throw new Error('رابط جلسة Google Drive غير صالح.');
  const chunkSize = 8 * 1024 * 1024;
  let offset = 0;
  while (offset < bytes.length) {
    const endExclusive = Math.min(offset + chunkSize, bytes.length);
    const chunk = bytes.subarray(offset, endExclusive);
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': mime || 'application/octet-stream',
        'Content-Length': String(chunk.length),
        'Content-Range': `bytes ${offset}-${endExclusive - 1}/${bytes.length}`
      },
      body: chunk,
      signal: AbortSignal.timeout(180000)
    });
    if (response.status === 308) { offset = endExclusive; continue; }
    if (response.status === 200 || response.status === 201) {
      const file = await response.json();
      if (!file.id) throw new Error('اكتمل الرفع دون استلام معرّف الملف من Google Drive.');
      return { id: file.id, url: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view` };
    }
    const detail = (await response.text().catch(() => '')).slice(0, 500);
    throw new Error(`فشل رفع مكتبة المعرفة إلى Google Drive (HTTP ${response.status}): ${detail}`);
  }
  throw new Error('انتهى الرفع دون تأكيد نهائي من Google Drive.');
}

async function download(id) {
  const access = await call('knowledgeFileAccess', { id });
  if (Number(access.size) <= 8 * 1024 * 1024) {
    const result = await call('knowledgeDownload', { id });
    return { bytes: Buffer.from(result.base64, 'base64'), mime: result.mime, name: result.name };
  }
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {
    headers: { Authorization: `Bearer ${access.accessToken}` },
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error(`تعذر تنزيل ملف المعرفة من Google Drive (HTTP ${response.status}).`);
  return { bytes: Buffer.from(await response.arrayBuffer()), mime: access.mime, name: access.name };
}


async function remove(id) {
  return call('knowledgeDelete', { id });
}

module.exports = { configured, call, upload, download, remove };
