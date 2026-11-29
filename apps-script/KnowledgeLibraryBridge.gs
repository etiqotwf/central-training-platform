
// Central Training Platform - Knowledge Library Drive Bridge
// Execute as: Me | Who has access: Anyone
//
// Script Properties:
// KNOWLEDGE_BRIDGE_SECRET
// KNOWLEDGE_FOLDER_ID

var KNOWLEDGE_MAX_FILE_BYTES = 100 * 1024 * 1024;
var KNOWLEDGE_SMALL_PAYLOAD_BYTES = 8 * 1024 * 1024;
var KNOWLEDGE_MAX_PAYLOAD_CHARS = 12000000;
// المجلد المعتمد حصرياً لمكتبة المعرفة. لا نعتمد على Script Property قديم
// قد يشير إلى مجلد/حساب آخر.
var KNOWLEDGE_FIXED_FOLDER_ID = '1RZj8hHu8-Xz7tzqH_lM7QSUmHVhh8B9T';

function doGet() {
  try {
    var folder = knowledgeFolder_();
    return knowledgeJson_({
      success: true,
      service: 'Central Training Platform - Knowledge Drive Bridge',
      folder: folder.getName(),
      folderId: folder.getId(),
      scriptId: ScriptApp.getScriptId(),
      executionAccount: Session.getEffectiveUser().getEmail()
    });
  } catch (error) {
    return knowledgeJson_({
      success: false,
      error: String(error && error.message || error)
    });
  }
}

function doPost(e) {
  var lock;

  try {
    var raw = e && e.postData && e.postData.contents
      ? e.postData.contents
      : '{}';

    var envelope = JSON.parse(raw);
    var props = PropertiesService.getScriptProperties();
    var secret = String(
      props.getProperty('KNOWLEDGE_BRIDGE_SECRET') || ''
    );

    if (secret.length < 32) {
      throw new Error(
        'Set KNOWLEDGE_BRIDGE_SECRET (32+ chars) in this Apps Script project.'
      );
    }

    if (
      typeof envelope.payload !== 'string' ||
      envelope.payload.length > KNOWLEDGE_MAX_PAYLOAD_CHARS
    ) {
      throw new Error('Invalid request or request is too large.');
    }

    var expected = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(
        envelope.payload,
        secret,
        Utilities.Charset.UTF_8
      )
    );

    var actual = String(envelope.signature || '');
    var different = actual.length ^ expected.length;

    for (var i = 0; i < expected.length; i++) {
      different |= expected.charCodeAt(i) ^
        (actual.charCodeAt(i) || 0);
    }

    if (different) {
      throw new Error('Invalid signature.');
    }

    var p = JSON.parse(envelope.payload);

    if (
      !p.requestId ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(p.requestId) ||
      Math.abs(Date.now() - Number(p.timestamp)) > 300000
    ) {
      throw new Error('Expired or invalid request.');
    }

    var folder = knowledgeFolder_();

    if (p.action === 'knowledgeHealth') {
      return knowledgeJson_({
        success: true, service: 'Central Training Platform Knowledge',
        folder: folder.getName(), folderId: folder.getId(),
        scriptId: ScriptApp.getScriptId(),
        executionAccount: Session.getEffectiveUser().getEmail()
      });
    }

    // جلسة رفع Resumable: Apps Script ينشئ الجلسة بهوية مالك النشر،
    // ثم ينقل خادم Central الملف مباشرة إلى Google على دفعات 8MB.
    if (p.action === 'knowledgeCreateUploadSession') {
      var uploadName = String(p.name || 'document').replace(/[\\/:*?"<>|]/g, '_').slice(0, 180);
      var uploadSize = Number(p.size || 0);
      if (!uploadName || !uploadSize || uploadSize > KNOWLEDGE_MAX_FILE_BYTES) throw new Error('الحد الأقصى لمكتبة المعرفة 100 ميجابايت.');
      var uploadMime = String(p.mime || 'application/octet-stream').slice(0, 150);
      var token = ScriptApp.getOAuthToken();
      var init = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, 'X-Upload-Content-Type': uploadMime, 'X-Upload-Content-Length': String(uploadSize) },
        payload: JSON.stringify({ name: uploadName, mimeType: uploadMime, parents: [folder.getId()] })
      });
      var initCode = init.getResponseCode();
      var initHeaders = init.getAllHeaders();
      var sessionUrl = initHeaders.Location || initHeaders.location || '';
      if (initCode < 200 || initCode >= 300 || !sessionUrl) throw new Error('تعذر إنشاء جلسة رفع Google Drive: ' + init.getContentText().slice(0, 500));
      return knowledgeJson_({ success: true, uploadUrl: String(sessionUrl), accessToken: token });
    }

    // منح الخادم تصريح تنزيل مؤقت للملفات الأكبر من 8MB بعد التحقق من المجلد.
    if (p.action === 'knowledgeFileAccess') {
      var accessId = String(p.id || '');
      if (!accessId) throw new Error('Missing file ID.');
      var accessFile = DriveApp.getFileById(accessId);
      var accessParents = accessFile.getParents(); var accessInside = false;
      while (accessParents.hasNext()) { if (accessParents.next().getId() === folder.getId()) { accessInside = true; break; } }
      if (!accessInside) throw new Error('File is outside the Knowledge folder.');
      return knowledgeJson_({ success: true, accessToken: ScriptApp.getOAuthToken(), id: accessId, name: accessFile.getName(), mime: accessFile.getMimeType(), size: accessFile.getSize() });
    }

    if (p.action === 'knowledgeDownload') {
      var fileId = String(p.id || '');

      if (!fileId) {
        throw new Error('Missing file ID.');
      }

      var file = DriveApp.getFileById(fileId);
      var parents = file.getParents();
      var inside = false;

      while (parents.hasNext()) {
        if (parents.next().getId() === folder.getId()) {
          inside = true;
          break;
        }
      }

      if (!inside) {
        throw new Error('File is outside the Knowledge folder.');
      }

      if (file.getSize() > KNOWLEDGE_SMALL_PAYLOAD_BYTES) {
        throw new Error('Large files must use the secure Drive download stream.');
      }

      return knowledgeJson_({
        success: true,
        name: file.getName(),
        mime: file.getMimeType(),
        base64: Utilities.base64Encode(file.getBlob().getBytes())
      });
    }

    if (p.action === 'knowledgeDelete') {
      var deleteId = String(p.id || '');
      if (!deleteId) throw new Error('Missing file ID.');
      var deleteFile = DriveApp.getFileById(deleteId);
      var deleteParents = deleteFile.getParents();
      var deleteInside = false;
      while (deleteParents.hasNext()) {
        if (deleteParents.next().getId() === folder.getId()) { deleteInside = true; break; }
      }
      if (!deleteInside) throw new Error('File is outside the Knowledge folder.');
      deleteFile.setTrashed(true);
      return knowledgeJson_({ success: true, deleted: true });
    }

    if (p.action !== 'knowledgeUpload') {
      throw new Error('Unknown Knowledge Bridge action.');
    }

    lock = LockService.getScriptLock();
    lock.waitLock(30000);

    var cache = CacheService.getScriptCache();
    var cacheKey = 'knowledge:' + p.requestId;
    var prior = cache.get(cacheKey);

    if (prior) {
      return knowledgeJson_(JSON.parse(prior));
    }

    var name = String(p.name || 'document')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 180);

    var allowed =
      /\.(doc|docx|xls|xlsx|ppt|pptx|pdf|txt|md|csv|rtf|odt|ods|odp|png|jpe?g|gif|webp|bmp|svg|zip|7z|rar|tar|gz|tgz|xz|bz2|msi|exe|msix|appx|dmg|pkg|deb|rpm|appimage|apk|jar|mp4|webm|mov|m4v)$/i;

    if (!allowed.test(name)) {
      throw new Error('Unsupported Knowledge file type.');
    }

    var base64 = String(p.base64 || '');

    if (!base64) {
      throw new Error('No file data received.');
    }

    var estimatedBytes = Math.floor(base64.length * 3 / 4);

    if (estimatedBytes > KNOWLEDGE_SMALL_PAYLOAD_BYTES + 3) {
      throw new Error('الملفات الأكبر من 8MB يجب رفعها عبر جلسة الرفع المباشر حتى 100MB.');
    }

    var bytes = Utilities.base64Decode(base64);

    if (
      !bytes.length ||
      bytes.length > KNOWLEDGE_SMALL_PAYLOAD_BYTES
    ) {
      throw new Error('الملفات الأكبر من 8MB يجب رفعها عبر جلسة الرفع المباشر حتى 100MB.');
    }

    var mime = String(
      p.mime || 'application/octet-stream'
    ).slice(0, 150);

    var saved = folder.createFile(
      Utilities.newBlob(bytes, mime, name)
    );

    var result = {
      success: true,
      id: saved.getId(),
      url: saved.getUrl(),
      name: saved.getName(),
      mime: saved.getMimeType(),
      size: saved.getSize()
    };

    cache.put(cacheKey, JSON.stringify(result), 21600);

    return knowledgeJson_(result);

  } catch (error) {
    return knowledgeJson_({
      success: false,
      error: String(error && error.message || error)
    });

  } finally {
    if (lock && lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

function knowledgeAuthorize() {
  var folder = knowledgeFolder_();
  folder.getName();
  DriveApp.getRootFolder().getName();
}

function knowledgeFolder_() {
  // المعرّف المؤكد من مالك المنصة هو المصدر الوحيد للحقيقة.
  // نقرأ الخاصية القديمة للتشخيص فقط ولا نسمح لها بتغيير وجهة الرفع.
  var configuredId = String(PropertiesService.getScriptProperties().getProperty('KNOWLEDGE_FOLDER_ID') || '').trim();
  if (configuredId && configuredId !== KNOWLEDGE_FIXED_FOLDER_ID) {
    console.warn('KNOWLEDGE_FOLDER_ID mismatch; fixed platform folder will be used.');
  }
  return DriveApp.getFolderById(KNOWLEDGE_FIXED_FOLDER_ID);
}


function diagnoseKnowledgeDestination() {
  var folder = knowledgeFolder_();
  var report = {
    service: 'Central Training Platform - Knowledge Library',
    executionAccount: Session.getEffectiveUser().getEmail(),
    folderName: folder.getName(),
    folderId: folder.getId(),
    folderUrl: folder.getUrl(),
    scriptId: ScriptApp.getScriptId()
  };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function knowledgeJson_(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
