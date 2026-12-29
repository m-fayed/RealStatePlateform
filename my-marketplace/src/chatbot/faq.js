const policy = {
  en: 'Rejection keeps your credit reserved. You can edit and resubmit for free. Delete a rejected listing to get 1 credit back once, only if it cost a credit and was never approved, sold or rented. No refund while pending, even after resubmission. Listings published before this feature are not eligible.',
  ar: 'عند الرفض يظل الكريدت محجوزًا. تقدر تعدّل الإعلان وتبعته للمراجعة مجانًا. لو حذفت إعلانًا مرفوضًا يرجعلك كريدت واحد مرة واحدة فقط، بشرط أن يكون اتخصم عند النشر وألا يكون الإعلان اتقبل أو اتباع أو اتأجر قبل كده. مفيش استرداد أثناء المراجعة حتى بعد إعادة الإرسال. الإعلانات المنشورة قبل تفعيل الميزة غير مؤهلة للاسترداد.',
};

export const faq = {
  publishing: {
    ar: `نشر إعلان يتطلب حساب وسيط معتمد. افتح لوحة التحكم واختر إضافة إعلان جديد. أدخل بيانات العقار وأرسل الإعلان للمراجعة. إنشاء الإعلان يكلف رصيدًا واحدًا ولا يظهر قبل الموافقة. ${policy.ar}`,
    en: `Publishing requires an approved broker account. Open the dashboard, choose Add a new listing, enter the property details and submit for review. Creating a listing costs 1 credit. It goes public only after approval. ${policy.en}`,
  },
  credits: {
    ar: `من لوحة التحكم اختر شراء رصيد، ثم اختر الباقة وطريقة الدفع المتاحة: 5 أرصدة مقابل 50 جنيهًا، أو 10 مقابل 90 جنيهًا، أو 20 مقابل 150 جنيهًا. ${policy.ar}`,
    en: `Select Buy credits on the dashboard, then choose a package and an available payment method: 5 credits for 50 EGP, 10 for 90 EGP, or 20 for 150 EGP. ${policy.en}`,
  },
  welcome: {
    ar: 'يحصل الوسيط على 3 أرصدة ترحيبية مجانية مرة واحدة بعد الموافقة على حسابه.',
    en: 'Approved brokers receive 3 free welcome credits once, after account approval.',
  },
  registration: {
    ar: 'اختر التسجيل كوسيط، وأدخل بياناتك ورقم الترخيص وارفع صورة الرخصة أو ملف PDF. ارسل الطلب وانتظر مراجعة الإدارة للرخصة والموافقة على الحساب.',
    en: 'Register as a broker, enter your details and license number, and upload a license image or PDF. Submit the registration for license review and account approval.',
  },
  review: {
    ar: `تحت المراجعة تعني أن الإعلان الجديد أو التعديل ينتظر قرار الإدارة. لا يظهر الإعلان للزوار قبل الموافقة. تابع حالته من لوحة التحكم. ${policy.ar}`,
    en: `Under review means a new or edited listing is awaiting a decision. It is not public until approved. Check the listing status in your dashboard. ${policy.en}`,
  },
  editing: {
    ar: 'من إعلاناتي في لوحة التحكم اختر تعديل، ثم احفظ التغييرات. يرجع الإعلان للمراجعة من دون خصم رصيد إضافي.',
    en: 'In My listings on the dashboard, select Edit and save your changes. The listing goes back for review at no extra credit cost.',
  },
  boosts: {
    ar: 'اختر ترقية من لوحة التحكم. تصدّر البحث يكلف 30 رصيدًا لمدة 3 أيام أو 60 لمدة 7 أيام. الشارة تكلف 20 رصيدًا والترقية المميزة 80، وكل منهما لمدة 7 أيام. راجع التكلفة قبل التأكيد.',
    en: 'Choose Boost on the dashboard. Top of search costs 30 credits for 3 days or 60 for 7 days. A featured badge costs 20 credits and Premium costs 80, each for 7 days. Check the cost before confirming.',
  },
  contact: {
    ar: 'سجّل الدخول، ثم افتح صفحة الإعلان واختر التواصل عبر واتساب لمراسلة الوسيط مباشرة.',
    en: 'Sign in, open the listing and select Contact on WhatsApp to message the broker directly.',
  },
};

// Specific actions take priority over mentions of credit costs or registration.
const topics = [
  ['contact', /(?:contact|message|reach|talk to|call).*(?:agent|broker)|whatsapp|واتس ?اب|(?:اتواصل|اكلم|اراسل|التواصل|رقم).*(?:وسيط|سمسار|مسوق)/],
  ['welcome', /(?:free|welcome|bonus) credits?|credits? for free|ترحيب|(?:رصيد|ارصده|كريدت|اعلانات).*(?:مجاني|ببلاش)|(?:مجاني|ببلاش).*(?:رصيد|كريدت)/],
  ['boosts', /\bboost(?:s|ing)?\b|featured badge|top of search|ترقيه|ارقي|رقي اعلان|اميز|تمييز|ترويج|ارفع اعلان.*(?:فوق|البحث)/],
  ['registration', /\b(?:register|registration|sign up|licen[cs]e)\b|اسجل|تسجيل|رخصه|ترخيص|ابق[يى] وسيط/],
  ['review', /\b(?:pending|review|reviewed|approval|approved|rejected|listing status)\b|مراجعه|الموافقه|مرفوض|اترفض|حاله اعلان|اعلاني.*(?:مش ظاهر|معلق|مقبول)/],
  ['editing', /\b(?:edit|editing|update)\b|(?:change|modify).*listing|اعدل|تعديل|اغير.*اعلان/],
  ['publishing', /\bpublish(?:ing)?\b|(?:post|create|add|submit).*(?:ad\b|listing|property)|(?:انشر|نشر|انزل|اضيف|ارفع|اعمل|اضافه).*اعلان|اعلن عن/],
  ['credits', /\b(?:credits?|packages?)\b|كريد(?:ت|يت)|باقات|باقه|رصيد|ارصده/],
];

export function matchFaq(text) {
  return topics.find(([, pattern]) => pattern.test(text))?.[0];
}
