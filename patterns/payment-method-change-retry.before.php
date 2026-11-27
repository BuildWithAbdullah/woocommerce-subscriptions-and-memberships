<?php
/**
 * Storing a new payment method for a subscription on hold.
 *
 * The customer has just done the only thing that could fix the subscription,
 * and nothing uses it until the schedule comes round again.
 */

function wcsm_pattern_change_payment_method( $subscription, $token ) {
	$subscription->add_payment_token( $token );
	$subscription->update_meta_data( '_payment_token_id', $token->get_id() );
	$subscription->save();

	return true;
}
