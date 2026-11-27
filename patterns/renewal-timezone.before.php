<?php
/**
 * Working out when the next payment is due.
 *
 * The date is arrived at by adding seconds to a bare timestamp, so it moves by
 * an hour twice a year. A subscription billed at half past midnight ends up
 * billed on the previous day.
 */

function wcsm_pattern_next_payment_date( $last_payment ) {
	$next_payment = $last_payment + 30 * DAY_IN_SECONDS;

	return date( 'Y-m-d H:i:s', $next_payment );
}

function wcsm_pattern_weekly_next_payment( $last_payment ) {
	return $last_payment + WEEK_IN_SECONDS;
}
