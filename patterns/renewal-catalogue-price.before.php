<?php
/**
 * Building the renewal order.
 *
 * The amount comes from the catalogue rather than from the subscription line
 * items, so the next renewal of every existing subscriber changes the moment
 * somebody edits the product price.
 */

function wcsm_pattern_build_renewal_order( $subscription, $order ) {
	foreach ( $subscription->get_items() as $item ) {
		$product = wc_get_product( $item->get_product_id() );

		$order->add_product( $product, $item->get_quantity() );
	}

	$order->set_total( $order->get_subtotal() );

	return $order;
}
