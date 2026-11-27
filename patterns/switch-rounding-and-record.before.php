<?php
/**
 * Spreading a prorated amount across the lines of a switch order.
 *
 * Two defects. Every line is rounded before the lines are summed, so the order
 * total stops matching the sum of its lines. And the plan is overwritten with
 * no record of what it was, which is the first question asked about any
 * billing dispute.
 */

function wcsm_pattern_prorate_lines( $order, $lines, $factor, $new_plan ) {
	$total          = 0.0;
	$days_remaining = (int) $order->get_meta( '_days_remaining' );

	foreach ( $lines as $line ) {
		$amount = round( $line['amount'] * $factor, 2 );
		$total += $amount;

		$order->add_item( wcsm_pattern_line_item( $line, $amount ) );
	}

	$order->set_total( $total );
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->calculate_taxes();
	$order->save();

	return $total;
}
