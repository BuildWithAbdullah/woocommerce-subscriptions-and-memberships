<?php
/**
 * Working out when the next payment is due.
 *
 * The calculation is done in the site timezone with a real date object, so an
 * interval of a month is a month on the calendar rather than a number of
 * seconds, and a daylight saving change moves nothing.
 */

function wcsm_pattern_next_payment_date( $last_payment ) {
	$from = ( new DateTimeImmutable( '@' . $last_payment ) )->setTimezone( wp_timezone() );

	return $from->modify( '+30 days' )->format( 'Y-m-d H:i:s' );
}

function wcsm_pattern_weekly_next_payment( $last_payment ) {
	$from = ( new DateTimeImmutable( '@' . $last_payment ) )->setTimezone( wp_timezone() );

	return $from->modify( '+1 week' )->getTimestamp();
}
