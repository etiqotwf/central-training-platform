# Central Training Platform — Render deployment

## اسم التطبيق
تم توحيد اسم التطبيق الظاهر في عنوان المتصفح وبيانات PWA وبيانات الحزمة إلى **Central Training Platform**.

## عنوان سجل Deploy في Render
النص `Update British Institute Project` الظاهر أعلى صفحة تفاصيل Deploy هو عنوان/رسالة الـ Git commit الذي أنشأ عملية النشر، وليس عنوان التطبيق الذي يرسله `server.js` أو `package.json`. لا يمكن تغيير رسالة Commit قديم من ملفات المشروع. لكي يظهر الاسم المطلوب في عملية النشر التالية، استخدم رسالة Commit جديدة مثل:

`Central Training Platform: performance intelligence and deterministic knowledge search`

إذا كان المقصود اسم الخدمة نفسها في Render، غيّره من **Render Dashboard → الخدمة → Settings → Name** إلى `central-training-platform`. اسم الخدمة الظاهر في breadcrumb بالصورة يبدو بالفعل `central-training-platform`.

## تحديث جسر حذف مكتبة المعرفة
إذا كانت المكتبة تستخدم `KNOWLEDGE_SCRIPT_URL`، افتح مشروع Google Apps Script المرتبط، حدّث محتواه من `apps-script/KnowledgeLibraryBridge.gs`، ثم أنشئ Deploy جديد من نوع Web App وحدّث نسخة النشر الحالية. هذا يضيف إجراء `knowledgeDelete` الذي ينقل الملف الأصلي إلى سلة مهملات مجلد المعرفة. لا تحذف بيانات السكريبت أو المجلد.
