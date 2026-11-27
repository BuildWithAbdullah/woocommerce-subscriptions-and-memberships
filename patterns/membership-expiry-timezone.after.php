<?php
/**
 * Listing the memberships that have run out.
 *
 * The comparison is between two instants in the site timezone, so a membership
 * is expired from the moment it ends and not from the start of the day it
 * ended on.
 */

function wcsm_pattern_expired_memberships( $memberships ) {
	$now     = ( new DateTimeImmutable( 'now', wp_timezone() ) )->getTimestamp();
	$expired = array();

	foreach ( $memberships as $membership ) {
		$ends_at = (int) $membership->get_end_timestamp();

		if ( 0 !== $ends_at && $ends_at <= $now ) {
			$expired[] = $membership;
		}
	}

	return $expired;
}
