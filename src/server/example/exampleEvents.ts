/**
 * What the example service announces to other server systems. Facts, not requests: the service emits after its state
 * has changed.
 */
export interface ExampleEvents {
	/** A ping from a player was accepted and recorded. */
	ExamplePinged: { readonly userId: number; readonly message: string; readonly count: number };
}
