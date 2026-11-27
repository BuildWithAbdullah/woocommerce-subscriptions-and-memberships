<?php
/**
 * Taking access away when a subscription ends.
 *
 * Cancellation and expiry both revoke. On hold does not, and on hold is where
 * a failed payment lands, so the state the whole dunning schedule is spent in
 * is the state that still has everything.
 */

add_action( 'woocommerce_subscription_status_cancelled', 'wcsm_pattern_revoke_access', 10, 1 );
add_action( 'woocommerce_subscription_status_expired', 'wcsm_pattern_revoke_access', 10, 1 );

function wcsm_pattern_revoke_access( $subscription ) {
	revoke_membership( $subscription->get_user_id(), (int) $subscription->get_meta( '_membership_plan_id' ) );
}
