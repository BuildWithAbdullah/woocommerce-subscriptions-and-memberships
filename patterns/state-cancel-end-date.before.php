<?php
/**
 * Cancelling a subscription.
 *
 * Two defects. No end date is recorded, so every report and expiry sweep that
 * works from the end date counts this subscription as running. And access
 * stops at the moment of the request rather than at the end of the period the
 * customer has already paid for.
 */

function wcsm_pattern_cancel_subscription( $subscription, $reason ) {
	if ( $subscription->has_status( 'cancelled' ) ) {
		return true;
	}

	$subscription->update_status( 'cancelled', $reason );
	$subscription->save();

	return true;
}
