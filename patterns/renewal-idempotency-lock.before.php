<?php
/**
 * Taking the renewal payment.
 *
 * Two defects. The charge carries no idempotency key, so a request the gateway
 * never answered and a second worker that picked up the same subscription both
 * become a second charge. And nothing claims the subscription first, so two
 * cron runs that overlap both get this far.
 */

function wcsm_pattern_process_renewal_payment( $subscription, $gateway ) {
	$amount = $subscription->get_total();

	$result = $gateway->charge(
		array(
			'amount'      => $amount,
			'currency'    => $subscription->get_currency(),
			'off_session' => true,
			'reference'   => 'renewal-' . $subscription->get_id(),
		)
	);

	if ( $result->ok ) {
		$subscription->payment_complete( $result->transaction_id );
	}

	return $result;
}
