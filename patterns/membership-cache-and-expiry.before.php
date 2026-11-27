<?php
/**
 * Answering whether somebody is a member.
 *
 * Two defects. The answer is cached and nothing deletes it when the status
 * changes, so the cache is what stands between a revoked member and the
 * content until it expires on its own. And the end of the membership is
 * compared as a date with the time of day thrown away, so a membership that
 * ended this morning is readable all day.
 */

function wcsm_pattern_is_active_member( $user_id, $plan_id ) {
	$cached = get_transient( 'wcsm_member_access_' . $user_id . '_' . $plan_id );

	if ( false !== $cached ) {
		return (bool) $cached;
	}

	$membership = wc_memberships_get_user_membership( $user_id, $plan_id );
	$active     = $membership && $membership->get_end_date( 'Y-m-d' ) >= date( 'Y-m-d' );

	set_transient( 'wcsm_member_access_' . $user_id . '_' . $plan_id, $active ? 1 : 0, HOUR_IN_SECONDS );

	return $active;
}
