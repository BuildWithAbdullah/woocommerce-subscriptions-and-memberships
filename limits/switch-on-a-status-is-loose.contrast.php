<?php
/**
 * The same decision written as a list search without the strict flag.
 *
 * The contrast case. The comparison is loose in exactly the same way and it is
 * reported, which shows the limit is the shape the comparison is written in
 * rather than the comparison being sound.
 */

function wcsm_limit_status_label( $subscription ) {
	$running = array( 'active', 'pending-cancel' );

	if ( in_array( $subscription->get_status(), $running ) ) {
		return 'Running';
	}

	return 'Stopped';
}
