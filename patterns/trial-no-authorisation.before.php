<?php
/**
 * Starting a free trial.
 *
 * The card is stored and never tested, so a mistyped number is discovered at
 * the end of the trial, by which time the customer has gone and the only
 * record of the problem is a decline.
 */

function wcsm_pattern_start_trial( $subscription, $gateway, $request ) {
	$token = $gateway->tokenise( $request['payment_nonce'] );

	$subscription->add_payment_token( $token );

	if ( ! $subscription->has_status( 'active' ) ) {
		$subscription->update_status( 'active', 'Trial started.' );
	}

	$subscription->save();

	return $token;
}
