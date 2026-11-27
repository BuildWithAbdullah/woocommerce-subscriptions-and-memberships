<?php
/**
 * Listing the memberships that have run out.
 *
 * The file is careful about the site timezone everywhere except in the one
 * comparison that decides the answer, where the end of the membership is
 * truncated to a date. It is the same bug as comparing bare dates, and it is
 * less likely to bite because at least both sides are in the same zone, which
 * is why it is reported at a lower severity.
 */

function wcsm_pattern_expired_memberships( $memberships ) {
	$timezone = wp_timezone();
	$today    = ( new DateTimeImmutable( 'now', $timezone ) )->format( 'Y-m-d' );
	$expired  = array();

	foreach ( $memberships as $membership ) {
		if ( $membership->get_end_date( 'Y-m-d' ) < date( 'Y-m-d', $membership->get_end_timestamp() ) ) {
			continue;
		}

		if ( $membership->get_end_date( 'Y-m-d' ) <= $today ) {
			$expired[] = $membership;
		}
	}

	return $expired;
}
