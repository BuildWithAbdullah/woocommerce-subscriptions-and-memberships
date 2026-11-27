<?php
/**
 * Putting a subscription on hold after a failed charge.
 *
 * A transition to the status the subscription already has is not a transition,
 * so it is short circuited before anything downstream hears about it.
 */

function wcsm_pattern_hold_subscription( $subscription, $note ) {
	if ( $subscription->get_status() === 'on-hold' ) {
		return false;
	}

	$subscription->update_status( 'on-hold', $note );
	$subscription->save();

	return true;
}
