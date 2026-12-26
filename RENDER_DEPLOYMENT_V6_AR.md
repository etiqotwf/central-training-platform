# إعداد النشر على Render – V6

## إعدادات الخدمة الحالية
- Runtime: Node
- Build Command: `npm ci`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Node.js: `22.22.0` عبر ملف `.node-version`

## متغيرات البيئة المطلوبة
احتفظ بالقيم الحالية في Render ولا تستبدلها بقيم تجريبية. تأكد من وجود:
- `NODE_ENV=production`
- `SESSION_SECRET` بطول 32 حرفًا عشوائيًا على الأقل
- جميع متغيرات Google Sheets / Apps Script / التشفير المستخدمة حاليًا في الخدمة.

لا تضع أسرارًا أو ملفات Service Account داخل GitHub أو ملف ZIP.

## ملاحظة مهمة عن الخطأ Internal System Error
الرسالة `Exited with status 1 because of an internal system error. Our team has been notified.` تصدر من منصة Render ولا تحدد خطأ في التطبيق. ملف `render.yaml` يثبت أوامر البناء والتشغيل وفحص الصحة، لكنه لا يستطيع إصلاح عطل داخلي في Render. إذا تكرر الخطأ مع ظهور أن التطبيق بدأ الاستماع للمنفذ، احتفظ بمعرّف النشر والوقت واطلب من دعم Render فحصه.

## تحديث الخدمة الموجودة
في Render Dashboard افتح Settings وتأكد من أوامر البناء والتشغيل ومسار Health Check أعلاه. لا تُنشئ خدمة جديدة ولا تغيّر متغيرات Google أو قواعد البيانات. بعد ذلك نفّذ Manual Deploy مرة واحدة.
