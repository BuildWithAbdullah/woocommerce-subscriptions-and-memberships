<?php
/**
 * Starting a free trial.
 *
 * A zero amount authorisation tests the card while the customer is still on
 * the page, which is the only moment at which a dead card is cheap to fix.
 */

function wcsm_pattern_start_trial( $subscription, $gateway, $request ) {
	$token = $gateway->tokenise( $request['payment_nonce'] );

	$check = $gateway->authorise(
		array(
			'amount' => 0,
			'token'  => $token->id,
			'usage'  => 'recurring',
		)
	);

	if ( ! $check->ok ) {
		return new WP_Error( 'wcsm_card_not_authorised', 'That card could not be authorised.' );
	}

	$subscription->add_payment_token( $token );

	if ( ! $subscription->has_status( 'active' ) ) {
		$subscription->update_status( 'active', 'Trial started.' );
	}

	$subscription->save();

	return $token;
}
