// Select Studio's editorial workflow.
// In: Studio process configuration.
// Out: legacy gating opt-in.
export const gated = () => process.env.STUDIO_MODE === 'gated';
