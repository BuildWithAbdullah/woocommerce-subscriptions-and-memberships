<?php
/**
 * Giving a member access.
 *
 * Access is granted when the order is created, which is before anyone has
 * paid. Every abandoned gateway redirect and every pending bank transfer
 * becomes a working membership, and nothing ever comes back to take it away.
 */

add_action( 'woocommerce_checkout_order_processed', 'wcsm_pattern_grant_on_order', 10, 1 );

function wcsm_pattern_grant_on_order( $order_id ) {
	$order = wc_get_order( $order_id );

	foreach ( $order->get_items() as $item ) {
		$plan_id = (int) wc_get_product( $item->get_product_id() )->get_meta( '_membership_plan_id' );

		if ( $plan_id ) {
			wc_memberships_create_user_membership(
				array(
					'plan_id' => $plan_id,
					'user_id' => $order->get_customer_id(),
				)
			);
		}
	}
}
