<?php
/**
 * Logging what the gateway was sent.
 *
 * The number itself goes into the log, which is copied into error trackers,
 * backups and support threads, and takes every one of them inside the
 * compliance boundary.
 */

function wcsm_pattern_log_gateway_request( $card, $amount ) {
	error_log( 'wcsm charge ' . $amount . ' card ' . $card['number'] . ' exp ' . $card['exp_month'] );
}
