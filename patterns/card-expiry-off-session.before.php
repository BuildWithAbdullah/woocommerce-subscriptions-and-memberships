<?php
/**
 * Charging the stored card at renewal.
 *
 * Two defects. The charge is sent as though the customer were sitting in front
 * of it, so under strong customer authentication the issuer holds it for a
 * step nobody is there to complete. And the stored expiry is never looked at,
 * although it has been known since the day the subscription was created.
 */

function wcsm_pattern_charge_renewal( $subscription, $gateway ) {
	$period_key = $subscription->get_date( 'next_payment' );

	if ( ! wp_cache_add( 'wcsm_renewal_' . $subscription->get_id(), 1, 'wcsm', 900 ) ) {
		return null;
	}

	$token = $gateway->get_token( $subscription->get_meta( '_payment_token_id' ) );

	return $gateway->charge(
		array(
			'amount'          => $subscription->get_total(),
			'token'           => $token->id,
			'idempotency_key' => 'renewal-' . $subscription->get_id() . '-' . $period_key,
		)
	);
}
