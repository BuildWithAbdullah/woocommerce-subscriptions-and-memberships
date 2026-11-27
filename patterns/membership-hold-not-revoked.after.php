<?php
/**
 * Taking access away when a subscription ends.
 *
 * On hold revokes as well. A subscription on hold has not paid, and whether it
 * comes back is exactly what the dunning schedule is trying to find out.
 */

add_action( 'woocommerce_subscription_status_cancelled', 'wcsm_pattern_revoke_access', 10, 1 );
add_action( 'woocommerce_subscription_status_expired', 'wcsm_pattern_revoke_access', 10, 1 );
add_action( 'woocommerce_subscription_status_on-hold', 'wcsm_pattern_revoke_access', 10, 1 );

function wcsm_pattern_revoke_access( $subscription ) {
	revoke_membership( $subscription->get_user_id(), (int) $subscription->get_meta( '_membership_plan_id' ) );
}
