<?php
/**
 * Spreading a prorated amount across the lines of a switch order.
 *
 * The lines are summed at full precision and the total is rounded once, so the
 * total always matches the sum of its lines. The plan being left behind is
 * written onto the order before anything is overwritten.
 */

function wcsm_pattern_prorate_lines( $order, $lines, $factor, $new_plan ) {
	$total          = 0.0;
	$days_remaining = (int) $order->get_meta( '_days_remaining' );

	$order->update_meta_data( '_switched_from_plan', $order->get_meta( '_plan_id' ) );
	$order->add_order_note( sprintf( 'Prorated %d lines with %d days remaining.', count( $lines ), $days_remaining ) );

	foreach ( $lines as $line ) {
		$amount = $line['amount'] * $factor;
		$total += $amount;

		$order->add_item( wcsm_pattern_line_item( $line, $amount ) );
	}

	$order->set_total( wc_format_decimal( $total, wc_get_price_decimals() ) );
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->calculate_taxes();
	$order->save();

	return $total;
}
