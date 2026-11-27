<?php
/**
 * Answering whether somebody is a member.
 *
 * The cached answer is deleted the moment the membership status changes, and
 * the comparison is between two instants rather than two dates, so a
 * membership that ends at nine in the morning stops working at nine in the
 * morning.
 */

add_action( 'wc_memberships_user_membership_status_changed', 'wcsm_pattern_forget_member_access', 10, 1 );

function wcsm_pattern_forget_member_access( $membership ) {
	delete_transient( 'wcsm_member_access_' . $membership->get_user_id() . '_' . $membership->get_plan_id() );
}

function wcsm_pattern_is_active_member( $user_id, $plan_id ) {
	$cached = get_transient( 'wcsm_member_access_' . $user_id . '_' . $plan_id );

	if ( false !== $cached ) {
		return (bool) $cached;
	}

	$membership = wc_memberships_get_user_membership( $user_id, $plan_id );
	$ends_at    = $membership ? (int) $membership->get_end_date( 'timestamp' ) : 0;
	$active     = $membership && ( 0 === $ends_at || $ends_at > time() );

	set_transient( 'wcsm_member_access_' . $user_id . '_' . $plan_id, $active ? 1 : 0, HOUR_IN_SECONDS );

	return $active;
}
