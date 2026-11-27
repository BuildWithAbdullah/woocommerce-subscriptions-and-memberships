<?php
/**
 * Applying the new plan to the subscription.
 *
 * Two defects. The tax from the old plan is copied onto the new amount, so a
 * switch between plans at different rates files the wrong figure and goes on
 * doing so at every renewal afterwards. And the price changes without the
 * billing interval changing, so a customer moved onto an annual plan is
 * charged the annual price every month.
 */

function wcsm_pattern_apply_switch( $subscription, $new_plan ) {
	$days_remaining = (int) $subscription->get_meta( '_days_remaining' );
	$old_tax        = (float) $subscription->get_total_tax();

	$subscription->set_total( $new_plan->get_price() + $old_tax );
	$subscription->set_total_tax( $old_tax );
	$subscription->add_order_note( sprintf( 'Moved to plan %d with %d days remaining.', $new_plan->get_id(), $days_remaining ) );
	$subscription->save();

	return $subscription;
}
