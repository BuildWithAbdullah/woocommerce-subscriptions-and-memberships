<?php
/**
 * The same repair done through the transition.
 *
 * The contrast case, and for a limit that manufactures a finding the contrast
 * has to be clean. The transition path is used, with notifications suspended
 * for the duration, which is the arrangement that makes the direct write
 * unnecessary.
 */

function wcsm_limit_repair_migrated_rows( array $subscription_ids ) {
	add_filter( 'wcsm_limit_suspend_notifications', '__return_true' );

	foreach ( $subscription_ids as $subscription_id ) {
		$subscription = wcs_get_subscription( $subscription_id );

		if ( $subscription && ! $subscription->has_status( 'active' ) ) {
			$subscription->update_status( 'active', 'Repaired after the migration.' );
		}
	}

	remove_filter( 'wcsm_limit_suspend_notifications', '__return_true' );

	return count( $subscription_ids );
}
