<?php
/**
 * Dealing with the gateway answer on a renewal.
 *
 * The failure path is the one written for a customer standing at the checkout.
 * A renewal has no browser, so the notice is added to a session nobody will
 * see and the redirect goes nowhere.
 */

function wcsm_pattern_process_renewal_result( $subscription, $result ) {
	if ( $result->ok ) {
		$subscription->payment_complete( $result->transaction_id );

		return true;
	}

	wc_add_notice( 'Your payment could not be taken.', 'error' );
	wp_safe_redirect( wc_get_checkout_url() );

	return false;
}
