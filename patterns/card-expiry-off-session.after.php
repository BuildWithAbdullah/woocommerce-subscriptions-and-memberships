<?php
/**
 * Charging the stored card at renewal.
 *
 * The charge says plainly that nobody is present, which is what lets the
 * issuer apply the exemption the stored mandate earns. And the expiry is
 * checked first, so a card that cannot work is turned into a request to the
 * customer rather than a decline.
 */

function wcsm_pattern_card_has_expired( $token, $at ) {
	$expires = ( new DateTimeImmutable( '@' . $at ) )->setTimezone( wp_timezone() )
		->setDate( (int) $token->exp_year, (int) $token->exp_month, 1 )
		->modify( 'last day of this month' )
		->setTime( 23, 59, 59 );

	return $expires->getTimestamp() < $at;
}

function wcsm_pattern_charge_renewal( $subscription, $gateway ) {
	$period_key = $subscription->get_date( 'next_payment' );

	if ( ! wp_cache_add( 'wcsm_renewal_' . $subscription->get_id(), 1, 'wcsm', 900 ) ) {
		return null;
	}

	$token = $gateway->get_token( $subscription->get_meta( '_payment_token_id' ) );

	if ( wcsm_pattern_card_has_expired( $token, time() ) ) {
		do_action( 'wcsm_pattern_payment_method_required', $subscription->get_id(), 'expired_card' );

		return null;
	}

	return $gateway->charge(
		array(
			'amount'          => $subscription->get_total(),
			'token'           => $token->id,
			'off_session'     => true,
			'idempotency_key' => 'renewal-' . $subscription->get_id() . '-' . $period_key,
		)
	);
}
