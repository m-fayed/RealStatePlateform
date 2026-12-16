import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestLanguage, localizeMessage, localizeResponses } from './lib/language.js';
import { messageTranslations } from './lib/message-dictionaries.js';

test('language negotiation supports Arabic and English and defaults to English', () => {
  for (const header of [undefined, '', 'fr', 'ar;q=0', 'fr,en-US;q=0.8']) assert.equal(requestLanguage(header), 'en');
  for (const header of ['ar', 'ar-EG', 'en;q=0.4,ar-EG;q=0.9']) assert.equal(requestLanguage(header), 'ar');
});

test('all fixed response messages have English and Arabic text', () => {
  for (const [english, arabic] of Object.entries(messageTranslations)) {
    assert.equal(localizeMessage(english, 'en'), english);
    assert.equal(localizeMessage(english, 'ar'), arabic);
  }
});

test('dynamic messages preserve user reasons and format credit counts', () => {
  assert.equal(localizeMessage('Account was rejected: Custom reason', 'ar'), 'تم رفض الحساب: Custom reason');
  assert.equal(localizeMessage('Cannot approve broker with status "pending"', 'ar'), 'لا يمكن قبول المسوق بهذه الحالة: قيد المراجعة');
  assert.equal(localizeMessage('تمت إضافة 10 رصيد إعلانات بنجاح.', 'en'), 'Added 10 listing credits successfully.');
  assert.ok(localizeMessage('تمت إضافة 10 رصيد إعلانات بنجاح.', 'ar').includes(new Intl.NumberFormat('ar-EG').format(10)));
});

test('legacy Arabic payment success defaults to English', () => {
  assert.equal(localizeMessage('تم استلام طلب الدفع. سيُضاف الرصيد بعد مراجعة الإدارة للتحويل.'), 'Payment request received. Credits will be added after our team reviews the transfer.');
});

test('generated validation messages are readable in both languages', () => {
  for (const message of ['title: Too small: expected string to have >=3 characters', 'Invalid input: expected string, received undefined']) {
    assert.equal(localizeMessage(message, 'en'), 'Please check your input and try again.');
    assert.equal(localizeMessage(message, 'ar'), messageTranslations['Please check your input and try again.']);
  }
});

test('response localization preserves status, response shape and chat message data', () => {
  let response;
  let continued = false;
  const res = { statusCode: 403, json(body) { response = body; return this; } };
  localizeResponses({ headers: { 'accept-language': 'ar' } }, res, () => { continued = true; });
  assert.equal(continued, true);
  const body = { success: false, code: 'FORBIDDEN', message: 'Forbidden', user: { name: 'Original name' } };
  assert.equal(res.json(body), res);
  assert.deepEqual(response, { ...body, message: messageTranslations.Forbidden });
  assert.equal(body.message, 'Forbidden');
  assert.equal(res.statusCode, 403);
  const chat = { success: true, message: { id: 'message', body: 'Original chat message' } };
  res.json(chat);
  assert.deepEqual(response, chat);
});
