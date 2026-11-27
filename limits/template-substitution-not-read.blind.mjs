// A renewal handler in JavaScript where the charge is made inside a template
// literal substitution.
//
// The masker blanks a template literal and everything inside it, substitutions
// included, so the charge is invisible and nothing is reported about it. This
// is the blind case of a declared limit: the defect is real and the checker
// cannot see it.

export async function processRenewalCharge(subscription, gateway) {
  const line = `charged ${await gateway.charge({ amount: subscription.total })} for ${subscription.id}`;

  return line;
}
