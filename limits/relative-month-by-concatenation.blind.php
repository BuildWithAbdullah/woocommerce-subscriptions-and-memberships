<?php
/**
 * A relative month assembled from two literals.
 *
 * The value compared against is the quoted literal at the call site. Here the
 * sign and the unit are in different literals and the number is a variable, so
 * neither literal is a relative month on its own and the month end overflow is
 * not reported.
 */

function wcsm_limit_next_payment( $paid_at, $months ) {
	return strtotime( '+' . (int) $months . ' month', $paid_at );
}
