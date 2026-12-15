export default function Privacy() {
  return (
    <div className="page-container page-section" dir="rtl">
      <article className="card mx-auto max-w-3xl p-6 sm:p-10">
        <h1 className="heading-page">سياسة الخصوصية</h1>
        <p className="mt-4 text-meta">تشرح هذه السياسة البيانات التي تستخدمها منصة عقاري وأسباب استخدامها.</p>

        <div className="mt-8 space-y-6 text-sm leading-8 text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="heading-section">البيانات التي نجمعها</h2>
            <p className="mt-2">قد نجمع الاسم ورقم الهاتف والبريد الإلكتروني وكلمة المرور المشفرة، وبيانات الحساب والإعلانات والمحادثات. ويقدم المسوق صورة الرخصة ورقمها عند التسجيل، وقد يرفع المستخدم إيصال التحويل عند طلب شحن الرصيد.</p>
          </section>
          <section>
            <h2 className="heading-section">كيف نستخدم البيانات</h2>
            <p className="mt-2">نستخدم البيانات لإنشاء الحسابات وتسجيل الدخول ومراجعة طلبات المسوقين والإعلانات، وتشغيل المحادثات، والتحقق يدوياً من طلبات الدفع وإدارة الرصيد، وحماية الخدمة ومعالجة المشكلات.</p>
          </section>
          <section>
            <h2 className="heading-section">المستندات والخصوصية</h2>
            <p className="mt-2">صور الرخص والإيصالات ملفات خاصة، وليست معروضة للعامة. يقتصر الوصول إليها على صاحب الحساب وإدارة المنصة المخولة بمراجعتها. قد تظهر معلومات الملف الشخصي والإعلان التي يختار المسوق عرضها للزوار.</p>
          </section>
          <section>
            <h2 className="heading-section">مشاركة البيانات</h2>
            <p className="mt-2">لا نبيع البيانات الشخصية. نستخدمها لتقديم وظائف المنصة ومراجعة الطلبات، وقد نعالجها عبر مزودي البنية التقنية اللازمة لتشغيل الخدمة أو نكشفها إذا ألزمنا القانون بذلك.</p>
          </section>
        </div>
      </article>
    </div>
  );
}
