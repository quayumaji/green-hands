import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseCloverWebhook, verifyCloverSignature } from '../src/payments/clover.js';

const secret = 'whsec_test_secret';
const body = Buffer.from(JSON.stringify({ type: 'PAYMENT', status: 'APPROVED', id: 'PAY123', merchantId: 'M1', data: 'sess-1' }));
const sign = (t: number, b: Buffer = body, s = secret) => `t=${t},v1=${crypto.createHmac('sha256', s).update(`${t}.`).update(b).digest('hex')}`;

describe('Clover webhook signature', () => {
  const now = 1_700_000_000;
  it('accepts a valid signature', () => {
    expect(verifyCloverSignature(body, sign(now), secret, 300, now)).toBe(true);
  });
  it('rejects a tampered body, wrong secret, stale timestamp, or missing header', () => {
    expect(verifyCloverSignature(Buffer.from(body.toString().replace('APPROVED', 'DECLINED')), sign(now), secret, 300, now)).toBe(false);
    expect(verifyCloverSignature(body, sign(now, body, 'other'), secret, 300, now)).toBe(false);
    expect(verifyCloverSignature(body, sign(now - 3600), secret, 300, now)).toBe(false);
    expect(verifyCloverSignature(body, undefined, secret, 300, now)).toBe(false);
    expect(verifyCloverSignature(body, 'garbage', secret, 300, now)).toBe(false);
  });
});

describe('Clover webhook payload', () => {
  it('reads lower- and capitalised keys', () => {
    expect(parseCloverWebhook({ type: 'PAYMENT', status: 'APPROVED', id: 'P', data: 'S', merchantId: 'M' })).toMatchObject({ type: 'PAYMENT', status: 'APPROVED', paymentId: 'P', checkoutSessionId: 'S', merchantId: 'M' });
    expect(parseCloverWebhook({ Type: 'payment', Status: 'declined', Id: 'P', Data: 'S' })).toMatchObject({ type: 'PAYMENT', status: 'DECLINED', paymentId: 'P', checkoutSessionId: 'S' });
  });
});
