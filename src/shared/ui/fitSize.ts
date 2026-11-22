// Slack kept between a fitted label's text and its edge, in pixels, so a width rounded down by the engine never shows `...`.
const FIT_SLACK = 1;

/**
 * What {@link pickFitSize} chose.
 */
export interface FitSize {
	/** The text size in whole pixels. */
	readonly size: number;
	/** Whether the text still overflows its width at that size (it then truncates, or wraps at spaces). */
	readonly overflows: boolean;
}

/**
 * Picks the text size a `fit` label draws at: the largest whole `TextSize` in `[floor, size]` at which the text still
 * fits on one line, assuming the width grows in proportion to the size. Never below `floor` (past it the label
 * truncates or wraps instead) and never above `size`.
 *
 * @param naturalWidth - The text's one-line width at `size`, in the same unit as `available`.
 * @param available - The width the label has, in that unit.
 * @param size - The role's size (the most the text may grow to).
 * @param floor - The role's smallest size.
 * @returns The size (a whole number of pixels below `size`, or `floor`), and whether the text still overflows at that size.
 */
export function pickFitSize(naturalWidth: number, available: number, size: number, floor: number): FitSize {
	const top = math.max(size, 1);
	const bottom = math.min(floor, top);
	if (naturalWidth <= 0 || available <= 0) {
		return { size: bottom, overflows: false };
	}
	let candidate = top;
	while (candidate > bottom && (naturalWidth * candidate) / top + FIT_SLACK > available) {
		candidate = math.max(candidate - 1, bottom);
	}
	return { size: candidate, overflows: (naturalWidth * candidate) / top + FIT_SLACK > available };
}
