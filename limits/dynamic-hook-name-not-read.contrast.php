<?php
/**
 * The same grant on the same hook, named as a literal.
 *
 * The contrast case. The hook name is readable, so the grant before payment is
 * reported.
 */

add_action( 'woocommerce_checkout_order_processed', 'wcsm_limit_grant_on_order', 10, 1 );

function wcsm_limit_grant_on_order( $order_id ) {
	$order = wc_get_order( $order_id );

	wc_memberships_create_user_membership(
		array(
			'plan_id' => 7,
			'user_id' => $order->get_customer_id(),
		)
	);
}
