<?php
/**
 * A pause implemented as a cancellation, with the status held in a variable.
 *
 * The findings about a particular status read the quoted value at the call
 * site. A status passed through a variable is not read, so the pause that
 * cancels is not reported.
 */

function wcsm_limit_pause_subscription( $subscription ) {
	$target = 'cancelled';

	if ( ! $subscription->has_status( $target ) ) {
		$subscription->update_status( $target, 'Paused by the customer.' );
	}
}
