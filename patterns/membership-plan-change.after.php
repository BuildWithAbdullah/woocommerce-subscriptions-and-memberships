<?php
/**
 * Moving a member to a different plan.
 *
 * The old membership is ended as part of the same change, so the member has
 * exactly one plan and it is the one they are paying for.
 */

function wcsm_pattern_switch_membership_plan( $user_id, $old_plan_id, $new_plan_id ) {
	$old = wc_memberships_get_user_membership( $user_id, $old_plan_id );

	if ( $old && 'expired' !== $old->get_status() ) {
		$old->set_status( 'expired' );
		$old->add_note( sprintf( 'Ended on moving to plan %d.', $new_plan_id ) );
	}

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
