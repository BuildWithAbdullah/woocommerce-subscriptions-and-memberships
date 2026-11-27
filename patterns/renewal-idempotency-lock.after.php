<?php
/**
 * Taking the renewal payment.
 *
 * The subscription is claimed with an atomic add before any money moves, so a
 * second worker that arrives during the charge finds the claim taken and does
 * nothing. The charge carries an idempotency key derived from the subscription
 * and the period it is paying for, so a retry of the same period is the same
 * request as far as the gateway is concerned.
 */

function wcsm_pattern_claim_renewal( $subscription_id, $period_key ) {
	return wp_cache_add( 'wcsm_renewal_' . $subscription_id . '_' . $period_key, 1, 'wcsm', 15 * MINUTE_IN_SECONDS );
}

function wcsm_pattern_process_renewal_payment( $subscription, $gateway ) {
	$period_key = $subscription->get_date( 'next_payment' );

	if ( ! wp_cache_add( 'wcsm_renewal_' . $subscription->get_id() . '_' . $period_key, 1, 'wcsm', 15 * MINUTE_IN_SECONDS ) ) {
		return null;
	}

	$amount = $subscription->get_total();

	$result = $gateway->charge(
		array(
			'amount'          => $amount,
			'currency'        => $subscription->get_currency(),
			'off_session'     => true,
			'idempotency_key' => 'renewal-' . $subscription->get_id() . '-' . $period_key,
			'reference'       => 'renewal-' . $subscription->get_id(),
		)
	);

	if ( $result->ok ) {
		$subscription->payment_complete( $result->transaction_id );
	}

	return $result;
}
