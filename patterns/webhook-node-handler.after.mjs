// An Express style gateway webhook route, in the Node service that sits beside
// the store.
//
// The signature is recomputed over the raw body and compared in constant time.
// The event id is claimed before any work happens, so a redelivery is answered
// and ignored. An unknown event type is accepted, because the provider cannot
// do anything useful with a retry and a queue of failures hides the real ones.

import { createHmac, timingSafeEqual } from 'node:crypto';

const KNOWN = ['invoice.paid', 'invoice.payment_failed', 'subscription.cancelled'];

function signatureMatches(raw, header, secret) {
  const expected = createHmac('sha256', secret).update(raw).digest();
  const given = Buffer.from(String(header || ''), 'hex');

  if (expected.length !== given.length) {
    return false;
  }

  return timingSafeEqual(expected, given);
}

export async function handleGatewayWebhook(req, res, subscriptions, events, secret) {
  if (!signatureMatches(req.rawBody, req.get('x-gateway-signature'), secret)) {
    return res.status(400).json({ error: 'bad signature' });
  }

  const event = req.body;

  if (await events.hasProcessed(event.id)) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  await events.record(event.id, event.created);

  if (!KNOWN.includes(event.type)) {
    return res.status(200).json({ ok: true, handled: false });
  }

  if (event.type === 'invoice.paid') {
    await subscriptions.enqueueMarkPaid(event.data.subscription_id, event.data.invoice_id);
  }

  return res.status(200).json({ ok: true });
}
