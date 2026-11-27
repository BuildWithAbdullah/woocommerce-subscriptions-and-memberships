// An Express style gateway webhook route, in the Node service that sits beside
// the store.
//
// Three defects. Nothing proves the payload came from the gateway. Nothing
// records the event id, so a redelivery is applied again. And an event type the
// service has never heard of is answered with a server error, which asks the
// provider to retry something that will never succeed.

const KNOWN = ['invoice.paid', 'invoice.payment_failed', 'subscription.cancelled'];

export function handleGatewayWebhook(req, res, subscriptions) {
  const event = req.body;

  if (!KNOWN.includes(event.type)) {
    return res.status(500).json({ error: 'unknown event type' });
  }

  if (event.type === 'invoice.paid') {
    subscriptions.markPaid(event.data.subscription_id, event.data.invoice_id);
  }

  return res.status(200).json({ ok: true });
}
