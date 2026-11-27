<?php
/**
 * The same overflow with the interval written as one literal.
 *
 * The contrast case. The literal is a relative month, so the overflow at the
 * end of a short month is reported.
 */

function wcsm_limit_next_payment( $paid_at, $months ) {
	return strtotime( '+1 month', $paid_at );
}
