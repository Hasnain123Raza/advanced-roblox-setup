import { t } from "@rbxts/t";

/**
 * Runtime type guard verifying that an unknown value is a finite `number` (rejects `NaN` and `±math.huge`).
 *
 * @param value - Incoming value to validate.
 * @returns `true` if `value` is a finite number.
 */
export function isFiniteNumber(value: unknown): value is number {
	return t.number(value) && math.abs(value) < math.huge;
}

/**
 * Runtime type guard verifying that an unknown value is a finite non-negative integer (`>= 0`).
 *
 * @param value - Incoming value to validate.
 * @returns `true` if `value` is a finite integer `>= 0`.
 */
export function isNonNegativeInteger(value: unknown): value is number {
	return isFiniteNumber(value) && value >= 0 && math.floor(value) === value;
}

/**
 * Runtime type guard verifying that an unknown value could be a `Player.UserId`: a finite non-zero integer. Real
 * accounts have positive ids, but the players of Studio's local multi-client tests have negative ones (`-1`, `-2`,
 * ...), so a remote that names another player by id accepts both and looks the player up afterwards.
 *
 * @param value - Incoming value to validate.
 * @returns `true` if `value` is a finite integer other than `0`.
 */
export function isUserIdLike(value: unknown): value is number {
	return isFiniteNumber(value) && value !== 0 && math.floor(value) === value;
}
