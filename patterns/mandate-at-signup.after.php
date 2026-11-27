<?php
/**
 * Creating the subscription at checkout.
 *
 * The mandate reference the gateway returns when the customer agrees to the
 * recurring charge is stored beside the token. Every later charge quotes it,
 * which is what makes an off session charge acceptable to the issuer.
 */

function wcsm_pattern_process_signup( $subscription, $gateway, $request ) {
	$agreement = $gateway->create_mandate(
		array(
			'payment_nonce' => $request['payment_nonce'],
			'usage'         => 'recurring',
		)
	);

	$subscription->update_meta_data( '_mandate_reference', $agreement->mandate_id );
	$subscription->update_meta_data( '_network_transaction_id', $agreement->network_transaction_id );
	$subscription->add_payment_token( $agreement->token );
	$subscription->save();

	return $agreement->token;
}
