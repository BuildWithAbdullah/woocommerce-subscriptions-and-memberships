// The same charge written as an ordinary call.
//
// This is the contrast case. The defect is identical and the checker reports
// it, which is what shows the limit is about the form the code is written in
// rather than about the defect being absent.

export async function processRenewalCharge(subscription, gateway) {
  const result = await gateway.charge({ amount: subscription.total });
  const line = `charged ${result.id} for ${subscription.id}`;

  return line;
}
