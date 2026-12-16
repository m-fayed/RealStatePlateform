import { messageTranslations as messages } from './message-dictionaries.js';


export function requestLanguage(header = '') {
  const choices = String(header).split(',').map((part) => {
    const [tag, quality] = part.trim().toLowerCase().split(';');
    return { language: tag.split('-')[0], quality: quality ? Number(quality.trim().replace('q=', '')) : 1 };
  }).filter(({ language, quality }) => ['en', 'ar'].includes(language) && quality > 0)
    .sort((a, b) => b.quality - a.quality);
  return choices[0]?.language || 'en';
}

const dynamicMessages = [
  [/^Account was rejected: ([\s\S]*)$/, (reason) => [`Account was rejected: ${reason}`, `تم رفض الحساب: ${reason}`]],
  [/^Cannot approve broker with status "(.*)"$/, (status) => [`Cannot approve broker with status "${status}"`, `لا يمكن قبول المسوق بهذه الحالة: ${statusLabel(status)}`]],
  [/^Cannot reject broker with status "(.*)"$/, (status) => [`Cannot reject broker with status "${status}"`, `لا يمكن رفض المسوق بهذه الحالة: ${statusLabel(status)}`]],
  [/^Cannot (approve|reject) a transaction that is "(.*)"$/, (action, status) => [`Cannot ${action} a transaction that is "${status}"`, `لا يمكن ${action === 'approve' ? 'قبول' : 'رفض'} عملية بهذه الحالة: ${statusLabel(status)}`]],
  [/^Only (.*) brokers can transition to (.*)$/, (previous, status) => [`Only ${previous} brokers can transition to ${status}`, `يمكن تغيير حالة المسوق فقط من ${statusLabel(previous)} إلى ${statusLabel(status)}`]],
  [/^Manual payment method "(.*)" is unavailable because its account is not configured\.$/, (method) => [`Manual payment method "${method}" is unavailable because its account is not configured.`, `وسيلة الدفع ${method === 'instapay' ? 'إنستاباي' : 'فودافون كاش'} غير متاحة لأن حسابها لم يتم إعداده.`]],
  [/^تمت إضافة (\d+) رصيد إعلانات بنجاح\.$/, (count) => [`Added ${new Intl.NumberFormat('en-US').format(count)} listing credits successfully.`, `تمت إضافة ${new Intl.NumberFormat('ar-EG').format(count)} رصيد إعلانات بنجاح.`]],
];

function statusLabel(status) {
  return ({ pending: 'قيد المراجعة', active: 'نشط', approved: 'مقبول', rejected: 'مرفوض', suspended: 'موقوف', completed: 'مكتمل' })[status] || status;
}

export function localizeMessage(message, language = 'en') {
  if (typeof message !== 'string') return message;
  const index = language === 'ar' ? 1 : 0;
  if (message === 'تم استلام طلب الدفع. سيُضاف الرصيد بعد مراجعة الإدارة للتحويل.') {
    message = 'Payment request received. Credits will be added after our team reviews the transfer.';
  }
  if (messages[message]) return index ? messages[message] : message;
  for (const [pattern, render] of dynamicMessages) {
    const match = message.match(pattern);
    if (match) return render(...match.slice(1))[index];
  }
  const parts = message.split(', ');
  if (parts.length > 1 && parts.every((part) => messages[part])) {
    return index ? parts.map((part) => messages[part]).join('، ') : message;
  }
  // Zod generates messages for several schemas. Keep validation logic and response shapes intact.
  if (/(?:Too small:|Too big:|Invalid input:|Invalid option:|Invalid string:|^Invalid)/.test(message)) {
    return index ? messages['Please check your input and try again.'] : 'Please check your input and try again.';
  }
  return index ? messages['Server error'] : message;
}

export function localizeResponses(req, res, next) {
  const language = requestLanguage(req.headers['accept-language']);
  const json = res.json;
  res.json = function (body) {
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      body = { ...body };
      for (const key of ['message', 'error']) {
        if (typeof body[key] === 'string') body[key] = localizeMessage(body[key], language);
      }
    }
    return json.call(this, body);
  };
  next();
}
