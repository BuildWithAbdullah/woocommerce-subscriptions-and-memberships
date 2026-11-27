<?php
/**
 * Storing a new payment method for a subscription on hold.
 *
 * The new method is stored and the outstanding renewal is tried again at once,
 * while the customer is still there to be told whether it worked.
 */

function wcsm_pattern_change_payment_method( $subscription, $token ) {
	$subscription->add_payment_token( $token );
	$subscription->update_meta_data( '_payment_token_id', $token->get_id() );
	$subscription->save();

	if ( $subscription->has_status( 'on-hold' ) ) {
		as_schedule_single_action( time() + MINUTE_IN_SECONDS, 'wcsm_pattern_retry_due', array( $subscription->get_id(), 1 ) );
	}

	return true;
}
