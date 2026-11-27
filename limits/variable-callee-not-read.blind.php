<?php
/**
 * A renewal charge made through call_user_func.
 *
 * A call has a readable callee only where the name is written at the call
 * site. A charge reached through call_user_func, a variable function or a
 * dynamic method name has no recognisable callee, so neither the missing
 * idempotency key nor the missing lock is reported.
 */

function wcsm_limit_process_renewal( $subscription, $gateway ) {
	$args = array(
		'amount'   => $subscription->get_total(),
		'currency' => $subscription->get_currency(),
	);

	return call_user_func( array( $gateway, 'charge' ), $args );
}
