<?php
/**
 * Giving a member access.
 *
 * Access is granted when the payment completes, which is the first moment at
 * which the membership has been paid for. An order that never completes never
 * becomes a membership, so there is nothing to clean up.
 */

add_action( 'woocommerce_payment_complete', 'wcsm_pattern_grant_on_payment', 10, 1 );

function wcsm_pattern_grant_on_payment( $order_id ) {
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
