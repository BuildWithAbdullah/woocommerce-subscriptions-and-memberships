<?php
/**
 * A cancel path in a file that queues nothing.
 *
 * Whether a cancel path should have unscheduled a renewal is decided by
 * whether the same file queues one. A site that schedules renewals in one file
 * and cancels subscriptions in another is the normal arrangement, and the
 * cancel path there is not reported.
 */

function wcsm_limit_cancel_subscription( $subscription ) {
	$subscription->cancel_order();
	$subscription->add_order_note( 'Cancelled by an administrator.' );
	$subscription->save();
}
