/**
 * What the example controller announces to other client systems. Facts, not requests: the controller emits after it
 * has fired the remote.
 */
export interface ClientExampleEvents {
	/** The controller fired the example ping remote. */
	ExamplePingSent: { readonly message: string; readonly count: number };
}
