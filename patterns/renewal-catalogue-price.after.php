<?php
/**
 * Building the renewal order.
 *
 * The amounts are copied from the subscription line items, which are what the
 * customer agreed to. A catalogue price change affects new subscriptions and
 * leaves existing ones where they are.
 */

function wcsm_pattern_build_renewal_order( $subscription, $order ) {
	foreach ( $subscription->get_items() as $item ) {
		$line = new WC_Order_Item_Product();
		$line->set_props(
			array(
				'product_id' => $item->get_product_id(),
				'quantity'   => $item->get_quantity(),
				'subtotal'   => $item->get_subtotal(),
				'total'      => $item->get_total(),
			)
		);
		$order->add_item( $line );
	}

	$order->set_total( $subscription->get_total() );

	return $order;
}
