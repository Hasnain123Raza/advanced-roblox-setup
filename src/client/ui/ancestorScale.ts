/**
 * The scale a `UIScale` among a GUI object's ancestors' children puts on it, so a measured `AbsoluteSize` (in
 * screen pixels) can be turned back into the layout's own logical pixels by dividing by it.
 *
 * @param rbx - The object measured.
 * @returns The product of the `UIScale` values above it; `1` without one.
 */
export function ancestorScale(rbx: GuiObject): number {
	let scale = 1;
	let parent = rbx.Parent;
	while (parent !== undefined) {
		const uiScale = parent.FindFirstChildWhichIsA("UIScale");
		if (uiScale !== undefined) {
			scale *= uiScale.Scale;
		}
		parent = parent.Parent;
	}
	return scale;
}
