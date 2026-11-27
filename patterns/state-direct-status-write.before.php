<?php
/**
 * Setting a subscription status.
 *
 * Three ways of writing the status without going through the transition. Each
 * one changes the row and nothing else, so the membership that hangs off the
 * transition, the scheduled actions and the customer email all stay as they
 * were.
 */

function wcsm_pattern_force_status_post( $subscription_id, $status ) {
	wp_update_post(
		array(
			'ID'          => $subscription_id,
			'post_status' => 'wc-' . $status,
		)
	);
}

function wcsm_pattern_force_status_meta( $subscription_id, $status ) {
	update_post_meta( $subscription_id, '_subscription_status', $status );
}

function wcsm_pattern_force_status_sql( $subscription_id, $status ) {
	global $wpdb;

	$wpdb->update(
		$wpdb->posts,
		array( 'post_status' => 'wc-' . $status ),
		array( 'ID' => $subscription_id )
	);
}
