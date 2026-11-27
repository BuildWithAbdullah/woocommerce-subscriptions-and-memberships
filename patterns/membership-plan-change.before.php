<?php
/**
 * Moving a member to a different plan.
 *
 * The new membership is created and the old one is left active, so the member
 * keeps everything from both. A downgrade gives away the thing the upgrade was
 * being charged for.
 */

function wcsm_pattern_switch_membership_plan( $user_id, $old_plan_id, $new_plan_id ) {
	$new = wc_memberships_create_user_membership(
		array(
			'plan_id' => $new_plan_id,
			'user_id' => $user_id,
		)
	);

	$new->update_meta_data( '_membership_plan_id', $new_plan_id );
	$new->save();

	return $new;
}
