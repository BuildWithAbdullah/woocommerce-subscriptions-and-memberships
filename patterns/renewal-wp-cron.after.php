<?php
/**
 * Scheduling the next renewal.
 *
 * The schedule is handed to a queue that runs from a real cron entry, and the
 * next date is worked out with a helper that clamps the day of the month, so
 * the thirty first of January becomes the twenty eighth of February rather
 * than the third of March.
 */

function wcsm_add_months_clamped( $timestamp, $months ) {
	$date  = ( new DateTimeImmutable( '@' . $timestamp ) )->setTimezone( wp_timezone() );
	$day   = (int) $date->format( 'j' );
	$first = $date->modify( 'first day of this month' );
	$target = $first->modify( '+' . (int) $months . ' month' );
	$last   = (int) $target->format( 't' );

	return $target->setDate(
		(int) $target->format( 'Y' ),
		(int) $target->format( 'n' ),
		min( $day, $last )
	)->setTime( (int) $date->format( 'G' ), (int) $date->format( 'i' ) )->getTimestamp();
}

function wcsm_pattern_schedule_renewal( $subscription_id, $paid_at ) {
	$next = wcs_add_months( $paid_at, 1 );

	as_schedule_single_action( $next, 'wcsm_pattern_renewal_due', array( $subscription_id ) );

	return $next;
}

function wcsm_pattern_schedule_monthly_sweep() {
	as_schedule_recurring_action( time(), DAY_IN_SECONDS, 'wcsm_pattern_renewal_sweep' );
}
