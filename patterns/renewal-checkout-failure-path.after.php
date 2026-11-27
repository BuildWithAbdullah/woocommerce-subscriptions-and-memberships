<?php
/**
 * Dealing with the gateway answer on a renewal.
 *
 * A renewal failure is recorded against the subscription and handed to the
 * dunning schedule. Nothing assumes a request is in flight, because none is.
 */

function wcsm_pattern_process_renewal_result( $subscription, $result ) {
	if ( $result->ok ) {
		$subscription->payment_complete( $result->transaction_id );

		return true;
	}

	$subscription->add_order_note(
		sprintf( 'Renewal payment failed: %s', $result->decline_code )
	);

	do_action( 'wcsm_pattern_renewal_payment_failed', $subscription->get_id(), $result->decline_code );

	return false;
}
