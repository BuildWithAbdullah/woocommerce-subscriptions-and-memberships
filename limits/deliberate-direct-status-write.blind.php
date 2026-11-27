<?php
/**
 * A one off repair after a bad migration.
 *
 * Bypassing the transition is the whole point here: the rows were left in a
 * status the transition cannot be replayed into, and firing the transition
 * hooks would send a few thousand emails. The scanner does not read an
 * annotation saying so, so the direct write is reported. This limit
 * manufactures a finding rather than hiding one.
 */

function wcsm_limit_repair_migrated_rows( array $subscription_ids ) {
	foreach ( $subscription_ids as $subscription_id ) {
		wp_update_post(
			array(
				'ID'          => $subscription_id,
				'post_status' => 'wc-active',
			)
		);
	}

	return count( $subscription_ids );
}
