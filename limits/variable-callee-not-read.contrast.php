<?php
/**
 * The same renewal charge written as a method call.
 *
 * The contrast case. The callee is readable, so both the missing idempotency
 * key and the missing lock are reported.
 */

function wcsm_limit_process_renewal( $subscription, $gateway ) {
	$args = array(
		'amount'   => $subscription->get_total(),
		'currency' => $subscription->get_currency(),
	);

	return $gateway->charge( $args );
}
