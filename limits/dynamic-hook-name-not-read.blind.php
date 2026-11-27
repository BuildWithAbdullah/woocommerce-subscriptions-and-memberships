<?php
/**
 * Granting access on a hook whose name is held in a variable.
 *
 * The hook name is read from the first argument of add_action, and only a
 * quoted literal is read. A name arrived at through a variable is not read, so
 * the grant on order creation is not reported.
 */

$wcsm_limit_hook = 'woocommerce_checkout_order_processed';

add_action( $wcsm_limit_hook, 'wcsm_limit_grant_on_order', 10, 1 );

function wcsm_limit_grant_on_order( $order_id ) {
	$order = wc_get_order( $order_id );

	wc_memberships_create_user_membership(
		array(
			'plan_id' => 7,
			'user_id' => $order->get_customer_id(),
		)
	);
}
