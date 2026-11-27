<?php
/**
 * The same pause with the status written at the call site.
 *
 * The contrast case. The value is readable, so the pause that cancels is
 * reported.
 */

function wcsm_limit_pause_subscription( $subscription ) {
	if ( ! $subscription->has_status( 'cancelled' ) ) {
		$subscription->update_status( 'cancelled', 'Paused by the customer.' );
	}
}
