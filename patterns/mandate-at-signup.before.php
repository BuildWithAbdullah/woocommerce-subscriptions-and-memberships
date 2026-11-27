<?php
/**
 * Creating the subscription at checkout.
 *
 * The token is stored and nothing records that the customer agreed to be
 * charged against it later. The first renewal is the first time anyone finds
 * out, because the issuer has nothing to tie the charge to that consent.
 */

function wcsm_pattern_process_signup( $subscription, $gateway, $request ) {
	$token = $gateway->tokenise( $request['payment_nonce'] );

	$subscription->add_payment_token( $token );
	$subscription->save();

	return $token;
}
