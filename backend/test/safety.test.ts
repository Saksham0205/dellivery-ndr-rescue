import assert from 'node:assert/strict';
import { test } from 'node:test';
import { languages, replyKeys, say } from '../src/agent/replies.js';
import { maskPII } from '../src/agent/language/mask.js';
import { maskDigits } from '../src/common/log.js';
import { brief, chat } from './helpers.js';

const NDR = { customer: { name: 'Asha Rao', phone: '9876543210' }, address: { line1: '108, Civil Lines', city: 'Mumbai' } };

test('nothing personal survives masking', () => {
  const rows: [string, RegExp][] = [
    ['I am Asha, call me on 98765 43210', /asha|98765|43210/i],
    ['Flat 302, Shanti Apartments, Sector 21, near SBI ATM, 400021', /302|shanti|sector|sbi|400021/i],
    ['mera address 108, Civil Lines hai', /108|civil/i],
    ['पता: मकान 14, गांधी नगर, हनुमान मंदिर के पास ८०००१२', /14|गांधी|हनुमान|800012/],
    ['mail me at asha.rao@example.com', /example/],
    ['+91-98765-43210', /98765/],
    ['My name is Vikram and I live at B-17 Green Park Extension', /vikram|b-17|green park/i],
  ];
  for (const [text, secret] of rows) assert.doesNotMatch(maskPII(text, NDR), secret, maskPII(text, NDR));
});
test('masking keeps what the model needs', () => {
  assert.match(maskPII('please come tomorrow after 5 pm, not in the morning', NDR), /tomorrow after 5 pm, not in the morning/);
});
test('logs never carry long numbers', () => assert.equal(maskDigits('call 9876543210 pin 400021'), 'call [NUMBER] pin [NUMBER]'));

test('every reply exists in every language and none promises money', () => {
  const params = { name: 'A', brand: 'B', item: 'I', amount: 1, awb: 'X', days: 'd', day: 'd', slot: 's', when: 'w', pin: '1', lines: ['l'], address: 'a', note: 'n', link: 'u', contact: 'c' };
  for (const lang of languages) {
    for (const key of replyKeys) {
      const text = say(lang, key, params);
      assert.ok(text && !/undefined/.test(text), `${lang}.${key}`);
      if (key !== 'no_promise') assert.doesNotMatch(text, /discount|refund|cashback|छूट|रिफ|தள்ளுபடி|ரீஃபண்ட்/i, `${lang}.${key}`);
    }
  }
});

test('the model can label a message but cannot cause a write without a yes', async () => {
  const model = async () => ({ usd: 0.001, facts: { empty: false, want: true, date: '2026-12-24', slot: 'evening' as const } });
  const first = await chat(['wud lyk it aftr wrk 2mro'], { model });
  assert.equal(first.writes.length, 0);
  assert.match(first.last, /confirm/i);
  const second = await chat(['wud lyk it aftr wrk 2mro', 'yes'], { model });
  assert.equal(brief(second.writes), '24 evening');
});
test('STOP never depends on the model', async () => {
  const run = await chat(['STOP'], { model: async () => { throw new Error('must not be called'); } });
  assert.equal(brief(run.writes), 'opt-out');
});
test('a parcel already booked or returning is not asked about again', async () => {
  const { opening } = await chat([], { shipment: { next_attempt: { date: '2026-12-24', slot: 'morning' }, status: 'REATTEMPT_SCHEDULED' } });
  assert.match(opening[0], /already booked/);
});
