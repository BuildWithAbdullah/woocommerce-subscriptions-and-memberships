<?php
/**
 * Deciding what to show for a subscription status, with a switch.
 *
 * A PHP switch compares its subject against each case loosely, so this is the
 * same comparison the finding about a loose status test is raised for. It is
 * not reported, because the subject of a switch is an expression this package
 * does not evaluate, and reporting every switch over a status would be a
 * warning on most of the files in a real store.
 */

function wcsm_limit_status_label( $subscription ) {
	switch ( $subscription->get_status() ) {
		case 'active':
			return 'Running';

		case 'on-hold':
			return 'Payment needed';

		default:
			return 'Stopped';
	}
}
