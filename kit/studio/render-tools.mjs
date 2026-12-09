// Adapt the generic MCP render call to the current Studio storyboard.
// In: tool arguments, open session and the Studio request function.
// Out: render task returned by the same approval-checked route as the page.
import Exports from '../exports.cjs';

export async function renderApproved(args,session,post) {
  const sizes = args.export == null ? null : Exports.parseList(args.export);
  if (sizes && (sizes.bad.length || !sizes.names.length)) throw new Error(`render: export must be ${Exports.NAMES.join(', ')} (one, a comma list or an array)`);
  const allowed = ['name','rebuild','export'];
  if ((args.name && args.name !== session.job) || Object.keys(args).some(key => !allowed.includes(key))) {
    throw new Error('Apply changes to the open job and show its storyboard before rendering.');
  }
  if (sizes) {
    const approved = [session.export,...(session.sizes || [])];
    if (sizes.names.some(n => !approved.includes(n))) throw new Error('Set the requested export sizes on the storyboard before approving it.');
  }
  const result = await post(args,'/api/render',{by:'agent'});
  return {task:result.task};
}
